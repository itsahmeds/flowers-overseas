/**
 * The checkout's payment actions for the `PaymentPanel` and express islands (spec 013 §5.2 flow 2 to 4, AC-5;
 * TASK-262). Thin: the decisions are `runPay` and `runPaymentDeclined` in `modules/checkout`;
 * this file makes sure the Stripe steps are registered in the process that runs them.
 */
"use server";

import {
  type DeclineOutcome,
  type ExpressPayOutcome,
  type PayOutcome,
  payAction,
  payExpressAction,
  paymentDeclinedAction,
} from "@/modules/checkout";
// Spec 013 (TASK-262): the Stripe steps, registered when the keys exist.
import { ensureStripePaymentSteps } from "@/modules/payments/wiring";
// Spec 049 (TASK-482): the plan's placement, and its payment's reconcile handler.
import { ensurePlanCheckout } from "@/modules/subscriptions";
// Spec 010 §14 A-founder-2026-10-22b (TASK-419): the buyer account's reader.
import { ensureCheckoutAccess } from "./account-source";

/** "Pay": place (or resume) the purchase, then its one intent's client secret. */
export async function payStepAction(
  locale: string,
  form: FormData,
): Promise<PayOutcome> {
  ensureStripePaymentSteps();
  ensureCheckoutAccess();
  ensurePlanCheckout();
  return payAction(locale, form);
}

/**
 * Step 3's express checkout (spec 013 §14 A-founder-2026-10-25a X.4; TASK-421): the wallet's
 * payer and the sheet's total in; the client secret of the purchase's one intent, or a refusal.
 */
export async function payExpressStepAction(
  locale: string,
  input: unknown,
): Promise<ExpressPayOutcome> {
  ensureStripePaymentSteps();
  ensureCheckoutAccess();
  return payExpressAction(locale, input);
}

/** After a decline: reconcile the purchase, then our message key. */
export async function payDeclinedAction(
  locale: string,
): Promise<DeclineOutcome> {
  ensureStripePaymentSteps();
  ensureCheckoutAccess();
  ensurePlanCheckout();
  return paymentDeclinedAction(locale);
}
