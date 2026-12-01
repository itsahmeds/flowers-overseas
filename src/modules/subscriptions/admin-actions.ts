/**
 * The admin's plan commands and reads, each in one admin-context transaction (spec 049 §2
 * "Admin"; AC-24; TASK-483).
 *
 * The server actions of `/admin/subscriptions` call `requirePermission("subscriptions.manage")`
 * first, then one of these. Each opens `withAdminContext` with its audit action, so the
 * `audit_row_change()` triggers of `0057_subscription_audit` write one masked `audit_log` row per
 * changed `subscription` and `subscription_delivery` row, in the same transaction, with the admin
 * as actor. The actor of every event is `admin:{userId}`.
 *
 *  - `adminMoveDelivery`: `rescheduleWith` (its bounds; S2 follows the committed event).
 *  - `adminCancelDelivery`: `cancelDelivery`, the plan stays `active`.
 *  - `adminCancelPlan`: `cancelPlan(id, admin, 'confirm')`; S3 after the commit. A plan no longer
 *    `active` (a second click, a plan already cancelled) is refused and nothing is written.
 *
 * Nothing here logs a name, an address or a reason.
 */
import type { OrderExecutor } from "@/modules/orders";
import { withExecutor } from "@/modules/orders";
import type { RefundDeps } from "@/modules/payments";

import {
  cancelDelivery,
  cancelPlan,
  refundableNow,
  type CancelDeps,
} from "./cancel";
import {
  adminSubscriptionDetail,
  listSubscriptionsForAdmin,
  type AdminSubscriptionFilter,
} from "./admin";
import { rescheduleWith, type RescheduleResult } from "./schedule";
import { isSubscriptionError } from "./service";

/** The signed-in admin and the request, as `withAdminContext` takes them. */
export interface AdminPlanActor {
  readonly userId: string;
  readonly requestId?: string;
}

/** Opens one admin-context transaction with `action` as its audit action. */
export type AdminPlanTransaction = <T>(
  actor: AdminPlanActor,
  action: string,
  fn: (executor: OrderExecutor) => Promise<T>,
) => Promise<T>;

/** Production: `withAdminContext`, its Drizzle handle wrapped for the engine. */
export const adminPlanTransaction: AdminPlanTransaction = async (
  actor,
  action,
  fn,
) => {
  const { withAdminContext } = await import("@/lib/db");
  return withAdminContext(
    {
      userId: actor.userId,
      ...(actor.requestId === undefined ? {} : { requestId: actor.requestId }),
      action,
    },
    (db) => withExecutor({ db }, "admin.subscription", fn),
  );
};

export const adminActorOf = (actor: AdminPlanActor): string =>
  `admin:${actor.userId}`;

/** The list page's rows. */
export function adminPlanList(
  actor: AdminPlanActor,
  filter: AdminSubscriptionFilter,
  transaction: AdminPlanTransaction = adminPlanTransaction,
) {
  return transaction(actor, "subscription.list", (executor) =>
    listSubscriptionsForAdmin(executor, filter),
  );
}

/** The detail page's plan and, when asked, what cancelling it now would stop and refund. */
export function adminPlanDetail(
  actor: AdminPlanActor,
  id: string,
  withReview: boolean,
  transaction: AdminPlanTransaction = adminPlanTransaction,
) {
  return transaction(actor, "subscription.read", async (executor) => {
    const detail = await adminSubscriptionDetail(executor, id);
    if (detail === null) return null;
    return {
      detail,
      review: withReview ? await refundableNow(executor, id) : null,
    };
  });
}

export interface AdminPlanCommandDeps {
  readonly transaction?: AdminPlanTransaction;
  readonly now?: () => Date;
}

/** Moves one scheduled delivery (`subscription.delivery_moved`). */
export function adminMoveDelivery(
  actor: AdminPlanActor,
  input: { readonly deliveryId: string; readonly date: string },
  deps: AdminPlanCommandDeps = {},
): Promise<RescheduleResult> {
  const now = (deps.now ?? (() => new Date()))();
  return (deps.transaction ?? adminPlanTransaction)(
    actor,
    "subscription.delivery_moved",
    (executor) =>
      rescheduleWith(
        executor,
        input.deliveryId,
        input.date,
        adminActorOf(actor),
        now,
      ),
  );
}

function cancelDepsOf(
  actor: AdminPlanActor,
  action: string,
  refunds: RefundDeps,
  deps: AdminPlanCommandDeps,
  notifyCancelled?: CancelDeps["notifyCancelled"],
): CancelDeps {
  const transaction = deps.transaction ?? adminPlanTransaction;
  return {
    refunds,
    transaction: (fn) => transaction(actor, action, fn),
    ...(notifyCancelled === undefined ? {} : { notifyCancelled }),
  };
}

/** Cancels one delivery and refunds it; `not_cancellable` when it is being prepared or later. */
export async function adminCancelDelivery(
  actor: AdminPlanActor,
  deliveryId: string,
  refunds: RefundDeps,
  deps: AdminPlanCommandDeps = {},
): Promise<"cancelled" | "not_cancellable"> {
  const cancelled = await cancelDelivery(
    deliveryId,
    adminActorOf(actor),
    cancelDepsOf(actor, "subscription.delivery_cancelled", refunds, deps),
  );
  return cancelled ? "cancelled" : "not_cancellable";
}

/** Cancels the plan as the buyer's cancel does, actor `admin:{uuid}`. */
export async function adminCancelPlan(
  actor: AdminPlanActor,
  subscriptionId: string,
  refunds: RefundDeps,
  notifyCancelled: CancelDeps["notifyCancelled"],
  deps: AdminPlanCommandDeps = {},
): Promise<"cancelled" | "not_found" | "plan_not_active"> {
  try {
    const result = await cancelPlan(
      subscriptionId,
      adminActorOf(actor),
      "confirm",
      cancelDepsOf(
        actor,
        "subscription.cancelled",
        refunds,
        deps,
        notifyCancelled,
      ),
    );
    return result === null ? "not_found" : "cancelled";
  } catch (error) {
    if (isSubscriptionError(error, "SUBSCRIPTION_TRANSITION_ILLEGAL")) {
      return "plan_not_active";
    }
    throw error;
  }
}
