/**
 * Cancelling a plan or one delivery (spec 049 §2 "Cancelling", §5.2 `cancel.ts`; AC-17, AC-18,
 * AC-19; TASK-481).
 *
 * Every delivery **not yet being prepared** is cancelled and refunded in full: deliveries still
 * `scheduled`, and materialised orders whose status is in spec 002's set P (before the delivery
 * morning's production start). A delivery being prepared, on its way or delivered is neither
 * cancelled nor refunded; the review lists it as still arriving.
 *
 *  - the scheduled ones: `cancelled` together, one refund through spec 013's refund service
 *    against the plan's payment for exactly their `amount_minor` sum (`requestPlanRefund`), each
 *    recording the refund;
 *  - each materialised order in P: spec 013's `cancelOrder`, whose refund (the `payments` outbox
 *    handler, `refundCancelledOrder`) draws on the plan's payment for exactly the order's amount
 *    and records it on the delivery.
 *
 * The payment's own check (`amount_refunded_minor <= amount_captured_minor`), the per-order
 * ceiling (`REFUND_EXCEEDS_ORDER`) and "a delivery records one refund" hold the invariants of
 * AC-19 on every path. A plan cancel also moves the plan to `cancelled` (actor `buyer` or
 * `admin:{uuid}`); one delivery leaves it `active`.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { SET_P } from "@/config/order-machine";
import { logger } from "@/lib/logger";
import { raiseLegacyAlert } from "@/modules/ops";
import { withExecutor, type OrderExecutor } from "@/modules/orders";
import {
  cancelOrder,
  requestPlanRefund,
  submitRefund,
  type RefundDeps,
} from "@/modules/payments";

import { DONE_STATUSES } from "./lifecycle";
import { appendEventWith, transitionWith } from "./service";

const BEING_CANCELLED: ReadonlySet<string> = new Set(SET_P);
const DONE: ReadonlySet<string> = new Set(DONE_STATUSES);

const DeliveryRow = z.object({
  id: z.uuid(),
  seq: z.coerce.number().int(),
  scheduled_date: z.string(),
  status: z.enum(["scheduled", "materialised", "cancelled"]),
  amount_minor: z.coerce.number().int(),
  order_id: z.uuid().nullable(),
  order_status: z.string().nullable(),
});
type DeliveryState = z.infer<typeof DeliveryRow>;

export interface RefundableDelivery {
  readonly deliveryId: string;
  readonly seq: number;
  readonly date: string;
  readonly amountMinor: number;
  readonly orderId: string | null;
}

/**
 * What a cancel would do now: the deliveries it refunds, and the seqs of those still arriving
 * (being prepared or on their way: neither refundable nor done).
 */
export interface CancelReview {
  readonly step: "review";
  readonly deliveries: readonly RefundableDelivery[];
  readonly stillArriving: readonly number[];
  readonly amountMinor: number;
  readonly currency: string;
}

export interface CancelResult {
  readonly step: "confirm";
  readonly cancelled: number;
  readonly refundedMinor: number;
  readonly currency: string;
  /** The scheduled deliveries' refund, sent once the transaction has committed. */
  readonly refundId: string | null;
  /** The cancelled deliveries' dates, for S3. */
  readonly dates: readonly string[];
}

function refundable(delivery: DeliveryState): boolean {
  if (delivery.status === "scheduled") return true;
  return (
    delivery.status === "materialised" &&
    delivery.order_status !== null &&
    BEING_CANCELLED.has(delivery.order_status)
  );
}

async function readDeliveries(
  executor: OrderExecutor,
  subscriptionId: string,
  only?: string,
): Promise<DeliveryState[]> {
  const rows = await executor.execute(sql`
    SELECT d.id, d.seq, d.scheduled_date::text AS scheduled_date, d.status, d.amount_minor,
           d.order_id, o.status AS order_status
    FROM subscription_delivery d LEFT JOIN "order" o ON o.id = d.order_id
    WHERE d.subscription_id = ${subscriptionId}
      ${only === undefined ? sql`` : sql`AND d.id = ${only}`}
    ORDER BY d.seq
    FOR UPDATE OF d`);
  return rows.map((row) => DeliveryRow.parse(row));
}

async function lockPlan(
  executor: OrderExecutor,
  subscriptionId: string,
): Promise<{ readonly status: string; readonly currency: string } | null> {
  const [row] = await executor.execute(sql`
    SELECT status, currency_code FROM subscription WHERE id = ${subscriptionId} FOR UPDATE`);
  if (row === undefined) return null;
  return {
    status: z.string().parse(row["status"]),
    currency: z.string().parse(row["currency_code"]),
  };
}

/** `refundableNow(id)`: the deliveries a cancel would refund now, and their sum. */
export async function refundableNow(
  executor: OrderExecutor,
  subscriptionId: string,
): Promise<CancelReview | null> {
  const plan = await lockPlan(executor, subscriptionId);
  if (plan === null) return null;
  return reviewOf(
    await readDeliveries(executor, subscriptionId),
    plan.currency,
  );
}

function reviewOf(
  deliveries: readonly DeliveryState[],
  currency: string,
): CancelReview {
  const chosen = deliveries.filter(refundable);
  return {
    step: "review",
    deliveries: chosen.map((delivery) => ({
      deliveryId: delivery.id,
      seq: delivery.seq,
      date: delivery.scheduled_date,
      amountMinor: delivery.amount_minor,
      orderId: delivery.order_id,
    })),
    stillArriving: deliveries
      .filter(
        (delivery) =>
          delivery.status === "materialised" &&
          !refundable(delivery) &&
          !DONE.has(delivery.order_status ?? ""),
      )
      .map((delivery) => delivery.seq),
    amountMinor: chosen.reduce(
      (sum, delivery) => sum + delivery.amount_minor,
      0,
    ),
    currency,
  };
}

/** Cancels `deliveries` (all refundable now) in the caller's transaction. */
async function cancelDeliveries(
  executor: OrderExecutor,
  subscriptionId: string,
  deliveries: readonly RefundableDelivery[],
  actor: string,
): Promise<{
  readonly refundId: string | null;
  readonly refundedMinor: number;
}> {
  const scheduled = deliveries.filter((delivery) => delivery.orderId === null);
  for (const delivery of scheduled) {
    await executor.execute(sql`
      UPDATE subscription_delivery SET status = 'cancelled', cancelled_at = now()
      WHERE id = ${delivery.deliveryId}`);
    await appendEventWith(
      executor,
      subscriptionId,
      "delivery.cancelled",
      actor,
      {
        delivery_id: delivery.deliveryId,
      },
    );
  }
  let refundId: string | null = null;
  let refundedMinor = 0;
  if (scheduled.length > 0) {
    const asked = await requestPlanRefund(executor, {
      subscriptionId,
      deliveryIds: scheduled.map((delivery) => delivery.deliveryId),
      reason: "buyer_cancel",
      actor,
    });
    if (asked.kind === "requested") {
      refundId = asked.refundId;
      refundedMinor += asked.amountMinor;
      await appendEventWith(
        executor,
        subscriptionId,
        "delivery.refunded",
        actor,
        {
          delivery_ids: scheduled.map((delivery) => delivery.deliveryId),
          refund_id: asked.refundId,
          amount_minor: asked.amountMinor,
        },
      );
    }
  }
  for (const delivery of deliveries) {
    if (delivery.orderId === null) continue;
    const result = await cancelOrder(delivery.orderId, actor, "buyer_cancel", {
      executor,
    });
    if (result.kind === "cancelled") {
      refundedMinor += delivery.amountMinor;
      await appendEventWith(
        executor,
        subscriptionId,
        "delivery.cancelled",
        actor,
        {
          delivery_id: delivery.deliveryId,
        },
      );
    }
  }
  return { refundId, refundedMinor };
}

export interface CancelDeps {
  /** The cancel's own transaction; a fresh `system` one by default. */
  readonly transaction?: <T>(
    fn: (executor: OrderExecutor) => Promise<T>,
  ) => Promise<T>;
  /** Spec 013's refund collaborators, for sending the scheduled deliveries' refund. */
  readonly refunds: RefundDeps;
  /**
   * S3 (TASK-483): called once after a `confirm` committed. A failure is logged and alerted and
   * never undoes the cancel.
   */
  readonly notifyCancelled?: (
    subscriptionId: string,
    cancelled: {
      readonly dates: readonly string[];
      readonly refundedMinor: number;
      readonly currency: string;
    },
  ) => Promise<void>;
}

/** The deps' transaction, or a fresh `system` one named `job`. */
function transactionOf(deps: CancelDeps, job: string) {
  return (
    deps.transaction ??
    (<T>(fn: (executor: OrderExecutor) => Promise<T>) =>
      withExecutor(undefined, job, fn))
  );
}

/**
 * `cancelPlan(id, actor, step)`: `review` answers what would be cancelled and refunded now;
 * `confirm` does it and moves the plan to `cancelled`. `null` when the plan does not exist.
 */
export async function cancelPlan(
  subscriptionId: string,
  actor: string,
  step: "review" | "confirm",
  deps: CancelDeps,
): Promise<CancelReview | CancelResult | null> {
  const outcome = await transactionOf(
    deps,
    "subscriptions.cancel",
  )(async (executor): Promise<CancelReview | CancelResult | null> => {
    const plan = await lockPlan(executor, subscriptionId);
    if (plan === null) return null;
    const review = reviewOf(
      await readDeliveries(executor, subscriptionId),
      plan.currency,
    );
    if (step === "review") return review;
    const done = await cancelDeliveries(
      executor,
      subscriptionId,
      review.deliveries,
      actor,
    );
    await transitionWith(
      executor,
      subscriptionId,
      "subscription.cancelled",
      actor,
      {
        deliveries_cancelled: review.deliveries.length,
        refunded_minor: done.refundedMinor,
        currency_code: plan.currency,
      },
    );
    return {
      step: "confirm",
      cancelled: review.deliveries.length,
      refundedMinor: done.refundedMinor,
      currency: plan.currency,
      refundId: done.refundId,
      dates: review.deliveries.map((delivery) => delivery.date),
    };
  });
  if (
    outcome !== null &&
    outcome.step === "confirm" &&
    outcome.refundId !== null
  ) {
    await submitRefund(outcome.refundId, deps.refunds);
  }
  if (outcome !== null && outcome.step === "confirm") {
    logger.info(
      { subscription_id: subscriptionId, cancelled: outcome.cancelled },
      "subscription_cancelled",
    );
    await notifyOnce(subscriptionId, outcome, deps);
  }
  return outcome;
}

/** S3 after the commit; a failed send is logged and alerted, and the cancel stands. */
async function notifyOnce(
  subscriptionId: string,
  outcome: CancelResult,
  deps: CancelDeps,
): Promise<void> {
  if (deps.notifyCancelled === undefined) return;
  try {
    await deps.notifyCancelled(subscriptionId, {
      dates: outcome.dates,
      refundedMinor: outcome.refundedMinor,
      currency: outcome.currency,
    });
  } catch (error) {
    logger.error(
      {
        subscription_id: subscriptionId,
        error: error instanceof Error ? error.name : "unknown",
      },
      "subscription_cancelled_email_failed",
    );
    raiseLegacyAlert("subscription.cancelled_email_failed", {
      subscription_id: subscriptionId,
    });
  }
}

/**
 * `cancelDelivery(deliveryId, actor)`: one delivery, by the same rules; the plan stays `active`.
 * Answers whether it was cancelled (a delivery being prepared or later is not).
 */
export async function cancelDelivery(
  deliveryId: string,
  actor: string,
  deps: CancelDeps,
): Promise<boolean> {
  const outcome = await transactionOf(
    deps,
    "subscriptions.cancel_delivery",
  )(async (executor) => {
    const [owner] = await executor.execute(sql`
      SELECT subscription_id FROM subscription_delivery WHERE id = ${deliveryId}`);
    if (owner === undefined) return null;
    const subscriptionId = z.uuid().parse(owner["subscription_id"]);
    const plan = await lockPlan(executor, subscriptionId);
    if (plan?.status !== "active") return null;
    const review = reviewOf(
      await readDeliveries(executor, subscriptionId, deliveryId),
      plan.currency,
    );
    if (review.deliveries.length === 0) return null;
    return cancelDeliveries(executor, subscriptionId, review.deliveries, actor);
  });
  if (outcome?.refundId != null)
    await submitRefund(outcome.refundId, deps.refunds);
  return outcome !== null;
}
