/**
 * What the buyer surfaces read (spec 050 §5.3; AC-5, AC-7, AC-9, AC-29; TASK-486): the share
 * block's offer, the account's credit, the basket's note and the invite landing's verdict. Each
 * read runs in the caller's transaction through an `OrderExecutor`; nothing here names a friend
 * (no email, phone, name, order or recipient is selected).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { REFERRAL_CODE_PATTERN } from "@/config/referrals";
import { type Money, MoneySchema } from "@/modules/i18n";
import type { OrderExecutor } from "@/modules/orders";

import {
  ensureReferralCode,
  loadProgramme,
  loadSetting,
  resolveReferralCode,
} from "./store";

const Int = z.coerce.number().int();

/** `referrals.enabled` (§2.1); an unseeded flag reads off. */
export async function referralsProgrammeOn(): Promise<boolean> {
  try {
    const { isEnabled } = await import("@/lib/flags");
    return await isEnabled("referrals.enabled");
  } catch (error) {
    if (error instanceof Error && error.name === "FlagNotSeededError") {
      return false;
    }
    throw error;
  }
}

/** An amount in integer minor units with its currency. */
export interface OfferMoney extends Money {
  readonly amountMinor: number;
}

/** `amountMinor` of `currency`, the currency checked against the registry. */
function moneyOf(amountMinor: number, currency: string): OfferMoney {
  const parsed = MoneySchema.parse({ amountMinor, currency });
  return { amountMinor, currency: parsed.currency };
}

/** The share block's facts: the referrer's code and the amounts it promises (§5.3). */
export interface ShareOffer {
  readonly code: string;
  /** The code currency's reward: the headline and the friend's reduction. */
  readonly reward: OfferMoney;
  readonly minimum: OfferMoney;
  /** Every other currency's reward, for "Friends paying in other currencies get …". */
  readonly others: readonly OfferMoney[];
  /** The referrer holds the programme's most rewards (AC-29): the capped text shows. */
  readonly capped: boolean;
  /** How long credit lasts, the programme setting the conditions sentence names. */
  readonly creditValidMonths: number;
}

/**
 * The share offer for `customerId`, whose code is made on first call in `currency` (the paid
 * purchase's, AC-4). Null for a redacted customer or a currency without amounts.
 */
export async function shareOffer(
  executor: OrderExecutor,
  customerId: string,
  currency: string,
): Promise<ShareOffer | null> {
  const code = await ensureReferralCode(executor, customerId, currency);
  if (code === null) return null;
  const setting = await loadSetting(executor, code.currency);
  if (setting === null) return null;
  const programme = await loadProgramme(executor);
  const others = await executor.execute(sql`
    SELECT currency_code, reward_minor FROM referral_setting
     WHERE currency_code <> ${code.currency} ORDER BY currency_code`);
  const [held] = await executor.execute(sql`
    SELECT count(*) AS n FROM referral
     WHERE referrer_customer_id = ${customerId}
       AND status IN ('pending', 'rewarded', 'revoked')`);
  return {
    code: code.code,
    reward: moneyOf(setting.rewardMinor, setting.currency),
    minimum: moneyOf(setting.minOrderMinor, setting.currency),
    others: others.map((row) => {
      const parsed = z
        .object({ currency_code: z.string(), reward_minor: Int })
        .parse(row);
      return moneyOf(parsed.reward_minor, parsed.currency_code);
    }),
    capped: Int.parse(held?.["n"] ?? 0) >= programme.maxRewardsPerReferrer,
    creditValidMonths: programme.creditValidMonths,
  };
}

/**
 * The share offer of a paid order's buyer (the confirmation, AC-4, AC-5): `live` orders only, as
 * drawn (`confirmation-*`: absent in `demo` and `test`). Null for any other order.
 */
export async function orderShareOffer(
  executor: OrderExecutor,
  orderId: string,
): Promise<ShareOffer | null> {
  const [row] = await executor.execute(sql`
    SELECT customer_id, buyer_currency_code, mode FROM "order" WHERE id = ${orderId}`);
  const parsed = z
    .object({
      customer_id: z.uuid().nullable(),
      buyer_currency_code: z.string(),
      mode: z.string(),
    })
    .nullable()
    .parse(row ?? null);
  if (
    parsed === null ||
    parsed.mode !== "live" ||
    parsed.customer_id === null
  ) {
    return null;
  }
  return shareOffer(executor, parsed.customer_id, parsed.buyer_currency_code);
}

/** `/{locale}/invite/{code}`: the only form of the friend's link (§2.3). */
export function invitePath(locale: string, code: string): string {
  return `/${locale}/invite/${code}`;
}

/**
 * The account's share offer: the customer's code currency, else the currency of their latest
 * paid live order. Null for a customer who has never paid (no code is made for them).
 */
export async function accountShareOffer(
  executor: OrderExecutor,
  customerId: string,
): Promise<ShareOffer | null> {
  const [row] = await executor.execute(sql`
    SELECT coalesce(
      (SELECT currency_code FROM referral_code WHERE customer_id = ${customerId}),
      (SELECT buyer_currency_code FROM "order"
        WHERE customer_id = ${customerId} AND mode = 'live'
          AND status NOT IN ('placed', 'abandoned', 'payment_failed')
        ORDER BY created_at DESC LIMIT 1)
    ) AS currency_code`);
  const currency = z
    .string()
    .nullable()
    .parse(row?.["currency_code"] ?? null);
  return currency === null ? null : shareOffer(executor, customerId, currency);
}

/** A grant's state on the credit page (§5.3 `account.credit.state.*`). */
export type GrantState = "available" | "used" | "expired" | "removed";

/**
 * A grant's state: removed once revoked, expired once past its use-by or swept, used when nothing
 * is left, otherwise available.
 */
export function grantState(grant: {
  readonly remainingMinor: number;
  readonly expiresAt: Date;
  readonly revoked: boolean;
  readonly expired: boolean;
  readonly now: Date;
}): GrantState {
  if (grant.revoked) return "removed";
  if (grant.expired) return "expired";
  if (grant.remainingMinor === 0) return "used";
  return grant.expiresAt.getTime() <= grant.now.getTime()
    ? "expired"
    : "available";
}

/** One grant as the credit page lists it. */
export interface CreditGrantView {
  readonly id: string;
  readonly amount: OfferMoney;
  readonly remaining: OfferMoney;
  readonly grantedAt: Date;
  readonly expiresAt: Date;
  readonly state: GrantState;
}

/** One currency's available credit and its earliest use-by. */
export interface CreditBalance {
  readonly available: OfferMoney;
  readonly useBy: Date;
}

/** The referrer's credit (AC-7): balances per currency, grants, and the counts. */
export interface CreditSummary {
  readonly balances: readonly CreditBalance[];
  readonly grants: readonly CreditGrantView[];
  readonly waiting: number;
  readonly rewarded: number;
  readonly rewardsLeft: number;
}

const GrantRow = z.object({
  grant_id: z.uuid(),
  currency_code: z.string(),
  amount_minor: Int,
  remaining_minor: Int,
  granted_at: z.coerce.date(),
  expires_at: z.coerce.date(),
  revoked: z.boolean(),
  expired: z.boolean(),
});

/** Available credit per currency, the earliest use-by first within each (pure). */
export function balancesOf(
  grants: readonly CreditGrantView[],
): CreditBalance[] {
  const byCurrency = new Map<string, CreditBalance>();
  for (const grant of grants) {
    if (grant.state !== "available") continue;
    const seen = byCurrency.get(grant.amount.currency);
    byCurrency.set(grant.amount.currency, {
      available: moneyOf(
        (seen?.available.amountMinor ?? 0) + grant.remaining.amountMinor,
        grant.amount.currency,
      ),
      useBy:
        seen === undefined || grant.expiresAt < seen.useBy
          ? grant.expiresAt
          : seen.useBy,
    });
  }
  return [...byCurrency.values()].sort((a, b) =>
    a.available.currency.localeCompare(b.available.currency),
  );
}

/** The customer's credit in `modes` at `now`, newest grant first. */
export async function creditSummary(
  executor: OrderExecutor,
  input: {
    readonly customerId: string;
    readonly modes: readonly ("test" | "live")[];
    readonly now: Date;
  },
): Promise<CreditSummary> {
  const modes = sql.join(
    input.modes.map((mode) => sql`${mode}`),
    sql`, `,
  );
  const rows = await executor.execute(sql`
    SELECT b.grant_id, b.currency_code, b.amount_minor, b.remaining_minor, b.granted_at,
           b.expires_at,
           EXISTS (SELECT 1 FROM store_credit_movement m
                    WHERE m.grant_id = b.grant_id AND m.kind = 'revoke') AS revoked,
           EXISTS (SELECT 1 FROM store_credit_movement m
                    WHERE m.grant_id = b.grant_id AND m.kind = 'expire') AS expired
      FROM store_credit_balance b
     WHERE b.customer_id = ${input.customerId} AND b.mode IN (${modes})
     ORDER BY b.granted_at DESC, b.grant_id`);
  const grants = rows.map((row): CreditGrantView => {
    const parsed = GrantRow.parse(row);
    return {
      id: parsed.grant_id,
      amount: moneyOf(parsed.amount_minor, parsed.currency_code),
      remaining: moneyOf(parsed.remaining_minor, parsed.currency_code),
      grantedAt: parsed.granted_at,
      expiresAt: parsed.expires_at,
      state: grantState({
        remainingMinor: parsed.remaining_minor,
        expiresAt: parsed.expires_at,
        revoked: parsed.revoked,
        expired: parsed.expired,
        now: input.now,
      }),
    };
  });
  const programme = await loadProgramme(executor);
  const [counts] = await executor.execute(sql`
    SELECT count(*) FILTER (WHERE status = 'pending') AS waiting,
           count(*) FILTER (WHERE status = 'rewarded') AS rewarded,
           count(*) FILTER (WHERE status IN ('pending', 'rewarded', 'revoked')) AS held
      FROM referral WHERE referrer_customer_id = ${input.customerId}`);
  const parsed = z
    .object({ waiting: Int, rewarded: Int, held: Int })
    .parse(counts);
  return {
    balances: balancesOf(grants),
    grants,
    waiting: parsed.waiting,
    rewarded: parsed.rewarded,
    rewardsLeft: Math.max(0, programme.maxRewardsPerReferrer - parsed.held),
  };
}

/** The basket's note (§5.3 "Basket"): the offer waits, or how much more it needs. */
export type BasketOffer =
  | {
      readonly kind: "saved";
      readonly reward: OfferMoney;
      readonly minimum: OfferMoney;
    }
  | {
      readonly kind: "short";
      readonly reward: OfferMoney;
      readonly short: OfferMoney;
    };

/** The note for `listTotal` (pure): `short` below the minimum, else `saved`. */
export function basketOfferOf(
  setting: { readonly rewardMinor: number; readonly minOrderMinor: number },
  listTotal: OfferMoney,
): BasketOffer {
  const reward = moneyOf(setting.rewardMinor, listTotal.currency);
  if (listTotal.amountMinor < setting.minOrderMinor) {
    return {
      kind: "short",
      reward,
      short: moneyOf(
        setting.minOrderMinor - listTotal.amountMinor,
        listTotal.currency,
      ),
    };
  }
  return {
    kind: "saved",
    reward,
    minimum: moneyOf(setting.minOrderMinor, listTotal.currency),
  };
}

/**
 * The basket's note for the `fo_ref` value or the draft's code: null when the value is no
 * active code or the basket's currency has no amounts. The caller checks the switch first.
 */
export async function basketOffer(
  executor: OrderExecutor,
  input: { readonly codeText: string; readonly listTotal: OfferMoney },
): Promise<BasketOffer | null> {
  const code = await resolveReferralCode(executor, input.codeText);
  if (code === null || !code.active) return null;
  const setting = await loadSetting(executor, input.listTotal.currency);
  return setting === null ? null : basketOfferOf(setting, input.listTotal);
}

/**
 * The invite landing's verdict (§5.2, AC-9): the code to store, upper-cased, or null when the
 * value is malformed, unknown or disabled. The caller checks the switch before calling.
 */
export async function landingCode(
  executor: OrderExecutor,
  text: string,
): Promise<string | null> {
  if (!REFERRAL_CODE_PATTERN.test(text.trim().toUpperCase())) return null;
  const code = await resolveReferralCode(executor, text);
  return code !== null && code.active ? code.code : null;
}
