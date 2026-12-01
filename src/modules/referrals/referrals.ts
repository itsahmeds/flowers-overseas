/**
 * The referral's life after placement (spec 050 §5.2 "The outbox consumer", "Erasure"; AC-24 to
 * AC-29, AC-35 restore half, AC-43 erasure half; TASK-484).
 *
 * `referralsOutboxHandler` is the `referrals` target of the order outbox. It reads facts and
 * writes only referral rows and ledger rows: no `transition`, no `appendEvent`, no order column
 * (ADR-0009, AC-25). Idempotent by status checks (a referral moves `pending` → `rewarded`, `void`
 * or `revoked` once) and by the ledger's keys, so a replayed delivery writes nothing more.
 *
 * Rules, with `kept = Σ buyer_total_minor of the purchase's kept orders − Σ their succeeded
 * refunds` and `qualifies(kept, reduction, minimum)`:
 *  - `order.captured`: the friend's card fingerprint HMAC equal to one of the referrer's captured
 *    payments → `void`, `self_referral_payment`; to another customer's kept order's payment →
 *    `void`, `repeat_card`; each alerts once (the status moves once).
 *  - `order.abandoned`, `order.payment_failed`: `void`, `purchase_not_paid`; the purchase's credit
 *    redeems are released.
 *  - `order.delivered`: a `pending` referral that qualifies, with the referrer not erased and the
 *    code active, gets one grant and becomes `rewarded`.
 *  - cancellations and refunds: every order ended → `void`, `purchase_cancelled`; else below the
 *    minimum → `void` or `revoked` (`below_minimum`), the unspent credit removed. Separately, an
 *    order that spent credit and is refunded in full gets that credit back as a `restore` grant.
 *  - `order.chargeback_opened`: `void` or `revoked` (`chargeback`).
 *
 * Logs: ids, statuses, reasons and amounts only.
 */
import { createHmac } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { REFERRALS_CONFIG } from "@/config/referrals";
import { fingerprintHmacKey } from "@/lib/env.referrals";
import { logger } from "@/lib/logger";
import type {
  OrderEventType,
  OrderExecutor,
  OutboxHandler,
} from "@/modules/orders";

import {
  grantCredit,
  releasePurchaseCredit,
  restoreOrderCredit,
  revokeRemaining,
} from "./ledger";
import { creditExpiry, qualifies } from "./rules";
import { loadProgramme } from "./store";

/** Order statuses whose money is not kept (never paid, or given back in full). */
export const NOT_KEPT = sql`('abandoned', 'payment_failed', 'cancelled', 'cancelled_refunded', 'refunded_full')`;

export type ReferralEndReason =
  | "purchase_not_paid"
  | "purchase_cancelled"
  | "below_minimum"
  | "chargeback"
  | "self_referral_payment"
  | "repeat_card"
  | "referrer_cap"
  | "referrer_erased"
  | "admin";

const ReferralRow = z.object({
  id: z.uuid(),
  status: z.enum(["pending", "rewarded", "void", "revoked"]),
  referral_code_id: z.uuid(),
  referrer_customer_id: z.uuid(),
  purchase_id: z.uuid(),
  mode: z.enum(["test", "live"]),
  friend_reduction_minor: z.coerce.number().int(),
  min_order_minor: z.coerce.number().int(),
  reward_minor: z.coerce.number().int(),
  reward_currency_code: z.string(),
});
type Referral = z.infer<typeof ReferralRow>;

/** The referral of the order's purchase, locked for this transaction; null when there is none. */
async function referralOfOrder(
  executor: OrderExecutor,
  orderId: string,
): Promise<Referral | null> {
  const [row] = await executor.execute(sql`
    SELECT r.id, r.status, r.referral_code_id, r.referrer_customer_id, r.purchase_id, r.mode,
           r.friend_reduction_minor, r.min_order_minor, r.reward_minor, r.reward_currency_code
      FROM referral r JOIN "order" o ON o.purchase_id = r.purchase_id
     WHERE o.id = ${orderId}
       FOR UPDATE OF r`);
  return row === undefined ? null : ReferralRow.parse(row);
}

/** Moves a referral to its end state with its reason (once: the caller checked the status). */
export async function endReferral(
  executor: OrderExecutor,
  referral: { readonly id: string; readonly status: string },
  to: "void" | "revoked",
  reason: ReferralEndReason,
  now: Date,
): Promise<void> {
  await executor.execute(sql`
    UPDATE referral SET status = ${to}, end_reason = ${reason},
                        ended_at = ${now.toISOString()}::timestamptz
     WHERE id = ${referral.id}`);
  logger.info(
    { referral_id: referral.id, from: referral.status, to, reason },
    "referrals.status_changed",
  );
}

const PurchaseFacts = z.object({
  kept_minor: z.coerce.number().int(),
  all_ended: z.boolean(),
});

/** What the friend kept paying, and whether every order of the purchase ended unpaid or refunded. */
async function purchaseFacts(
  executor: OrderExecutor,
  purchaseId: string,
): Promise<z.infer<typeof PurchaseFacts>> {
  const [row] = await executor.execute(sql`
    SELECT
      (SELECT coalesce(sum(o.buyer_total_minor), 0) FROM "order" o
        WHERE o.purchase_id = ${purchaseId} AND o.status NOT IN ${NOT_KEPT})
      - (SELECT coalesce(sum(f.amount_minor), 0) FROM refund f JOIN "order" o ON o.id = f.order_id
          WHERE f.purchase_id = ${purchaseId} AND f.status = 'succeeded'
            AND o.status NOT IN ${NOT_KEPT}) AS kept_minor,
      (SELECT bool_and(o.status IN ('cancelled', 'cancelled_refunded', 'refunded_full'))
         FROM "order" o WHERE o.purchase_id = ${purchaseId}) AS all_ended`);
  return PurchaseFacts.parse(row);
}

/** Ends a referral and removes the unspent credit of its grant, when it was rewarded. */
async function withdraw(
  executor: OrderExecutor,
  referral: Referral,
  reason: ReferralEndReason,
  now: Date,
): Promise<void> {
  if (referral.status === "pending") {
    await endReferral(executor, referral, "void", reason, now);
    return;
  }
  if (referral.status !== "rewarded") return;
  await endReferral(executor, referral, "revoked", reason, now);
  const [grant] = await executor.execute(sql`
    SELECT id FROM store_credit_grant WHERE referral_id = ${referral.id}`);
  if (grant !== undefined) {
    const grantId = z.uuid().parse(grant["id"]);
    await revokeRemaining(
      executor,
      grantId,
      `revoke:${grantId}:${referral.id}`,
    );
  }
}

/** `order.delivered`: the one grant, or the void a disabled code or erased referrer leads to. */
async function reward(
  executor: OrderExecutor,
  referral: Referral,
  now: Date,
): Promise<void> {
  if (referral.status !== "pending") return;
  const facts = await purchaseFacts(executor, referral.purchase_id);
  if (
    !qualifies({
      keptMinor: facts.kept_minor,
      reductionMinor: referral.friend_reduction_minor,
      minOrderMinor: referral.min_order_minor,
    })
  ) {
    return;
  }
  const [state] = await executor.execute(sql`
    SELECT c.redacted, k.status AS code_status
      FROM customer c JOIN referral_code k ON k.id = ${referral.referral_code_id}
     WHERE c.id = ${referral.referrer_customer_id}`);
  if (state?.["redacted"] === true) {
    await endReferral(executor, referral, "void", "referrer_erased", now);
    return;
  }
  if (state?.["code_status"] !== "active") {
    await endReferral(executor, referral, "void", "admin", now);
    return;
  }
  const programme = await loadProgramme(executor);
  await grantCredit(executor, {
    customerId: referral.referrer_customer_id,
    mode: referral.mode,
    currency: referral.reward_currency_code,
    amountMinor: referral.reward_minor,
    grantedAt: now,
    expiresAt: creditExpiry(now, programme.creditValidMonths).expiresAt,
    source: { kind: "referral", referralId: referral.id },
  });
  await executor.execute(sql`
    UPDATE referral SET status = 'rewarded', rewarded_at = ${now.toISOString()}::timestamptz
     WHERE id = ${referral.id}`);
  logger.info(
    { referral_id: referral.id, from: "pending", to: "rewarded" },
    "referrals.status_changed",
  );
}

/** HMAC-SHA256 of a provider card fingerprint, or null when no key is configured. */
export function cardFingerprintHmac(
  fingerprint: string,
  source: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  const key = fingerprintHmacKey(source);
  if (!key.configured) return null;
  return createHmac("sha256", key.key)
    .update(fingerprint, "utf8")
    .digest("hex");
}

/** `order.captured`: the card checks (self-referral, repeat card). */
async function checkCard(
  executor: OrderExecutor,
  referral: Referral,
  now: Date,
  alert: ReferralAlert,
): Promise<void> {
  if (referral.status !== "pending") return;
  const [row] = await executor.execute(sql`
    SELECT
      EXISTS (SELECT 1 FROM payment q JOIN purchase pu ON pu.id = q.purchase_id
               WHERE pu.customer_id = ${referral.referrer_customer_id} AND q.status = 'captured'
                 AND q.card_fingerprint_hmac = p.card_fingerprint_hmac) AS referrer_card,
      EXISTS (SELECT 1 FROM payment q JOIN purchase pu ON pu.id = q.purchase_id
               WHERE pu.customer_id NOT IN (${referral.referrer_customer_id}, f.customer_id)
                 AND pu.mode = ${referral.mode} AND q.status = 'captured'
                 AND q.card_fingerprint_hmac = p.card_fingerprint_hmac
                 AND EXISTS (SELECT 1 FROM "order" o WHERE o.purchase_id = pu.id
                              AND o.status NOT IN ${NOT_KEPT})) AS repeat_card
      FROM payment p JOIN purchase f ON f.id = p.purchase_id
     WHERE p.purchase_id = ${referral.purchase_id} AND p.status = 'captured'
       AND p.card_fingerprint_hmac IS NOT NULL`);
  if (row === undefined) return;
  if (row["referrer_card"] === true) {
    await endReferral(executor, referral, "void", "self_referral_payment", now);
    alert("referrals.self_referral_payment", { referral_id: referral.id });
  } else if (row["repeat_card"] === true) {
    await endReferral(executor, referral, "void", "repeat_card", now);
    alert("referrals.repeat_card", { referral_id: referral.id });
  }
}

/** `order.cancelled`, `order.cancelled_refunded`, `order.refunded_*`: recompute `qualifies`. */
async function recheck(
  executor: OrderExecutor,
  referral: Referral,
  now: Date,
): Promise<void> {
  if (referral.status !== "pending" && referral.status !== "rewarded") return;
  const facts = await purchaseFacts(executor, referral.purchase_id);
  if (facts.all_ended && referral.status === "pending") {
    await endReferral(executor, referral, "void", "purchase_cancelled", now);
    return;
  }
  if (
    !qualifies({
      keptMinor: facts.kept_minor,
      reductionMinor: referral.friend_reduction_minor,
      minOrderMinor: referral.min_order_minor,
    })
  ) {
    await withdraw(executor, referral, "below_minimum", now);
  }
}

/** An ops alert by name with ids only (Sentry and `OPS_ALERT_EMAIL` in production). */
export type ReferralAlert = (
  name: string,
  fields: Readonly<Record<string, string>>,
) => void;

export interface ReferralsOutboxDeps {
  readonly now?: () => Date;
  readonly alert: ReferralAlert;
}

const REFUNDED_IN_FULL: ReadonlySet<OrderEventType> = new Set([
  "order.refunded_full",
  "order.cancelled_refunded",
]);

/** Applies the rules of the file header for one event of one order, in the caller's transaction. */
export async function applyReferralEvent(
  executor: OrderExecutor,
  event: { readonly orderId: string; readonly type: OrderEventType },
  deps: ReferralsOutboxDeps,
): Promise<void> {
  const now = (deps.now ?? (() => new Date()))();
  if (REFUNDED_IN_FULL.has(event.type)) {
    await restoreOrderCredit(
      executor,
      event.orderId,
      now,
      REFERRALS_CONFIG.restoreMinDays,
    );
  }
  const referral = await referralOfOrder(executor, event.orderId);
  switch (event.type) {
    case "order.abandoned":
    case "order.payment_failed": {
      const [order] = await executor.execute(sql`
        SELECT purchase_id FROM "order" WHERE id = ${event.orderId}`);
      if (order !== undefined) {
        await releasePurchaseCredit(
          executor,
          z.uuid().parse(order["purchase_id"]),
        );
      }
      if (referral?.status === "pending") {
        await endReferral(executor, referral, "void", "purchase_not_paid", now);
      }
      return;
    }
    case "order.captured":
      if (referral !== null)
        await checkCard(executor, referral, now, deps.alert);
      return;
    case "order.delivered":
      if (referral !== null) await reward(executor, referral, now);
      return;
    case "order.cancelled":
    case "order.cancelled_refunded":
    case "order.refunded_partial":
    case "order.refunded_full":
      if (referral !== null) await recheck(executor, referral, now);
      return;
    case "order.chargeback_opened":
      if (referral !== null)
        await withdraw(executor, referral, "chargeback", now);
      return;
    default:
      return;
  }
}

/** `referrals: referralsOutboxHandler(deps)`: `test` and `live` only (a demo order has no row). */
export function referralsOutboxHandler(
  deps: ReferralsOutboxDeps,
): OutboxHandler {
  return async (event, context) => {
    if (event.mode === "demo") return;
    await applyReferralEvent(context.executor, event, deps);
  };
}

/**
 * Spec 018's erasure calls this (§5.2 "Erasure"; AC-43): the code disabled (`erasure`), every
 * grant's remainder revoked, and the customer's `pending` referrals as a referrer voided
 * (`referrer_erased`). Referral rows keep their ids pointing at the pseudonymised customer.
 */
export async function onCustomerErased(
  executor: OrderExecutor,
  customerId: string,
  now: Date = new Date(),
): Promise<void> {
  await executor.execute(sql`
    UPDATE referral_code SET status = 'disabled', disabled_reason = 'erasure'
     WHERE customer_id = ${customerId} AND status = 'active'`);
  const grants = await executor.execute(sql`
    SELECT id FROM store_credit_grant WHERE customer_id = ${customerId} ORDER BY id`);
  for (const grant of grants) {
    const grantId = z.uuid().parse(grant["id"]);
    await revokeRemaining(executor, grantId, `erasure:${grantId}`);
  }
  const pending = await executor.execute(sql`
    SELECT id, status FROM referral
     WHERE referrer_customer_id = ${customerId} AND status = 'pending'
     ORDER BY id FOR UPDATE`);
  for (const row of pending) {
    await endReferral(
      executor,
      { id: z.uuid().parse(row["id"]), status: "pending" },
      "void",
      "referrer_erased",
      now,
    );
  }
}
