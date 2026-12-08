/**
 * The store credit ledger (spec 050 §2.5, §5.1, §5.2 `storeCreditSource` commit, "The outbox
 * consumer", "Jobs", "Erasure"; AC-24, AC-28, AC-30, AC-34, AC-35, AC-36; TASK-484, TASK-485).
 *
 * Credit is lots (`store_credit_grant`) and signed movements (`store_credit_movement`), integer
 * minor units in the grant's currency. Nothing is ever updated or deleted (the database refuses,
 * `STORE_CREDIT_IMMUTABLE`), and a grant's remaining amount stays between 0 and its amount at
 * commit (`STORE_CREDIT_BALANCE_OUT_OF_RANGE`). Every write is idempotent by a unique key: a
 * grant by its referral or its restored order, a movement by its `idempotency_key`, so a replayed
 * event or a second job run writes nothing more.
 *
 * Logs: ids, amounts and currencies only.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { logger } from "@/lib/logger";
import type { OrderExecutor } from "@/modules/orders";

const Int = z.coerce.number().int();

/** The actor of every movement this module writes. */
export const REFERRALS_ACTOR = "system:referrals";
export const EXPIRY_ACTOR = "system:referrals.expiry";

export type CreditMode = "test" | "live";

export interface NewGrant {
  readonly customerId: string;
  readonly mode: CreditMode;
  readonly currency: string;
  readonly amountMinor: number;
  readonly grantedAt: Date;
  readonly expiresAt: Date;
  readonly source:
    | { readonly kind: "referral"; readonly referralId: string }
    | { readonly kind: "restore"; readonly orderId: string };
}

/** Writes a grant once; a second call for the same referral or order writes nothing (false). */
export async function grantCredit(
  executor: OrderExecutor,
  grant: NewGrant,
): Promise<boolean> {
  const referralId =
    grant.source.kind === "referral" ? grant.source.referralId : null;
  const orderId = grant.source.kind === "restore" ? grant.source.orderId : null;
  const rows = await executor.execute(sql`
    INSERT INTO store_credit_grant (customer_id, mode, currency_code, amount_minor, source,
                                    referral_id, restored_from_order_id, granted_at, expires_at)
    VALUES (${grant.customerId}, ${grant.mode}, ${grant.currency}, ${grant.amountMinor},
            ${grant.source.kind}, ${referralId}, ${orderId},
            ${grant.grantedAt.toISOString()}::timestamptz, ${grant.expiresAt.toISOString()}::timestamptz)
    ON CONFLICT DO NOTHING
    RETURNING id`);
  const id = rows[0]?.["id"];
  if (id !== undefined) {
    logger.info(
      {
        grant_id: String(id),
        amount_minor: grant.amountMinor,
        currency: grant.currency,
        source: grant.source.kind,
      },
      grant.source.kind === "referral"
        ? "referrals.credit_granted"
        : "referrals.credit_restored",
    );
  }
  return id !== undefined;
}

/** One movement, once per key (false when the key was already written). */
async function move(
  executor: OrderExecutor,
  movement: {
    readonly grantId: string;
    readonly currency: string;
    readonly kind: "redeem" | "release" | "expire" | "revoke";
    readonly amountMinor: number;
    readonly orderId?: string;
    readonly purchaseId?: string;
    readonly actor: string;
    readonly key: string;
  },
): Promise<boolean> {
  const rows = await executor.execute(sql`
    INSERT INTO store_credit_movement (grant_id, currency_code, kind, amount_minor, order_id,
                                       purchase_id, actor, idempotency_key)
    VALUES (${movement.grantId}, ${movement.currency}, ${movement.kind}, ${movement.amountMinor},
            ${movement.orderId ?? null}, ${movement.purchaseId ?? null}, ${movement.actor},
            ${movement.key})
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id`);
  return rows.length > 0;
}

const LotRow = z.object({
  grant_id: z.uuid(),
  currency_code: z.string(),
  remaining_minor: Int,
  expires_at: z.coerce.date(),
});

/** A grant with what is left of it. */
export interface CreditLot {
  readonly grantId: string;
  readonly currency: string;
  readonly remainingMinor: number;
  readonly expiresAt: Date;
}

function lotOf(row: unknown): CreditLot {
  const parsed = LotRow.parse(row);
  return {
    grantId: parsed.grant_id,
    currency: parsed.currency_code,
    remainingMinor: parsed.remaining_minor,
    expiresAt: parsed.expires_at,
  };
}

/**
 * The customer's usable lots in `mode`, oldest expiry first (§2.5). `lock` takes every grant of
 * the customer `FOR UPDATE` first, so two placements spending the same credit queue (AC-36).
 */
export async function usableLots(
  executor: OrderExecutor,
  input: {
    readonly customerId: string;
    readonly mode: CreditMode;
    readonly now: Date;
    readonly lock: boolean;
  },
): Promise<CreditLot[]> {
  if (input.lock) {
    await executor.execute(sql`
      SELECT id FROM store_credit_grant
       WHERE customer_id = ${input.customerId} AND mode = ${input.mode}
       ORDER BY id FOR UPDATE`);
  }
  const rows = await executor.execute(sql`
    SELECT grant_id, currency_code, remaining_minor, expires_at FROM store_credit_balance
     WHERE customer_id = ${input.customerId} AND mode = ${input.mode}
       AND remaining_minor > 0 AND expires_at > ${input.now.toISOString()}::timestamptz
     ORDER BY expires_at, grant_id`);
  return rows.map(lotOf);
}

/** Σ remaining of `lots` per currency. */
export function availableByCurrency(
  lots: readonly CreditLot[],
): ReadonlyMap<string, number> {
  const totals = new Map<string, number>();
  for (const lot of lots) {
    totals.set(
      lot.currency,
      (totals.get(lot.currency) ?? 0) + lot.remainingMinor,
    );
  }
  return totals;
}

/** Thrown when the credit a placement was quoted is no longer there (AC-34, AC-36). */
export class CreditChangedError extends Error {
  readonly code = "STORE_CREDIT_CHANGED";
  constructor() {
    super("STORE_CREDIT_CHANGED");
    this.name = "CreditChangedError";
  }
}

/**
 * Spends each order's share of the credit from `lots` in their order (oldest expiry first): one
 * `redeem` movement per (grant, order), key `redeem:{purchaseId}:{orderId}:{grantId}`. Throws
 * `CreditChangedError` when the lots no longer cover the shares.
 */
export async function redeemCredit(
  executor: OrderExecutor,
  input: {
    readonly lots: readonly CreditLot[];
    readonly currency: string;
    readonly purchaseId: string;
    readonly orders: readonly {
      readonly orderId: string;
      readonly amountMinor: number;
    }[];
  },
): Promise<void> {
  const left = input.lots
    .filter((lot) => lot.currency === input.currency)
    .map((lot) => ({ ...lot }));
  for (const order of input.orders) {
    let owed = order.amountMinor;
    for (const lot of left) {
      if (owed === 0) break;
      const take = Math.min(owed, lot.remainingMinor);
      if (take === 0) continue;
      await move(executor, {
        grantId: lot.grantId,
        currency: input.currency,
        kind: "redeem",
        amountMinor: -take,
        orderId: order.orderId,
        purchaseId: input.purchaseId,
        actor: REFERRALS_ACTOR,
        key: `redeem:${input.purchaseId}:${order.orderId}:${lot.grantId}`,
      });
      lot.remainingMinor -= take;
      owed -= take;
    }
    if (owed > 0) throw new CreditChangedError();
    logger.info(
      {
        order_id: order.orderId,
        amount_minor: order.amountMinor,
        currency: input.currency,
      },
      "referrals.credit_redeemed",
    );
  }
}

const RedeemRow = z.object({
  id: z.uuid(),
  grant_id: z.uuid(),
  currency_code: z.string(),
  amount_minor: Int,
  order_id: z.uuid(),
  purchase_id: z.uuid(),
});

/**
 * Gives back every redeem of the purchase that has none yet (§5.2 `order.abandoned`,
 * `order.payment_failed`; AC-35 release half): one `release` of the same amount on the same
 * grant, key `release:{movementId}`. The grant's expiry is unchanged.
 */
export async function releasePurchaseCredit(
  executor: OrderExecutor,
  purchaseId: string,
): Promise<number> {
  const rows = await executor.execute(sql`
    SELECT id, grant_id, currency_code, amount_minor, order_id, purchase_id
      FROM store_credit_movement
     WHERE purchase_id = ${purchaseId} AND kind = 'redeem'
     ORDER BY id FOR UPDATE`);
  let released = 0;
  for (const raw of rows) {
    const redeem = RedeemRow.parse(raw);
    const written = await move(executor, {
      grantId: redeem.grant_id,
      currency: redeem.currency_code,
      kind: "release",
      amountMinor: -redeem.amount_minor,
      orderId: redeem.order_id,
      purchaseId: redeem.purchase_id,
      actor: REFERRALS_ACTOR,
      key: `release:${redeem.id}`,
    });
    if (written) released += -redeem.amount_minor;
  }
  if (released > 0) {
    logger.info(
      { purchase_id: purchaseId, amount_minor: released },
      "referrals.credit_released",
    );
  }
  return released;
}

const RemainingRow = z.object({
  currency_code: z.string(),
  remaining_minor: Int,
});

/**
 * Removes what is left of a grant (§5.2: revoked referral, erasure): one `revoke` movement of the
 * remainder under `key`, none when nothing is left. Spent credit is never recovered.
 */
export async function revokeRemaining(
  executor: OrderExecutor,
  grantId: string,
  key: string,
): Promise<number> {
  await executor.execute(
    sql`SELECT id FROM store_credit_grant WHERE id = ${grantId} FOR UPDATE`,
  );
  const [row] = await executor.execute(sql`
    SELECT currency_code, remaining_minor FROM store_credit_balance WHERE grant_id = ${grantId}`);
  if (row === undefined) return 0;
  const lot = RemainingRow.parse(row);
  if (lot.remaining_minor <= 0) return 0;
  const written = await move(executor, {
    grantId,
    currency: lot.currency_code,
    kind: "revoke",
    amountMinor: -lot.remaining_minor,
    actor: REFERRALS_ACTOR,
    key,
  });
  if (!written) return 0;
  logger.info(
    {
      grant_id: grantId,
      amount_minor: lot.remaining_minor,
      currency: lot.currency_code,
    },
    "referrals.credit_revoked",
  );
  return lot.remaining_minor;
}

const DueRow = z.object({
  grant_id: z.uuid(),
  currency_code: z.string(),
  remaining_minor: Int,
  moves: Int,
});

/**
 * `referrals.credit_expiry` (§5.2 "Jobs"; AC-34): one `expire` movement of the remainder of each
 * grant past its expiry. The key carries the grant's movement count, so a second run (remainder 0)
 * writes nothing and a release after expiry is expired again by the next run.
 */
export async function expireCredit(
  executor: OrderExecutor,
  now: Date,
): Promise<number> {
  const rows = await executor.execute(sql`
    SELECT b.grant_id, b.currency_code, b.remaining_minor,
           (SELECT count(*) FROM store_credit_movement m WHERE m.grant_id = b.grant_id) AS moves
      FROM store_credit_balance b
     WHERE b.expires_at <= ${now.toISOString()}::timestamptz AND b.remaining_minor > 0
     ORDER BY b.grant_id`);
  let expired = 0;
  for (const raw of rows) {
    const due = DueRow.parse(raw);
    const written = await move(executor, {
      grantId: due.grant_id,
      currency: due.currency_code,
      kind: "expire",
      amountMinor: -due.remaining_minor,
      actor: EXPIRY_ACTOR,
      key: `expire:${due.grant_id}:${due.moves}`,
    });
    if (written) {
      expired += 1;
      logger.info(
        {
          grant_id: due.grant_id,
          amount_minor: due.remaining_minor,
          currency: due.currency_code,
        },
        "referrals.credit_expired",
      );
    }
  }
  return expired;
}

const RestoreRow = z.object({
  customer_id: z.uuid(),
  mode: z.enum(["test", "live"]),
  currency_code: z.string(),
  redeemed_minor: Int,
  latest_expiry: z.coerce.date().nullable(),
});

/**
 * Gives back the credit an order spent once it is cancelled or refunded in full (§5.2, §13 Q15;
 * AC-35 restore half): one `restore` grant of the order's redeemed amount net of releases,
 * expiring at the later of the redeemed grants' expiry and `now + restoreMinDays`, keyed by the
 * order. A replay writes nothing more.
 */
export async function restoreOrderCredit(
  executor: OrderExecutor,
  orderId: string,
  now: Date,
  restoreMinDays: number,
): Promise<boolean> {
  const [row] = await executor.execute(sql`
    SELECT g.customer_id, g.mode, m.currency_code,
           -sum(m.amount_minor)::bigint AS redeemed_minor, max(g.expires_at) AS latest_expiry
      FROM store_credit_movement m
      JOIN store_credit_grant g ON g.id = m.grant_id
     WHERE m.order_id = ${orderId} AND m.kind IN ('redeem', 'release')
     GROUP BY g.customer_id, g.mode, m.currency_code`);
  if (row === undefined) return false;
  const spent = RestoreRow.parse(row);
  if (spent.redeemed_minor <= 0 || spent.latest_expiry === null) return false;
  const floor = new Date(now.getTime() + restoreMinDays * 86_400_000);
  return grantCredit(executor, {
    customerId: spent.customer_id,
    mode: spent.mode,
    currency: spent.currency_code,
    amountMinor: spent.redeemed_minor,
    grantedAt: now,
    expiresAt: spent.latest_expiry > floor ? spent.latest_expiry : floor,
    source: { kind: "restore", orderId },
  });
}
