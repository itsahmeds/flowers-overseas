/**
 * Public barrel for `subscriptions`: monthly flowers, prepaid plans of 3, 6 or 12 deliveries
 * (spec 049 §5.2; TASK-481). The service, materialisation, cancellation and the plan's jobs.
 *
 * Importing it registers the plan-captured handler with spec 013's reconcile, so every process
 * that reconciles payments (the worker) has it; the web's checkout entries load it through
 * `ensurePlanCheckout()` (TASK-482).
 *
 * Owned by: spec 049.
 */
import { registerPlanCheckout } from "@/modules/checkout";
import { onPlanPaymentCaptured } from "@/modules/payments";

import { planCheckout } from "./checkout";
import { planPaid } from "./lifecycle";
import { appendEvent, create, transition } from "./service";

onPlanPaymentCaptured(planPaid);

/**
 * Registers the plan's placement with spec 010's checkout (TASK-482). Every web entry that
 * renders or pays a checkout calls it first, as it calls `ensureStripePaymentSteps()`; calling it
 * also loads this barrel, so the plan-captured handler is registered before the pay step or the
 * return route reconciles a plan's payment.
 */
export function ensurePlanCheckout(): void {
  registerPlanCheckout(planCheckout);
}

export const subscriptionService = { create, transition, appendEvent };

export { placePlanDraft, planAwaitingPayment } from "./checkout";
export {
  cancelDelivery,
  cancelPlan,
  refundableNow,
  type CancelDeps,
  type CancelResult,
  type CancelReview,
  type RefundableDelivery,
} from "./cancel";
export {
  COMPLETE_ACTOR,
  EXPIRE_ACTOR,
  RECONCILE_ACTOR,
  completePlans,
  expireUnpaidPlans,
  planPaid,
} from "./lifecycle";
export {
  MATERIALISE_ACTOR,
  dueDeliveries,
  isDue,
  materialiseDue,
  materialiseOne,
  materialiseOneWith,
  type MaterialiseCounts,
  type MaterialiseResult,
} from "./materialise";
export {
  DELIVERY_EVENTS,
  PlanCreateInputSchema,
  SUBSCRIPTION_TRANSITION_EVENTS,
  SubscriptionEventSchemas,
  type DeliveryEvent,
  type PlanCreateInput,
  type SubscriptionEventType,
  type SubscriptionTransitionEvent,
} from "./schemas";
export {
  PHASE_0_PLAN_SOURCES,
  planCheckoutMode,
  planReadiness,
  planReadinessReport,
  type PlanReadinessSources,
} from "@/modules/checkout";
export {
  PlanReferenceInputSchema,
  findPlanByReference,
  isPlanReference,
  lookupPlan,
  type PlanLinkMail,
  type PlanLookupDeps,
} from "./lookup";
export {
  cancelByReference,
  type PublicCancelDeps,
  type PublicCancelOutcome,
} from "./public-cancel";
export {
  ADMIN_PLAN_PAGE_SIZE,
  ADMIN_PLAN_STATUSES,
  AdminSubscriptionFilterSchema,
  adminSubscriptionDetail,
  listSubscriptionsForAdmin,
  type AdminPlanDelivery,
  type AdminPlanEvent,
  type AdminPlanStatus,
  type AdminSubscriptionDetail,
  type AdminSubscriptionFilter,
  type AdminSubscriptionListItem,
} from "./admin";
export {
  adminActorOf,
  adminCancelDelivery,
  adminCancelPlan,
  adminMoveDelivery,
  adminPlanDetail,
  adminPlanList,
  adminPlanTransaction,
  type AdminPlanActor,
  type AdminPlanCommandDeps,
  type AdminPlanTransaction,
} from "./admin-actions";
export {
  RESCHEDULE_REFUSALS,
  boundsRefusal,
  rescheduleWith,
  type RescheduleBounds,
  type RescheduleRefusal,
  type RescheduleResult,
} from "./schedule";
export {
  planStatusView,
  type PlanStatusDelivery,
  type PlanStatusView,
} from "./queries";
export {
  PLAN_REFERENCE_PATTERN,
  PLAN_TOKEN_FAILURE,
  planLinkFor,
  planReference,
  referencePrefix,
  resolvePlanToken,
  type PlanTokenResolution,
} from "./token";
export {
  SUBSCRIPTION_ERROR_CODES,
  SubscriptionError,
  appendEventWith,
  createWith,
  isSubscriptionError,
  transitionWith,
  type SubscriptionErrorCode,
  type SubscriptionTransitionResult,
} from "./service";
