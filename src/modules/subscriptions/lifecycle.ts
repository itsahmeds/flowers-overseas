/**
 * A plan's life after placement (spec 049 §2 "Placement", §5.2 "Jobs"; AC-11; TASK-481).
 *
 *  - `planPaid`: spec 013's reconcile calls it in its own transaction once the plan's payment is
 *    captured (registered through `onPlanPaymentCaptured`): `pending_payment -> active` by
 *    `system:payments.reconcile` (one `subscription.paid` event, which S1 and the plan's
 *    `purchase` follow), then the first delivery is materialised when it is already within the
 *    lead. A replayed or reordered webhook reaches here at most once: reconcile writes nothing for
 *    a plan already past `pending_payment`.
 *  - `completePlans(now)` (`subscription.complete`, daily): an `active` plan with no `scheduled`
 *    delivery whose every materialised order is delivered or later, or cancelled, moves to
 *    `completed`.
 *  - `expireUnpaidPlans(closePayment, now)` (`subscription.expire_unpaid`): a `pending_payment`
 *    plan older than spec 013's unpaid window has its payment closed at the provider
 *    (`closePlanPayment`), then moves to `expired`.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { STATES } from "@/config/order-machine";
import { UNPAID_PURCHASE_TIMEOUT_MINUTES } from "@/config/payments";
import { logger } from "@/lib/logger";
import { withExecutor, type OrderExecutor } from "@/modules/orders";
import type { PlanPaymentClose } from "@/modules/payments";

import { materialiseOneWith } from "./materialise";
import { transitionWith } from "./service";

export const RECONCILE_ACTOR = "system:payments.reconcile";
export const COMPLETE_ACTOR = "system:subscription.complete";
export const EXPIRE_ACTOR = "system:subscription.expire_unpaid";

/** Order statuses after which a delivery is done: delivered or later, or cancelled. */
export const DONE_STATUSES: readonly string[] = STATES.filter((state) =>
  ["delivered", "closed", "cancelled"].includes(state.buyerProjection),
).map((state) => state.key);

/** The plan-captured handler (the file header). */
export async function planPaid(
  executor: OrderExecutor,
  subscriptionId: string,
  paymentId: string,
  now: Date,
): Promise<void> {
  await transitionWith(
    executor,
    subscriptionId,
    "subscription.paid",
    RECONCILE_ACTOR,
    {
      payment_id: paymentId,
    },
  );
  const [first] = await executor.execute(sql`
    SELECT id FROM subscription_delivery
    WHERE subscription_id = ${subscriptionId} AND status = 'scheduled'
    ORDER BY seq LIMIT 1`);
  if (first !== undefined) {
    await materialiseOneWith(executor, z.uuid().parse(first["id"]), now);
  }
  logger.info(
    { subscription_id: subscriptionId, payment_id: paymentId },
    "subscription_paid",
  );
}

type Transaction = <T>(
  fn: (executor: OrderExecutor) => Promise<T>,
) => Promise<T>;

const systemTransaction =
  (job: string): Transaction =>
  (fn) =>
    withExecutor(undefined, job, fn);

/** Moves every finished `active` plan to `completed`; returns how many. */
export async function completePlans(
  transaction: Transaction = systemTransaction("subscriptions.complete"),
): Promise<number> {
  const done = sql.join(
    DONE_STATUSES.map((status) => sql`${status}`),
    sql`, `,
  );
  const ids = await transaction(async (executor) => {
    const rows = await executor.execute(sql`
      SELECT s.id FROM subscription s
      WHERE s.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM subscription_delivery d
                        WHERE d.subscription_id = s.id AND d.status = 'scheduled')
        AND NOT EXISTS (SELECT 1 FROM subscription_delivery d JOIN "order" o ON o.id = d.order_id
                        WHERE d.subscription_id = s.id AND o.status NOT IN (${done}))`);
    return rows.map((row) => z.uuid().parse(row["id"]));
  });
  for (const id of ids) {
    await transaction((executor) =>
      transitionWith(
        executor,
        id,
        "subscription.completed",
        COMPLETE_ACTOR,
        {},
      ),
    );
  }
  return ids.length;
}

/**
 * Moves every `pending_payment` plan past the unpaid window to `expired`, once `closePayment` has
 * closed its payment (spec 049 §5.2: "cancels their payment intent"); a plan paid at the last
 * moment, or whose intent the provider did not cancel, is left for its own path. Returns how many
 * expired.
 */
export async function expireUnpaidPlans(
  closePayment: (subscriptionId: string) => Promise<PlanPaymentClose>,
  now: Date = new Date(),
  transaction: Transaction = systemTransaction("subscriptions.expire_unpaid"),
): Promise<number> {
  const cutoff = new Date(
    now.getTime() - UNPAID_PURCHASE_TIMEOUT_MINUTES * 60_000,
  );
  const ids = await transaction(async (executor) => {
    const rows = await executor.execute(sql`
      SELECT s.id FROM subscription s
      WHERE s.status = 'pending_payment' AND s.created_at <= ${cutoff.toISOString()}::timestamptz
      ORDER BY s.created_at, s.id`);
    return rows.map((row) => z.uuid().parse(row["id"]));
  });
  let expired = 0;
  for (const id of ids) {
    if ((await closePayment(id)) !== "closed") continue;
    const moved = await transaction(async (executor) => {
      const [plan] = await executor.execute(sql`
        SELECT status FROM subscription WHERE id = ${id} FOR UPDATE`);
      if (plan?.["status"] !== "pending_payment") return false;
      await transitionWith(
        executor,
        id,
        "subscription.expired",
        EXPIRE_ACTOR,
        {},
      );
      return true;
    });
    if (moved) expired += 1;
  }
  return expired;
}
