/**
 * Spec 050's two reductions on the basket (§2.4, §2.5, §5.2 `referralFriendSource`,
 * `storeCreditSource`, "Requirements on spec 047" items 2 and 3; §14 A-orchestrator-2026-10-25;
 * AC-13 to AC-23, AC-30 to AC-33; TASK-485).
 *
 * `draftReductionsOf` puts the friend's offer and store credit on top of spec 047's code: it
 * hands every priced line (its list price and the code's share) to `quoteReferralReductions`,
 * then works out what each line is paid, the total and the VAT by rate on the paid amounts
 * (spec 005 `vatBreakdown()`). Step 4 shows that total; placement runs the same function under
 * its locks and places only when the total is the one step 4 showed (price shown = price
 * charged). The florist's payout never reads any of it.
 *
 * `fo_ref` is read only here and only on the no-store checkout render (`rememberReferralCookie`);
 * the code value is never logged.
 */
import { REFERRAL_CODE_PATTERN } from "@/config/referrals";
import { logger } from "@/lib/logger";
import {
  type IntegerMoney,
  IntegerMoneySchema,
  type VatSplit,
  VatLineSchema,
  vatBreakdown,
} from "@/modules/catalog";
import type { OrderExecutor } from "@/modules/orders";
import {
  type ReferralQuote,
  quoteReferralReductions,
  resolveReferralCode,
} from "@/modules/referrals";

import type { AppliedDiscount, PricedDelivery } from "./discount";
import {
  type Draft,
  type DraftConnection,
  loadDraftForUpdate,
  saveDraftReferral,
  withDraftConnection,
} from "./draft";
import type { CheckoutFlagReader } from "./mode";
import type { StepContext } from "./steps";

/** Reads `referrals.enabled`; tests inject a fake. */
export type ReferralsFlagReader = () => Promise<boolean>;

const databaseReferralsFlag: ReferralsFlagReader = async () => {
  try {
    const { isEnabled } = await import("@/lib/flags");
    return await isEnabled("referrals.enabled");
  } catch (error) {
    if (error instanceof Error && error.name === "FlagNotSeededError") {
      return false;
    }
    throw error;
  }
};

/**
 * The reader a caller's context implies: its own `referralsFlag`, else the checkout flag reader it
 * injected (a test's fake answers every flag key), else the database.
 */
export function referralsFlagOf(context: {
  readonly referralsFlag?: ReferralsFlagReader | undefined;
  readonly flags?: CheckoutFlagReader | undefined;
}): ReferralsFlagReader {
  if (context.referralsFlag !== undefined) return context.referralsFlag;
  const injected = context.flags;
  if (injected === undefined) return databaseReferralsFlag;
  const read = injected as unknown as (key: string) => Promise<boolean>;
  return () => read("referrals.enabled");
}

/** The basket with the referral reductions on it. */
export interface DraftReductions {
  readonly quote: ReferralQuote;
  /** Spec 047's code when it still applies (the friend's larger or equal offer drops it). */
  readonly discount: AppliedDiscount | null;
  readonly total: IntegerMoney;
  readonly vat: readonly VatSplit[];
  /** Each line's share of every reduction, code included, by `{position}:{index}`. */
  readonly lineShares: ReadonlyMap<string, number>;
}

export interface ReductionsInput {
  readonly executor: OrderExecutor;
  readonly draft: Draft;
  readonly deliveries: readonly PricedDelivery[];
  readonly discount: AppliedDiscount | null;
  readonly sessionCustomerId: string | null;
  readonly now: Date;
  readonly lock: boolean;
  readonly referralsFlag?: ReferralsFlagReader | undefined;
}

const lineKey = (position: number, index: number) => `${position}:${index}`;

/** The basket's reductions (the file header); `null` when neither applies nor changes anything. */
export async function draftReductionsOf(
  input: ReductionsInput,
): Promise<DraftReductions | null> {
  const { draft, deliveries, discount } = input;
  const currency = deliveries[0]?.totals.total.currency;
  if (currency === undefined) return null;
  const codeShare = (position: number, index: number) =>
    discount?.allocation.find(
      (share) => share.position === position && share.index === index,
    )?.shareMinor ?? 0;
  const lines = deliveries.flatMap((delivery) =>
    delivery.totals.lines.map((entry, index) => ({
      orderKey: delivery.position,
      lineKey: index,
      listMinor: entry.amount.amountMinor,
      codeMinor: codeShare(delivery.position, index),
      vatRateBp: entry.vatRateBp,
    })),
  );
  const quote = await quoteReferralReductions(input.executor, {
    mode: draft.mode,
    currency,
    lines,
    buyer:
      draft.buyer === null
        ? null
        : { email: draft.buyer.email, phoneE164: draft.buyer.buyerPhone },
    sessionCustomerId: input.sessionCustomerId,
    referralCodeId: draft.referralCodeId,
    referralRemoved: draft.referralRemoved,
    keepCredit: draft.keepCredit,
    programmeOn: await (input.referralsFlag ?? databaseReferralsFlag)(),
    now: input.now,
    lock: input.lock,
  });
  if (quote.reductionMinor === 0 && !quote.codeDropped) {
    return quote.friend === null && quote.credit === null
      ? null
      : {
          quote,
          discount,
          total: totalOf(lines, true, new Map(), currency),
          vat: vatOf(lines, true, new Map(), currency),
          lineShares: new Map(
            lines.map((line) => [
              lineKey(line.orderKey, line.lineKey),
              line.codeMinor,
            ]),
          ),
        };
  }
  const extra = new Map(
    quote.shares.map((share) => [
      lineKey(share.orderKey, share.lineKey),
      share.friendMinor + share.creditMinor,
    ]),
  );
  const keepCode = !quote.codeDropped;
  return {
    quote,
    discount: keepCode ? discount : null,
    total: totalOf(lines, keepCode, extra, currency),
    vat: vatOf(lines, keepCode, extra, currency),
    lineShares: new Map(
      lines.map((line) => {
        const key = lineKey(line.orderKey, line.lineKey);
        return [key, (keepCode ? line.codeMinor : 0) + (extra.get(key) ?? 0)];
      }),
    ),
  };
}

interface PricedLine {
  readonly orderKey: number;
  readonly lineKey: number;
  readonly listMinor: number;
  readonly codeMinor: number;
  readonly vatRateBp: number;
}

function paidOf(
  line: PricedLine,
  keepCode: boolean,
  extra: ReadonlyMap<string, number>,
): number {
  return (
    line.listMinor -
    (keepCode ? line.codeMinor : 0) -
    (extra.get(lineKey(line.orderKey, line.lineKey)) ?? 0)
  );
}

function totalOf(
  lines: readonly PricedLine[],
  keepCode: boolean,
  extra: ReadonlyMap<string, number>,
  currency: string,
): IntegerMoney {
  return IntegerMoneySchema.parse({
    amountMinor: lines.reduce(
      (sum, line) => sum + paidOf(line, keepCode, extra),
      0,
    ),
    currency,
  });
}

function vatOf(
  lines: readonly PricedLine[],
  keepCode: boolean,
  extra: ReadonlyMap<string, number>,
  currency: string,
): readonly VatSplit[] {
  return vatBreakdown(
    lines.map((line) =>
      VatLineSchema.parse({
        rateBp: line.vatRateBp,
        grossMinor: paidOf(line, keepCode, extra),
        currency,
      }),
    ),
  );
}

/**
 * The `fo_ref` cookie onto the draft, once (§5.2: "set from `fo_ref` on the first no-store basket
 * or checkout render"): only when the draft has no code yet and the buyer has not removed the
 * offer, and only for a code that exists. Writes nothing otherwise. Returns the code's id once
 * saved, else null.
 */
export async function rememberReferralCookie(
  draft: Draft,
  cookieValue: string | null | undefined,
  now: Date,
  connection?: DraftConnection,
): Promise<string | null> {
  if (
    cookieValue === null ||
    cookieValue === undefined ||
    draft.referralCodeId !== null ||
    draft.referralRemoved ||
    draft.purchaseId !== null ||
    !REFERRAL_CODE_PATTERN.test(cookieValue.trim().toUpperCase())
  ) {
    return null;
  }
  return withDraftConnection(connection, async (executor) => {
    const found = await resolveReferralCode(executor, cookieValue);
    if (found === null) return null;
    const saved = await saveDraftReferral(
      draft.id,
      { referralCodeId: found.id },
      now,
      { executor },
    );
    if (saved) {
      logger.info(
        { draft_id: draft.id, referral_code_id: found.id },
        "referrals.code_remembered",
      );
    }
    return saved ? found.id : null;
  });
}

/** What "Remove offer" and "Keep my credit for later" change (spec 050 §5.3; AC-17, AC-30). */
export type ReferralChoice =
  { readonly referralRemoved: true } | { readonly keepCredit: boolean };

/**
 * `removeReferralOfferAction` and `keepCreditAction` without Next: the choice on the open draft,
 * under its row lock. `expired` when the draft is gone or placed; step 4 then re-renders with the
 * total the choice gives.
 */
export async function runReferralChoice(
  context: StepContext,
  choice: ReferralChoice,
): Promise<"saved" | "expired"> {
  const now = (context.now ?? (() => new Date()))();
  return withDraftConnection(context.connection, async (executor) => {
    const lookup = await loadDraftForUpdate(executor, context.token, now);
    if (lookup.status !== "active" || lookup.draft.purchaseId !== null) {
      return "expired";
    }
    await saveDraftReferral(lookup.draft.id, choice, now, { executor });
    return "saved";
  });
}
