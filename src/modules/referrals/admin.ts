/**
 * What `/admin/referrals` reads and writes (spec 050 §2.7, §5.2 "Schemas", §5.3; AC-37, AC-38;
 * TASK-487).
 *
 *  - `referralMetrics`: per currency for a range, the referred purchases by status, revenue
 *    kept, friend reductions on kept orders, credit granted, redeemed net of releases, expired,
 *    revoked, and outstanding (Σ remaining of unexpired grants, as of now). Three statements
 *    whatever the number of referrals; no figure adds two currencies.
 *  - `referralFinance`: spec 030b's two overview lines per currency (referral cost, credit
 *    outstanding), one statement over the same three queries, so both pages agree (AC-39).
 *  - `referralList`: the range's referrals with their code, status, end reason and signals, and
 *    the first order of the friend's purchase for the link. One statement. No friend's name,
 *    email, phone or recipient is selected.
 *  - `adminVoidReferral`: a `pending` referral becomes `void`, `admin`; anything else is refused.
 *  - `adminDisableCode`: an active code becomes `disabled` with its reason; the next landing sets
 *    no cookie (the landing sets one only for a code `resolveReferralCode` reads as active).
 *
 * Every write runs in the caller's admin transaction (`requirePermission('referrals.manage')`
 * first), so spec 012's trigger writes the audit row; the void's typed reason travels as the
 * audit reason. Nothing here touches an order, an order line or an order reduction, and nothing
 * creates a grant.
 */
import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { logger } from "@/lib/logger";
import type { OrderExecutor } from "@/modules/orders";

import { endReferral, NOT_KEPT } from "./referrals";

/** The longest range the metrics read (§5.2 `ReferralsRangeSchema`). */
const MAX_RANGE_DAYS = 366;
const DAY_MS = 86_400_000;

export const ReferralsRangeSchema = z
  .object({
    /** Inclusive start instant. */
    from: z.date(),
    /** Exclusive end instant. */
    to: z.date(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/u)
      .optional(),
    mode: z.enum(["live", "test"]),
  })
  .strict()
  .refine((range) => range.from < range.to, {
    error: "from_after_to",
    path: ["from"],
  })
  .refine(
    (range) =>
      range.to.getTime() - range.from.getTime() <= MAX_RANGE_DAYS * DAY_MS,
    { error: "too_long", path: ["from"] },
  );
export type ReferralsRange = z.infer<typeof ReferralsRangeSchema>;

export const AdminVoidReferralSchema = z
  .object({
    referralId: z.uuid(),
    reason: z.string().trim().min(10).max(500),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .strict();
export type AdminVoidReferral = z.infer<typeof AdminVoidReferralSchema>;

export const AdminDisableCodeSchema = z
  .object({
    codeId: z.uuid(),
    reason: z.enum(["admin_abuse", "admin_other"]),
  })
  .strict();
export type AdminDisableCode = z.infer<typeof AdminDisableCodeSchema>;

export const REFERRAL_STATUSES = [
  "pending",
  "rewarded",
  "void",
  "revoked",
] as const;
export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

/** One currency's figures for a range; every amount in that currency's minor units. */
export interface ReferralCurrencyMetrics {
  readonly currency: string;
  readonly purchases: Readonly<Record<ReferralStatus, number>>;
  readonly revenueKeptMinor: number;
  readonly friendReductionsMinor: number;
  readonly creditGrantedMinor: number;
  readonly grants: number;
  readonly creditRedeemedMinor: number;
  readonly redeemedOrders: number;
  readonly creditExpiredMinor: number;
  readonly creditRevokedMinor: number;
  readonly creditOutstandingMinor: number;
}

const Int = z.coerce.number().int();

const ReferredRow = z.object({
  currency_code: z.string(),
  pending: Int,
  rewarded: Int,
  void: Int,
  revoked: Int,
  kept_minor: Int,
  reduction_minor: Int,
});

const LedgerRow = z.object({
  currency_code: z.string(),
  granted_minor: Int,
  grants: Int,
  redeemed_minor: Int,
  redeemed_orders: Int,
  expired_minor: Int,
  revoked_minor: Int,
});

const OutstandingRow = z.object({
  currency_code: z.string(),
  outstanding_minor: Int,
});

function emptyMetrics(currency: string): ReferralCurrencyMetrics {
  return {
    currency,
    purchases: { pending: 0, rewarded: 0, void: 0, revoked: 0 },
    revenueKeptMinor: 0,
    friendReductionsMinor: 0,
    creditGrantedMinor: 0,
    grants: 0,
    creditRedeemedMinor: 0,
    redeemedOrders: 0,
    creditExpiredMinor: 0,
    creditRevokedMinor: 0,
    creditOutstandingMinor: 0,
  };
}

/** `AND x = currency` when the range names one, else nothing. */
function currencyFilter(column: string, currency: string | undefined) {
  return currency === undefined
    ? sql``
    : sql`AND ${sql.raw(column)} = ${currency}`;
}

/** The range's referred purchases per currency: counts by status, revenue kept, friend offers. */
function referredQuery(range: ReferralsRange): SQL {
  return sql`
    SELECT r.currency_code,
           count(*) FILTER (WHERE r.status = 'pending') AS pending,
           count(*) FILTER (WHERE r.status = 'rewarded') AS rewarded,
           count(*) FILTER (WHERE r.status = 'void') AS void,
           count(*) FILTER (WHERE r.status = 'revoked') AS revoked,
           coalesce(sum(k.kept_minor), 0) AS kept_minor,
           coalesce(sum(k.reduction_minor), 0) AS reduction_minor
      FROM referral r
      CROSS JOIN LATERAL (
        SELECT
          (SELECT coalesce(sum(o.buyer_total_minor), 0) FROM "order" o
            WHERE o.purchase_id = r.purchase_id AND o.status NOT IN ${NOT_KEPT})
          - (SELECT coalesce(sum(f.amount_minor), 0) FROM refund f
               JOIN "order" o ON o.id = f.order_id
              WHERE f.purchase_id = r.purchase_id AND f.status = 'succeeded'
                AND o.status NOT IN ${NOT_KEPT}) AS kept_minor,
          (SELECT coalesce(sum(d.amount_minor), 0) FROM order_reduction d
             JOIN "order" o ON o.id = d.order_id
            WHERE o.purchase_id = r.purchase_id AND d.kind = 'referral_friend'
              AND o.status NOT IN ${NOT_KEPT}) AS reduction_minor
      ) k
     WHERE r.mode = ${range.mode}
       AND r.created_at >= ${range.from.toISOString()}::timestamptz
       AND r.created_at < ${range.to.toISOString()}::timestamptz
       ${currencyFilter("r.currency_code", range.currency)}
     GROUP BY r.currency_code`;
}

/** The range's credit ledger per currency: granted, redeemed net of releases, expired, revoked. */
function ledgerQuery(range: ReferralsRange): SQL {
  const from = range.from.toISOString();
  const to = range.to.toISOString();
  return sql`
    SELECT x.currency_code,
           coalesce(sum(x.amount_minor) FILTER (WHERE x.kind = 'grant'), 0) AS granted_minor,
           count(*) FILTER (WHERE x.kind = 'grant') AS grants,
           -coalesce(sum(x.amount_minor) FILTER (WHERE x.kind IN ('redeem', 'release')), 0)
             AS redeemed_minor,
           count(DISTINCT x.order_id) FILTER (WHERE x.kind = 'redeem') AS redeemed_orders,
           -coalesce(sum(x.amount_minor) FILTER (WHERE x.kind = 'expire'), 0) AS expired_minor,
           -coalesce(sum(x.amount_minor) FILTER (WHERE x.kind = 'revoke'), 0) AS revoked_minor
      FROM (
        SELECT g.currency_code, 'grant' AS kind, g.amount_minor, NULL::uuid AS order_id
          FROM store_credit_grant g
         WHERE g.mode = ${range.mode} AND g.source = 'referral'
           AND g.granted_at >= ${from}::timestamptz AND g.granted_at < ${to}::timestamptz
        UNION ALL
        SELECT m.currency_code, m.kind, m.amount_minor, m.order_id
          FROM store_credit_movement m JOIN store_credit_grant g ON g.id = m.grant_id
         WHERE g.mode = ${range.mode}
           AND m.occurred_at >= ${from}::timestamptz AND m.occurred_at < ${to}::timestamptz
      ) x
     WHERE true ${currencyFilter("x.currency_code", range.currency)}
     GROUP BY x.currency_code`;
}

/** The credit still spendable at `now` per currency: the liability, whatever the range's dates. */
function outstandingQuery(range: ReferralsRange, now: Date): SQL {
  return sql`
    SELECT b.currency_code, coalesce(sum(b.remaining_minor), 0) AS outstanding_minor
      FROM store_credit_balance b
     WHERE b.mode = ${range.mode} AND b.expires_at > ${now.toISOString()}::timestamptz
       ${currencyFilter("b.currency_code", range.currency)}
     GROUP BY b.currency_code`;
}

/** The range's figures per currency, sorted by currency (the file header). */
export async function referralMetrics(
  executor: OrderExecutor,
  range: ReferralsRange,
  now: Date,
): Promise<readonly ReferralCurrencyMetrics[]> {
  const referred = await executor.execute(referredQuery(range));
  const ledger = await executor.execute(ledgerQuery(range));
  const outstanding = await executor.execute(outstandingQuery(range, now));

  const byCurrency = new Map<string, ReferralCurrencyMetrics>();
  const at = (currency: string) =>
    byCurrency.get(currency) ?? emptyMetrics(currency);
  for (const row of referred.map((raw) => ReferredRow.parse(raw))) {
    byCurrency.set(row.currency_code, {
      ...at(row.currency_code),
      purchases: {
        pending: row.pending,
        rewarded: row.rewarded,
        void: row.void,
        revoked: row.revoked,
      },
      revenueKeptMinor: row.kept_minor,
      friendReductionsMinor: row.reduction_minor,
    });
  }
  for (const row of ledger.map((raw) => LedgerRow.parse(raw))) {
    byCurrency.set(row.currency_code, {
      ...at(row.currency_code),
      creditGrantedMinor: row.granted_minor,
      grants: row.grants,
      creditRedeemedMinor: row.redeemed_minor,
      redeemedOrders: row.redeemed_orders,
      creditExpiredMinor: row.expired_minor,
      creditRevokedMinor: row.revoked_minor,
    });
  }
  for (const row of outstanding.map((raw) => OutstandingRow.parse(raw))) {
    byCurrency.set(row.currency_code, {
      ...at(row.currency_code),
      creditOutstandingMinor: row.outstanding_minor,
    });
  }
  return [...byCurrency.values()].sort((a, b) =>
    a.currency.localeCompare(b.currency),
  );
}

/** Spec 030b's referral lines for one currency (spec 050 §2.7, AC-39). */
export interface ReferralFinanceFigures {
  readonly currency: string;
  /** Friend offers on kept orders plus credit redeemed net of releases, in the range. */
  readonly referralCostMinor: bigint;
  /** Credit still spendable now: a liability. */
  readonly creditOutstandingMinor: bigint;
}

const FinanceRow = z.object({
  currency_code: z.string(),
  reduction_minor: z.coerce.bigint(),
  redeemed_minor: z.coerce.bigint(),
  outstanding_minor: z.coerce.bigint(),
});

/**
 * The finance overview's "Referral cost" and "Store credit outstanding" per currency, sorted by
 * currency, in one statement over `referralMetrics`' own three queries, so the figures equal
 * `/admin/referrals`' for the same range by construction. A currency with neither is left out.
 */
export async function referralFinance(
  executor: OrderExecutor,
  range: ReferralsRange,
  now: Date,
): Promise<readonly ReferralFinanceFigures[]> {
  const rows = await executor.execute(sql`
    WITH referred AS (${referredQuery(range)}),
         ledger AS (${ledgerQuery(range)}),
         outstanding AS (${outstandingQuery(range, now)}),
         currencies AS (
           SELECT currency_code FROM referred
           UNION SELECT currency_code FROM ledger
           UNION SELECT currency_code FROM outstanding)
    SELECT c.currency_code,
           coalesce(r.reduction_minor, 0)::text AS reduction_minor,
           coalesce(l.redeemed_minor, 0)::text AS redeemed_minor,
           coalesce(o.outstanding_minor, 0)::text AS outstanding_minor
      FROM currencies c
      LEFT JOIN referred r USING (currency_code)
      LEFT JOIN ledger l USING (currency_code)
      LEFT JOIN outstanding o USING (currency_code)
     ORDER BY c.currency_code`);
  return rows
    .map((raw) => FinanceRow.parse(raw))
    .map((row) => ({
      currency: row.currency_code,
      referralCostMinor: row.reduction_minor + row.redeemed_minor,
      creditOutstandingMinor: row.outstanding_minor,
    }))
    .filter(
      (row) =>
        row.referralCostMinor !== 0n || row.creditOutstandingMinor !== 0n,
    );
}

/** At most this many referrals are listed for a range, newest first. */
export const REFERRAL_LIST_LIMIT = 200;

const ListRow = z.object({
  id: z.uuid(),
  status: z.enum(REFERRAL_STATUSES),
  end_reason: z.string().nullable(),
  signals: z.array(z.string()),
  currency_code: z.string(),
  created_at: z.coerce.date(),
  rewarded_at: z.coerce.date().nullable(),
  updated_at: z.coerce.date(),
  code_id: z.uuid(),
  code: z.string(),
  code_status: z.enum(["active", "disabled"]),
  order_id: z.uuid().nullable(),
});

export interface ReferralListItem {
  readonly id: string;
  readonly status: ReferralStatus;
  readonly endReason: string | null;
  readonly signals: readonly string[];
  readonly currency: string;
  readonly createdAt: Date;
  readonly rewardedAt: Date | null;
  /** The optimistic lock the void form carries. */
  readonly updatedAt: string;
  readonly codeId: string;
  readonly code: string;
  readonly codeActive: boolean;
  /** The first order of the friend's purchase, for the admin order link. */
  readonly orderId: string | null;
}

/** The range's referrals with their signals (the file header). */
export async function referralList(
  executor: OrderExecutor,
  range: ReferralsRange,
): Promise<readonly ReferralListItem[]> {
  const rows = await executor.execute(sql`
    SELECT r.id, r.status, r.end_reason, r.signals, r.currency_code, r.created_at,
           r.rewarded_at, date_trunc('milliseconds', r.updated_at) AS updated_at,
           c.id AS code_id, c.code, c.status AS code_status,
           (SELECT o.id FROM "order" o WHERE o.purchase_id = r.purchase_id
             ORDER BY o.created_at, o.id LIMIT 1) AS order_id
      FROM referral r JOIN referral_code c ON c.id = r.referral_code_id
     WHERE r.mode = ${range.mode}
       AND r.created_at >= ${range.from.toISOString()}::timestamptz
       AND r.created_at < ${range.to.toISOString()}::timestamptz
       ${currencyFilter("r.currency_code", range.currency)}
     ORDER BY r.created_at DESC, r.id
     LIMIT ${REFERRAL_LIST_LIMIT}`);
  return rows.map((raw) => {
    const row = ListRow.parse(raw);
    return {
      id: row.id,
      status: row.status,
      endReason: row.end_reason,
      signals: row.signals,
      currency: row.currency_code,
      createdAt: row.created_at,
      rewardedAt: row.rewarded_at,
      updatedAt: row.updated_at.toISOString(),
      codeId: row.code_id,
      code: row.code,
      codeActive: row.code_status === "active",
      orderId: row.order_id,
    };
  });
}

export type AdminReferralResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly reason: "not_found" | "not_pending" | "stale";
    };

/** Voids a `pending` referral for an admin (AC-38); the reason is the audit row's. */
export async function adminVoidReferral(
  executor: OrderExecutor,
  input: AdminVoidReferral,
  now: Date,
): Promise<AdminReferralResult> {
  const [row] = await executor.execute(sql`
    SELECT id, status, date_trunc('milliseconds', updated_at) AS updated_at
      FROM referral WHERE id = ${input.referralId} FOR UPDATE`);
  if (row === undefined) return { ok: false, reason: "not_found" };
  const status = String(row["status"]);
  if (status !== "pending") return { ok: false, reason: "not_pending" };
  const stored = z.coerce.date().parse(row["updated_at"]).getTime();
  if (stored !== new Date(input.updatedAt).getTime()) {
    return { ok: false, reason: "stale" };
  }
  await endReferral(
    executor,
    { id: input.referralId, status },
    "void",
    "admin",
    now,
  );
  return { ok: true };
}

/** Disables an active code (AC-38); a disabled one is left as it is. */
export async function adminDisableCode(
  executor: OrderExecutor,
  input: AdminDisableCode,
): Promise<AdminReferralResult> {
  const rows = await executor.execute(sql`
    UPDATE referral_code SET status = 'disabled', disabled_reason = ${input.reason}
     WHERE id = ${input.codeId} AND status = 'active'
    RETURNING id`);
  if (rows.length === 0) {
    const [exists] = await executor.execute(
      sql`SELECT 1 FROM referral_code WHERE id = ${input.codeId}`,
    );
    if (exists === undefined) return { ok: false, reason: "not_found" };
    return { ok: true };
  }
  logger.info(
    { referral_code_id: input.codeId, reason: input.reason },
    "referrals.code_disabled",
  );
  return { ok: true };
}
