/**
 * A monthly-flowers plan's one charge (spec 049 §5.2 "Payment", "Refunds": requested amendments to
 * spec 013; AC-10, AC-11, AC-19; TASK-481).
 *
 *  - `startPayment({ kind: 'subscription', subscriptionId })` (through `startPlanPayment`): one
 *    `pending` payment row for the plan, committed before the provider call, then one intent for
 *    `subscription.total_minor` in its currency, automatic capture, `metadata.subject =
 *    'subscription'`, key `pi:create:{paymentId}`. No exported function takes an amount; nothing
 *    saves the card or charges it later (the founder's "charge at once, never hold cards",
 *    2026-10-14; spec 049 AC-10's grep gate).
 *  - `reconcilePlanPayment`: `reconcile`'s branch for a payment with no purchase. On a succeeded
 *    intent for the plan's total, the payment is `captured` and the registered plan handler (the
 *    `subscriptions` module's: `subscription.paid`, the first delivery when due) runs in the same
 *    transaction; a plan already past `pending_payment` writes nothing, so a replayed, duplicated
 *    or reordered webhook changes nothing further.
 *  - `requestPlanRefund`: one `requested` refund on the plan's captured payment for scheduled
 *    deliveries refunded together (no order), under the payment row lock, never above the payment's
 *    headroom; `submitRefund` then sends it. A materialised delivery's refund is its order's
 *    (`refundCancelledOrder`, which finds the plan's payment through the delivery).
 *
 * `payments` never imports `subscriptions`: the plan handler is registered here at start-up
 * (`onPlanPaymentCaptured`), as the outbox handlers are. Logs carry ids and codes only.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { isCurrencyCode } from "@/config/currencies";
import { logger } from "@/lib/logger";
import { orderReference, type OrderExecutor } from "@/modules/orders";

import type { RefundReason } from "./events.ts";
import {
  ENDED_PAYMENT,
  WAITING,
  minorOf,
  reconcile,
  resolveLifecycle,
  setCaptured,
  systemTransaction,
  type Decision,
  type LifecycleDeps,
  type Payment,
  type Resolved,
  type StartPaymentResult,
} from "./lifecycle.ts";
import { paymentMethodTypesFor } from "./methods.ts";
import {
  isProviderFailure,
  type PaymentProvider,
  type ProviderIntent,
} from "./provider.ts";

/** What a payment pays for (spec 049 §5.2's `PaymentSubject`). */
export type PaymentSubject =
  | { readonly kind: "order"; readonly purchaseId: string }
  | { readonly kind: "subscription"; readonly subscriptionId: string };

/** Runs in `reconcile`'s transaction once a plan's payment is captured. */
export type PlanCapturedHandler = (
  executor: OrderExecutor,
  subscriptionId: string,
  paymentId: string,
  now: Date,
) => Promise<void>;

let planCaptured: PlanCapturedHandler | undefined;

/** Registers the plan handler, once per process (the `subscriptions` module does). */
export function onPlanPaymentCaptured(handler: PlanCapturedHandler): void {
  planCaptured = handler;
}

const Minor = z.coerce.number().int().nonnegative();

const PlanRow = z.object({
  id: z.uuid(),
  status: z.string().min(1),
  mode: z.enum(["test", "live"]),
  total_minor: Minor,
  currency_code: z.string().regex(/^[A-Z]{3}$/),
  destination_iso2: z.string().regex(/^[A-Z]{2}$/),
  buyer_country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
});
type Plan = z.infer<typeof PlanRow>;

async function readPlan(
  executor: OrderExecutor,
  subscriptionId: string,
  lock: boolean,
): Promise<Plan | null> {
  const [row] = await executor.execute(sql`
    SELECT s.id, s.status, s.mode, s.total_minor, s.currency_code, c.iso2 AS destination_iso2,
           s.buyer_snapshot ->> 'countryIso2' AS buyer_country
    FROM subscription s JOIN country c ON c.id = s.destination_country_id
    WHERE s.id = ${subscriptionId}
    ${lock ? sql`FOR UPDATE OF s` : sql``}`);
  return row === undefined ? null : PlanRow.parse(row);
}

const LivePaymentRow = z.object({
  id: z.uuid(),
  provider: z.string().min(1).optional(),
  status: z.string().min(1),
  provider_ref: z.string().nullable(),
});

interface PreparedPlan {
  readonly paymentId: string;
  readonly providerRef: string | null;
  readonly plan: Plan;
  readonly buyerCountry: string;
  readonly methodTypes: Parameters<
    Resolved["provider"]["createIntent"]
  >[0]["methodTypes"];
}

/** The plan half of `startPayment` (the file header). */
export async function startPlanPayment(
  subscriptionId: string,
  deps: LifecycleDeps,
): Promise<StartPaymentResult> {
  const id = z.uuid().parse(subscriptionId);
  const d = resolveLifecycle(deps);
  const sources = await d.methodSources();
  const prepared = await d.transaction(
    async (
      executor,
    ): Promise<
      PreparedPlan | Exclude<StartPaymentResult, { kind: "started" }>
    > => {
      const plan = await readPlan(executor, id, true);
      if (plan === null) return { kind: "not_payable", reason: "no_purchase" };
      if (plan.status !== "pending_payment") {
        return { kind: "not_payable", reason: "paid_or_closed" };
      }
      if (plan.buyer_country === null) return { kind: "payments_unavailable" };
      const [first, ...rest] = paymentMethodTypesFor(
        {
          buyerCountryDeclared: plan.buyer_country,
          currency: plan.currency_code,
        },
        sources,
      ).providerTypes;
      if (first === undefined) return { kind: "payments_unavailable" };
      const [existingRow] = await executor.execute(sql`
        SELECT id, status, provider_ref FROM payment
        WHERE subscription_id = ${id}
          AND status NOT IN (${ENDED_PAYMENT[0]}, ${ENDED_PAYMENT[1]})
        FOR UPDATE`);
      const existing =
        existingRow === undefined ? null : LivePaymentRow.parse(existingRow);
      if (existing?.status === "captured") {
        return { kind: "not_payable", reason: "paid_or_closed" };
      }
      let paymentId = existing?.id;
      if (paymentId === undefined) {
        const [row] = await executor.execute(sql`
          INSERT INTO payment (subscription_id, provider, status, amount_minor, currency_code,
                               livemode)
          VALUES (${id}, ${d.processor}, 'pending', ${plan.total_minor},
                  ${plan.currency_code}, ${plan.mode === "live"})
          RETURNING id`);
        paymentId = z.uuid().parse(row?.["id"]);
      }
      return {
        paymentId,
        providerRef: existing?.provider_ref ?? null,
        plan,
        buyerCountry: plan.buyer_country,
        methodTypes: [first, ...rest],
      };
    },
  );
  if (!("paymentId" in prepared)) return prepared;

  const { plan, paymentId } = prepared;
  if (!isCurrencyCode(plan.currency_code))
    return { kind: "payments_unavailable" };
  const intent = await d.provider.createIntent({
    amount: { amountMinor: plan.total_minor, currency: plan.currency_code },
    captureMethod: "automatic",
    methodTypes: prepared.methodTypes,
    metadata: {
      subject: "subscription",
      subscriptionId: plan.id,
      purchaseId: plan.id,
      paymentId,
      orderCount: 1,
      destinationCountries: [plan.destination_iso2],
      buyerCountryDeclared: prepared.buyerCountry,
      isFirstOrder: true,
      orderMode: plan.mode,
    },
    description: orderReference(plan.id),
    idempotencyKey: `pi:create:${paymentId}`,
  });
  if (isProviderFailure(intent)) {
    logger.warn(
      {
        subscription_id: plan.id,
        payment_id: paymentId,
        failure: intent.failure,
      },
      "payments.start_unavailable",
    );
    return { kind: "payments_unavailable" };
  }
  if (prepared.providerRef === null) {
    await d.transaction(async (executor) => {
      await executor.execute(sql`
        UPDATE payment SET provider_ref = ${intent.ref}
        WHERE id = ${paymentId} AND provider_ref IS NULL`);
    });
  }
  logger.info(
    { subscription_id: plan.id, payment_id: paymentId },
    "payments.started",
  );
  return {
    kind: "started",
    paymentId,
    intentRef: intent.ref,
    clientSecret: intent.clientSecret,
  };
}

/** `reconcile`'s plan branch, in its transaction (the file header). */
export async function reconcilePlanPayment(
  executor: OrderExecutor,
  payment: Payment,
  intent: ProviderIntent,
  d: Resolved,
): Promise<Decision> {
  const subscriptionId = z.uuid().parse(payment.subscription_id);
  const base = { paymentId: payment.id, purchaseId: null };
  const plan = await readPlan(executor, subscriptionId, true);
  if (plan === null) {
    d.alert("payment.unmatched_plan", { payment_id: payment.id });
    return { result: { outcome: "stale", ...base } };
  }
  const pending = plan.status === "pending_payment";

  if (intent.status === "canceled") {
    if ((ENDED_PAYMENT as readonly string[]).includes(payment.status)) {
      return { result: { outcome: "unchanged", ...base } };
    }
    d.alert("payment.unexpected_cancel", {
      payment_id: payment.id,
      subscription_id: subscriptionId,
    });
    return { result: { outcome: "unexpected_cancel", ...base } };
  }
  if (WAITING.has(intent.status)) {
    return { result: { outcome: pending ? "waiting" : "stale", ...base } };
  }
  // Price charged = price shown: the intent is for the plan's total, in its currency.
  if (
    minorOf(intent) !== plan.total_minor ||
    intent.amount.currency !== plan.currency_code
  ) {
    if (payment.status === "captured" || !pending) {
      return { result: { outcome: "stale", ...base } };
    }
    await executor.execute(sql`
      UPDATE payment SET status = 'failed', failed_at = ${d.now().toISOString()}::timestamptz
      WHERE id = ${payment.id}`);
    d.alert("payment.amount_mismatch", {
      payment_id: payment.id,
      subscription_id: subscriptionId,
    });
    return {
      result: { outcome: "amount_mismatch", ...base },
      after: "cancel_intent",
    };
  }
  if (intent.status === "succeeded") {
    if (payment.status === "captured" || !pending) {
      if (payment.status !== "captured" && plan.status === "expired") {
        // Paid after the unpaid window closed: the founder refunds or revives it by hand.
        d.alert("payment.captured_after_close", {
          payment_id: payment.id,
          subscription_id: subscriptionId,
        });
        return { result: { outcome: "captured_after_close", ...base } };
      }
      return { result: { outcome: "unchanged", ...base } };
    }
    if (planCaptured === undefined) {
      d.alert("payment.unmatched_plan", { payment_id: payment.id });
      return { result: { outcome: "waiting", ...base } };
    }
    await setCaptured(executor, payment, intent, d.now());
    await planCaptured(executor, subscriptionId, payment.id, d.now());
    return { result: { outcome: "captured", ...base } };
  }
  if (intent.status === "requires_payment_method") {
    const decline = intent.lastDecline;
    if (
      !pending ||
      decline === undefined ||
      decline.ref === payment.last_decline_ref
    ) {
      return { result: { outcome: pending ? "unchanged" : "stale", ...base } };
    }
    await executor.execute(sql`
      UPDATE payment SET attempts = ${payment.attempts + 1},
                         last_decline_code = ${decline.code},
                         last_decline_ref = ${decline.ref}
      WHERE id = ${payment.id}`);
    return { result: { outcome: "attempt_failed", ...base } };
  }
  return { result: { outcome: "unchanged", ...base } };
}

const PlanPaymentStateRow = z.object({
  status: z.string().min(1),
  payment_id: z.uuid().nullable(),
  provider: z.string().nullable(),
  provider_ref: z.string().nullable(),
  last_decline_code: z.string().nullable(),
});

async function planPaymentState(
  d: Resolved,
  subscriptionId: string,
): Promise<z.infer<typeof PlanPaymentStateRow> | null> {
  const [row] = await d.transaction((executor) =>
    executor.execute(sql`
      SELECT s.status, p.id AS payment_id, p.provider, p.provider_ref, p.last_decline_code
        FROM subscription s
        LEFT JOIN payment p ON p.subscription_id = s.id
                           AND p.status NOT IN (${ENDED_PAYMENT[0]}, ${ENDED_PAYMENT[1]})
       WHERE s.id = ${subscriptionId}`),
  );
  return row === undefined ? null : PlanPaymentStateRow.parse(row);
}

/** What `syncPlanPayment` found: the plan's status and its live payment's last decline code. */
export interface PlanPaymentState {
  readonly status: string;
  readonly lastDeclineCode: string | null;
}

/**
 * The checkout's read of a plan's payment (spec 049 §5.2; TASK-482): the provider's intent for the
 * plan's live payment, reconciled exactly as a webhook would be (so the return route after 3DS
 * and the island after a decline settle the plan without waiting for one), then the plan's
 * status. `null` for no such plan.
 */
export async function syncPlanPayment(
  subscriptionId: string,
  deps: LifecycleDeps,
): Promise<PlanPaymentState | null> {
  const id = z.uuid().parse(subscriptionId);
  const d = resolveLifecycle(deps);
  const before = await planPaymentState(d, id);
  if (before?.payment_id != null && before.provider_ref !== null) {
    const intent = await d
      .providerFor(before.provider ?? d.processor)
      .retrieveIntent(before.provider_ref);
    if (isProviderFailure(intent)) {
      logger.warn(
        { subscription_id: id, failure: intent.failure },
        "payments.sync_unavailable",
      );
    } else {
      await reconcile(before.payment_id, intent, deps);
    }
  }
  const after = await planPaymentState(d, id);
  return after === null
    ? null
    : { status: after.status, lastDeclineCode: after.last_decline_code };
}

export type PlanRefundRequest =
  | {
      readonly kind: "requested";
      readonly refundId: string;
      readonly amountMinor: number;
    }
  | { readonly kind: "not_refundable" }
  | { readonly kind: "not_captured" }
  | { readonly kind: "exceeds_captured" };

/**
 * One `requested` refund on the plan's captured payment for the cancelled, not yet refunded
 * scheduled deliveries `deliveryIds`, in the caller's transaction: the amount is their
 * `amount_minor` sum, read here (no caller passes an amount), and each delivery records the refund
 * at once, so none is refunded twice. The caller sends it with `submitRefund` after its commit.
 */
export async function requestPlanRefund(
  executor: OrderExecutor,
  input: {
    readonly subscriptionId: string;
    readonly deliveryIds: readonly string[];
    readonly reason: RefundReason;
    readonly actor: string;
  },
): Promise<PlanRefundRequest> {
  const [row] = await executor.execute(sql`
    SELECT id, currency_code, amount_captured_minor FROM payment
    WHERE subscription_id = ${input.subscriptionId} AND status = 'captured'
    FOR UPDATE`);
  if (row === undefined) return { kind: "not_captured" };
  const payment = z
    .object({
      id: z.uuid(),
      currency_code: z.string(),
      amount_captured_minor: Minor,
    })
    .parse(row);
  const ids = sql.join(
    input.deliveryIds.map((id) => sql`${z.uuid().parse(id)}::uuid`),
    sql`, `,
  );
  const [owed] = await executor.execute(sql`
    SELECT count(*) AS deliveries, coalesce(sum(amount_minor), 0) AS total
    FROM subscription_delivery
    WHERE subscription_id = ${input.subscriptionId} AND id IN (${ids})
      AND status = 'cancelled' AND refund_id IS NULL`);
  const amountMinor = Minor.parse(owed?.["total"] ?? 0);
  if (
    input.deliveryIds.length === 0 ||
    Minor.parse(owed?.["deliveries"] ?? 0) !== input.deliveryIds.length
  ) {
    return { kind: "not_refundable" };
  }
  const [asked] = await executor.execute(sql`
    SELECT coalesce(sum(amount_minor), 0) AS total FROM refund
    WHERE payment_id = ${payment.id} AND status IN ('requested', 'pending', 'succeeded')`);
  const headroom =
    payment.amount_captured_minor - Minor.parse(asked?.["total"] ?? 0);
  if (amountMinor > headroom) return { kind: "exceeds_captured" };
  const [inserted] = await executor.execute(sql`
    INSERT INTO refund (payment_id, subscription_id, amount_minor, currency_code, reason, status,
                        requested_by)
    VALUES (${payment.id}, ${input.subscriptionId}, ${amountMinor},
            ${payment.currency_code}, ${input.reason}, 'requested', ${input.actor})
    RETURNING id`);
  const refundId = z.uuid().parse(inserted?.["id"]);
  await executor.execute(sql`
    UPDATE subscription_delivery SET refund_id = ${refundId}
    WHERE subscription_id = ${input.subscriptionId} AND id IN (${ids})`);
  return { kind: "requested", refundId, amountMinor };
}

/** What closing an unpaid plan's payment found (`closePlanPayment`). */
export type PlanPaymentClose = "paid" | "closed" | "kept";

/**
 * Before an unpaid plan expires (spec 049 §5.2 "Jobs", `subscription.expire_unpaid`): its live
 * payment, if any, is reconciled once more (a plan paid at the last moment is `paid`, never
 * expired), then its intent is cancelled at the provider (key `void:{paymentId}`) and the row
 * ends `cancelled` (a method was tried) or `failed`. `kept` when the provider does not confirm the
 * cancel: the plan waits for the next run. The provider is built only when an intent exists.
 */
export async function closePlanPayment(
  subscriptionId: string,
  deps: Omit<LifecycleDeps, "provider"> & {
    readonly provider: () => PaymentProvider;
  },
): Promise<PlanPaymentClose> {
  const id = z.uuid().parse(subscriptionId);
  const transaction = deps.transaction ?? systemTransaction;
  const [row] = await transaction((executor) =>
    executor.execute(sql`
      SELECT id, provider, status, provider_ref FROM payment
      WHERE subscription_id = ${id}
        AND status NOT IN (${ENDED_PAYMENT[0]}, ${ENDED_PAYMENT[1]})`),
  );
  if (row === undefined) return "closed";
  const payment = LivePaymentRow.parse(row);
  if (payment.status === "captured") return "paid";
  if (payment.provider_ref !== null) {
    const lifecycle: LifecycleDeps = { ...deps, provider: deps.provider() };
    // Spec 014 AC-3: the processor that took the plan's payment, whatever the flags say now.
    const serving = resolveLifecycle(lifecycle).providerFor(
      payment.provider ?? "stripe",
    );
    const intent = await serving.retrieveIntent(payment.provider_ref);
    if (isProviderFailure(intent)) return "kept";
    const synced = await reconcile(payment.id, intent, lifecycle);
    if (synced.outcome === "captured") return "paid";
    const cancelled = await serving.cancel(
      payment.provider_ref,
      `void:${payment.id}`,
    );
    if (isProviderFailure(cancelled) || cancelled.status !== "canceled") {
      logger.warn(
        { subscription_id: id, payment_id: payment.id, outcome: "kept" },
        "payments.end_attempts_kept",
      );
      return "kept";
    }
  }
  const now = deps.now?.() ?? new Date();
  await transaction((executor) =>
    executor.execute(sql`
      UPDATE payment
      SET status = CASE WHEN method IS NULL THEN 'failed' ELSE 'cancelled' END,
          failed_at = CASE WHEN method IS NULL THEN ${now.toISOString()}::timestamptz
                      ELSE failed_at END
      WHERE id = ${payment.id} AND status NOT IN ('cancelled', 'failed', 'captured')`),
  );
  return "closed";
}
