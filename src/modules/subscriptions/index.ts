/**
 * Public barrel for `subscriptions`: monthly flowers, prepaid plans of 3, 6 or 12 deliveries
 * (spec 049 §5.2; TASK-481). The service, materialisation, cancellation and the plan's jobs.
 *
 * Importing it registers the plan-captured handler with spec 013's reconcile, so every process
 * that reconciles payments (the worker) has it.
 */
import { onPlanPaymentCaptured } from "@/modules/payments";

import { planPaid } from "./lifecycle";
import { appendEvent, create, transition } from "./service";

onPlanPaymentCaptured(planPaid);

export const subscriptionService = { create, transition, appendEvent };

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
} from "./readiness";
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
