/**
 * The two referral reductions at checkout (spec 050 §2.4, §2.5, §5.2 `referralFriendSource`,
 * `storeCreditSource`, §13 Q13, Q14, Q23; AC-13 to AC-23, AC-30 to AC-33; TASK-485).
 *
 * `quoteReferralReductions` is what step 4 shows and what placement re-runs under its locks, so
 * the amount charged is the amount shown (a difference sends the buyer back to step 4, writing
 * nothing). `commitReferralReductions` writes, in the placement transaction, the referral row and
 * the credit redeems; the orders engine writes the `order_reduction` rows beside the lines.
 *
 * Rules:
 *  - **The friend's offer** (stage `offer`): the programme on, a code from the draft (from
 *    `fo_ref` or typed) not removed, a `test` or `live` purchase, the buyer known (step 2 done),
 *    the list total at least the minimum, the buyer neither the referrer (email match key or
 *    phone) nor a customer with an earlier paid order or a referral of their own, and fewer than
 *    the daily cap of referrals on the code in the last 24 hours.
 *  - **One offer per order** (§13 Q23): the larger of the friend's offer and a spec 047 code
 *    applies; a tie goes to the friend's offer.
 *  - **Store credit** (stage `credit`, after the offer): a signed-in buyer only, the purchase's
 *    currency only, unless "Keep my credit for later"; `creditApplicable` of the total after the
 *    offer. Applied whether or not the programme is on (credit granted stays usable).
 *  - Each reduction is spread over the deliveries by what they still cost, then over each
 *    delivery's lines, largest remainder (spec 047's `allocateDiscount`).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { MIN_CHARGE_MINOR } from "@/config/payments";
import { logger } from "@/lib/logger";
import { captureWarning } from "@/lib/sentry";
import { allocateDiscount } from "@/modules/discounts";
import type { OrderExecutor } from "@/modules/orders";

import {
  type CreditLot,
  type CreditMode,
  availableByCurrency,
  redeemCredit,
  usableLots,
} from "./ledger";
import {
  type FriendIneligibility,
  creditApplicable,
  emailMatchKey,
  friendEligibility,
} from "./rules";
import { codeById, loadProgramme, loadSetting } from "./store";

/** One priced line of the basket: its list price and a spec 047 code's share of it (0: none). */
export interface ReductionLine {
  readonly orderKey: number;
  readonly lineKey: number;
  readonly listMinor: number;
  readonly codeMinor: number;
}

/** A line with what it costs at this point. */
interface CostLine {
  readonly orderKey: number;
  readonly lineKey: number;
  readonly amountMinor: number;
}

export interface ReferralQuoteInput {
  readonly mode: "demo" | "test" | "live";
  readonly currency: string;
  readonly lines: readonly ReductionLine[];
  readonly buyer: {
    readonly email: string;
    readonly phoneE164: string | null;
  } | null;
  readonly sessionCustomerId: string | null;
  readonly referralCodeId: string | null;
  readonly referralRemoved: boolean;
  readonly keepCredit: boolean;
  readonly programmeOn: boolean;
  readonly now: Date;
  /** Placement: lock the credit lots and the code's row for the rest of the transaction. */
  readonly lock: boolean;
}

export type FriendOffer =
  | {
      readonly kind: "applied";
      readonly amountMinor: number;
      readonly codeId: string;
      readonly referrerCustomerId: string;
      readonly minOrderMinor: number;
      readonly rewardMinor: number;
      readonly rewardCurrency: string;
    }
  /** Before step 2: the offer is shown as applying at checkout to a first order. */
  | {
      readonly kind: "awaiting_buyer";
      readonly amountMinor: number;
      readonly minOrderMinor: number;
    }
  | {
      readonly kind: "ineligible";
      readonly reason: FriendIneligibility;
      readonly amountMinor: number;
      readonly shortMinor?: number;
    }
  /** A larger spec 047 code applies instead (step 4 says one offer per order). */
  | { readonly kind: "one_offer"; readonly amountMinor: number };

export type CreditOffer =
  | {
      readonly kind: "applied";
      readonly amountMinor: number;
      readonly lots: readonly CreditLot[];
    }
  | { readonly kind: "kept"; readonly availableMinor: number }
  | { readonly kind: "other_currency"; readonly currency: string };

/** One line's share of each reduction. */
export interface LineShare {
  readonly orderKey: number;
  readonly lineKey: number;
  readonly friendMinor: number;
  readonly creditMinor: number;
}

export interface ReferralQuote {
  readonly friend: FriendOffer | null;
  readonly credit: CreditOffer | null;
  /** True when the friend's offer replaces the spec 047 code (it is not applied). */
  readonly codeDropped: boolean;
  readonly reductionMinor: number;
  readonly shares: readonly LineShare[];
}

const NONE: ReferralQuote = {
  friend: null,
  credit: null,
  codeDropped: false,
  reductionMinor: 0,
  shares: [],
};

const Int = z.coerce.number().int();

/** Codes alerted for velocity, by UTC day (once per code per day, §11). */
const velocityAlerted = new Set<string>();

function listTotalOf(lines: readonly ReductionLine[]): number {
  return lines.reduce((sum, line) => sum + line.listMinor, 0);
}

async function friendOffer(
  executor: OrderExecutor,
  input: ReferralQuoteInput,
): Promise<FriendOffer | null> {
  if (input.referralCodeId === null || input.referralRemoved) return null;
  if (input.mode === "demo") return null;
  const code = await codeById(executor, input.referralCodeId);
  if (code === null) return null;
  const setting = await loadSetting(executor, input.currency);
  if (setting === null) return null;
  const ineligible = (
    reason: FriendIneligibility,
    shortMinor?: number,
  ): FriendOffer => ({
    kind: "ineligible",
    reason,
    amountMinor: setting.rewardMinor,
    ...(shortMinor === undefined ? {} : { shortMinor }),
  });
  if (!input.programmeOn) return ineligible("programme_off");
  if (input.buyer === null) {
    return {
      kind: "awaiting_buyer",
      amountMinor: setting.rewardMinor,
      minOrderMinor: setting.minOrderMinor,
    };
  }
  if (input.lock) {
    await executor.execute(
      sql`SELECT id FROM referral_code WHERE id = ${code.id} FOR UPDATE`,
    );
  }
  const programme = await loadProgramme(executor);
  const key = emailMatchKey(input.buyer.email);
  const phone = input.buyer.phoneE164;
  const [facts] = await executor.execute(sql`
    SELECT
      EXISTS (
        SELECT 1 FROM customer c
         WHERE c.id = ${code.customerId}
           AND (c.email_match_key = ${key} OR (${phone}::text IS NOT NULL AND c.phone_e164 = ${phone}))
      ) AS is_referrer,
      EXISTS (
        SELECT 1 FROM customer c
         WHERE (c.email_match_key = ${key} OR (${phone}::text IS NOT NULL AND c.phone_e164 = ${phone}))
           AND (
             EXISTS (SELECT 1 FROM "order" o
                      WHERE o.customer_id = c.id AND o.mode = 'live'
                        AND o.status NOT IN ('placed', 'abandoned', 'payment_failed', 'cancelled',
                                             'cancelled_refunded', 'refunded_full'))
             OR EXISTS (SELECT 1 FROM referral r WHERE r.friend_customer_id = c.id
                         AND r.status IN ('pending', 'rewarded', 'revoked'))
           )
      ) AS not_first,
      (SELECT count(*) FROM referral r
        WHERE r.referral_code_id = ${code.id}
          AND r.created_at > ${input.now.toISOString()}::timestamptz - interval '24 hours') AS uses`);
  const parsed = z
    .object({ is_referrer: z.boolean(), not_first: z.boolean(), uses: Int })
    .parse(facts);
  const verdict = friendEligibility({
    programmeOn: input.programmeOn,
    codeActive: code.active,
    listTotalMinor: listTotalOf(input.lines),
    minOrderMinor: setting.minOrderMinor,
    hasEarlierPaidOrder: parsed.not_first,
    isReferrer: parsed.is_referrer,
    usesLast24h: parsed.uses,
    maxUsesPerDay: programme.maxFriendUsesPerCodeDay,
  });
  if (!verdict.eligible) {
    if (verdict.reason === "code_velocity") alertVelocity(code.id, input.now);
    return ineligible(verdict.reason, verdict.shortMinor);
  }
  const reward = await loadSetting(executor, code.currency);
  return {
    kind: "applied",
    amountMinor: setting.rewardMinor,
    codeId: code.id,
    referrerCustomerId: code.customerId,
    minOrderMinor: setting.minOrderMinor,
    rewardMinor: reward?.rewardMinor ?? setting.rewardMinor,
    rewardCurrency: reward?.currency ?? setting.currency,
  };
}

function alertVelocity(codeId: string, now: Date): void {
  const key = `${codeId}:${now.toISOString().slice(0, 10)}`;
  if (velocityAlerted.has(key)) return;
  velocityAlerted.add(key);
  logger.warn(
    { referral_code_id: codeId, alert: "referrals.code_velocity" },
    "referrals.code_velocity",
  );
  captureWarning("referrals.code_velocity", { referral_code_id: codeId });
}

async function creditOffer(
  executor: OrderExecutor,
  input: ReferralQuoteInput,
  totalAfterOfferMinor: number,
): Promise<CreditOffer | null> {
  if (input.sessionCustomerId === null || input.mode === "demo") return null;
  const lots = await usableLots(executor, {
    customerId: input.sessionCustomerId,
    mode: input.mode as CreditMode,
    now: input.now,
    lock: input.lock,
  });
  const available = availableByCurrency(lots);
  const here = available.get(input.currency) ?? 0;
  if (here === 0) {
    const other = [...available.keys()][0];
    return other === undefined
      ? null
      : { kind: "other_currency", currency: other };
  }
  if (input.keepCredit) return { kind: "kept", availableMinor: here };
  const programme = await loadProgramme(executor);
  const amountMinor = creditApplicable({
    availableMinor: here,
    totalMinor: totalAfterOfferMinor,
    shareBp: programme.maxCreditShareBp,
    minChargeMinor: MIN_CHARGE_MINOR[input.currency] ?? 0,
  });
  if (amountMinor === 0) return null;
  return {
    kind: "applied",
    amountMinor,
    lots: lots.filter((lot) => lot.currency === input.currency),
  };
}

/** Spreads `amount` over the deliveries by what they cost, then over each delivery's lines. */
export function spread(
  lines: readonly CostLine[],
  amountMinor: number,
  currency: string,
): Map<string, number> {
  const shares = new Map<string, number>();
  if (amountMinor === 0) return shares;
  const orderKeys = [...new Set(lines.map((line) => line.orderKey))];
  const orders = orderKeys.map((orderKey) => ({
    orderKey,
    grossMinor: lines
      .filter((line) => line.orderKey === orderKey)
      .reduce((sum, line) => sum + line.amountMinor, 0),
    currency,
  }));
  for (const order of allocateDiscount(orders, { amountMinor, currency })) {
    const own = lines
      .filter((line) => line.orderKey === order.orderKey)
      .map((line) => ({ ...line, grossMinor: line.amountMinor, currency }));
    for (const line of allocateDiscount(own, {
      amountMinor: order.shareMinor,
      currency,
    })) {
      shares.set(`${line.orderKey}:${line.lineKey}`, line.shareMinor);
    }
  }
  return shares;
}

/** The two reductions on the basket as it stands (the file header). */
export async function quoteReferralReductions(
  executor: OrderExecutor,
  input: ReferralQuoteInput,
): Promise<ReferralQuote> {
  if (input.mode === "demo") return NONE;
  let friend = await friendOffer(executor, input);
  const codeMinor = input.lines.reduce((sum, line) => sum + line.codeMinor, 0);
  let codeDropped = false;
  if (friend?.kind === "applied" && codeMinor > 0) {
    if (codeMinor > friend.amountMinor) {
      friend = { kind: "one_offer", amountMinor: friend.amountMinor };
    } else {
      codeDropped = true;
    }
  }
  // Without the code, every line costs its list price again.
  const base: readonly CostLine[] = input.lines.map((line) => ({
    orderKey: line.orderKey,
    lineKey: line.lineKey,
    amountMinor: line.listMinor - (codeDropped ? 0 : line.codeMinor),
  }));
  const friendMinor = friend?.kind === "applied" ? friend.amountMinor : 0;
  const afterCodeMinor = base.reduce((sum, line) => sum + line.amountMinor, 0);
  const friendShares = spread(base, friendMinor, input.currency);
  const afterOffer = base.map((line) => ({
    ...line,
    amountMinor:
      line.amountMinor -
      (friendShares.get(`${line.orderKey}:${line.lineKey}`) ?? 0),
  }));
  const credit = await creditOffer(
    executor,
    input,
    afterCodeMinor - friendMinor,
  );
  const creditMinor = credit?.kind === "applied" ? credit.amountMinor : 0;
  const creditShares = spread(afterOffer, creditMinor, input.currency);
  return {
    friend,
    credit,
    codeDropped,
    reductionMinor: friendMinor + creditMinor,
    shares: base.map((line) => {
      const key = `${line.orderKey}:${line.lineKey}`;
      return {
        orderKey: line.orderKey,
        lineKey: line.lineKey,
        friendMinor: friendShares.get(key) ?? 0,
        creditMinor: creditShares.get(key) ?? 0,
      };
    }),
  };
}

/** Thrown when the friend's offer was taken by another placement meanwhile (AC-21). */
export class ReferralChangedError extends Error {
  readonly code = "REFERRAL_CHANGED";
  constructor() {
    super("REFERRAL_CHANGED");
    this.name = "ReferralChangedError";
  }
}

/** A recipient of the purchase, compared in memory for the `same_recipient` signal only. */
export interface RecipientKey {
  readonly phoneE164: string;
  readonly postcode: string | null;
  readonly firstLine: string;
}

export interface CommitInput {
  readonly quote: ReferralQuote;
  readonly mode: "test" | "live";
  readonly currency: string;
  readonly purchaseId: string;
  /** The friend's customer row, after `upsertGuestCustomer`. */
  readonly buyerCustomerId: string;
  /** The id given to the referral, which the orders engine wrote as the reductions' source. */
  readonly referralId: string;
  readonly orders: readonly {
    readonly orderKey: number;
    readonly orderId: string;
  }[];
  readonly recipients: readonly RecipientKey[];
}

const RecipientSnapshot = z.object({
  phoneE164: z.string().optional(),
  postcode: z.string().optional(),
  addressLines: z.array(z.string()).optional(),
});

function sameRecipient(
  mine: readonly RecipientKey[],
  theirs: readonly z.infer<typeof RecipientSnapshot>[],
): boolean {
  const fold = (text: string | undefined | null) =>
    (text ?? "").trim().toLowerCase();
  return mine.some((recipient) =>
    theirs.some(
      (other) =>
        other.phoneE164 === recipient.phoneE164 ||
        (fold(other.postcode) !== "" &&
          fold(other.postcode) === fold(recipient.postcode) &&
          fold(other.addressLines?.[0]) === fold(recipient.firstLine)),
    ),
  );
}

function isFriendOnceViolation(error: unknown): boolean {
  const cause = (error as { cause?: unknown }).cause ?? error;
  return (
    typeof cause === "object" &&
    cause !== null &&
    (cause as { constraint_name?: unknown }).constraint_name ===
      "referral_friend_once"
  );
}

/** What each order's lines carry of the quote, summed per order. */
export function orderTotals(
  quote: ReferralQuote,
  orderKey: number,
): { readonly friendMinor: number; readonly creditMinor: number } {
  let friendMinor = 0;
  let creditMinor = 0;
  for (const share of quote.shares) {
    if (share.orderKey !== orderKey) continue;
    friendMinor += share.friendMinor;
    creditMinor += share.creditMinor;
  }
  return { friendMinor, creditMinor };
}

/**
 * The referral row and the credit redeems of a placed purchase, in the placement transaction
 * (§5.2 `commit`). The referral is written `pending`, or `void` with `referrer_cap` when the
 * referrer already has the most rewards (the friend still gets the offer, AC-29).
 */
export async function commitReferralReductions(
  executor: OrderExecutor,
  input: CommitInput,
): Promise<void> {
  const { quote } = input;
  if (quote.friend?.kind === "applied") {
    const friend = quote.friend;
    const programme = await loadProgramme(executor);
    const [held] = await executor.execute(sql`
      SELECT count(*) AS n FROM referral
       WHERE referrer_customer_id = ${friend.referrerCustomerId}
         AND status IN ('pending', 'rewarded', 'revoked')`);
    const capped = Number(held?.["n"] ?? 0) >= programme.maxRewardsPerReferrer;
    const theirs = await executor.execute(sql`
      SELECT recipient_snapshot FROM "order"
       WHERE customer_id = ${friend.referrerCustomerId} AND recipient_snapshot IS NOT NULL`);
    const signals = sameRecipient(
      input.recipients,
      theirs.map((row) =>
        RecipientSnapshot.parse(row["recipient_snapshot"] ?? {}),
      ),
    )
      ? ["same_recipient"]
      : [];
    try {
      await executor.execute(sql`
        INSERT INTO referral (id, referral_code_id, referrer_customer_id, friend_customer_id,
                              purchase_id, mode, currency_code, friend_reduction_minor,
                              min_order_minor, reward_minor, reward_currency_code, status,
                              end_reason, ended_at, signals)
        VALUES (${input.referralId}, ${friend.codeId}, ${friend.referrerCustomerId},
                ${input.buyerCustomerId}, ${input.purchaseId}, ${input.mode}, ${input.currency},
                ${friend.amountMinor}, ${friend.minOrderMinor}, ${friend.rewardMinor},
                ${friend.rewardCurrency}, ${capped ? "void" : "pending"},
                ${capped ? "referrer_cap" : null}, ${capped ? sql`now()` : null},
                ${`{${signals.join(",")}}`}::text[])`);
    } catch (error) {
      if (isFriendOnceViolation(error)) throw new ReferralChangedError();
      throw error;
    }
    logger.info(
      {
        referral_id: input.referralId,
        purchase_id: input.purchaseId,
        status: capped ? "void" : "pending",
      },
      "referrals.placed",
    );
  }
  if (quote.credit?.kind === "applied") {
    await redeemCredit(executor, {
      lots: quote.credit.lots,
      currency: input.currency,
      purchaseId: input.purchaseId,
      orders: input.orders
        .map((order) => ({
          orderId: order.orderId,
          amountMinor: orderTotals(quote, order.orderKey).creditMinor,
        }))
        .filter((order) => order.amountMinor > 0),
    });
  }
}
