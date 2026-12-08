/**
 * The plan status page's reads and its cancel post (spec 049 §2 "Cancelling", "What the buyer
 * sees"; AC-17, AC-18, AC-21; TASK-483), kept out of the page so the route stays thin.
 *
 * The cancel is two steps: "Cancel monthly flowers" opens `?cancel=review` (a `GET`, nothing is
 * written), which lists what stops and the refund; "Cancel now" posts `confirm`, which runs
 * `cancelPlan(id, 'buyer', 'confirm')` and answers `?cancel=done`. The token is re-resolved on the
 * post, so a stale or foreign token cancels nothing.
 */
import { z } from "zod";

import { sendPlanCancelled } from "@/lib/plan-emails";
import { withExecutor } from "@/modules/orders";
import { adminRefundDeps } from "@/modules/payments";
import {
  cancelPlan,
  refundableNow,
  resolvePlanToken,
  type CancelReview,
} from "@/modules/subscriptions";

/** The page's cancel state, from its one query key. */
export const CancelStateSchema = z.enum(["review", "done"]).optional();
export type CancelState = z.infer<typeof CancelStateSchema>;

/** The plan a token opens, or `null` (every failure is the same 404). */
export async function planForToken(token: string): Promise<string | null> {
  const resolved = await resolvePlanToken(token);
  return resolved.ok ? resolved.subscriptionId : null;
}

/** What cancelling now would stop and refund (nothing written). */
export function cancelReviewFor(
  subscriptionId: string,
): Promise<CancelReview | null> {
  return withExecutor(undefined, "subscriptions.cancel_review", (executor) =>
    refundableNow(executor, subscriptionId),
  );
}

/**
 * The confirm post: `true` when the plan was cancelled. A token that opens nothing, or a server
 * with no payment provider to send the refund, cancels nothing.
 */
export async function confirmCancel(token: string): Promise<boolean> {
  const subscriptionId = await planForToken(token);
  const refunds = adminRefundDeps();
  if (subscriptionId === null || refunds === null) return false;
  const result = await cancelPlan(subscriptionId, "buyer", "confirm", {
    refunds,
    notifyCancelled: sendPlanCancelled,
  });
  return result?.step === "confirm";
}
