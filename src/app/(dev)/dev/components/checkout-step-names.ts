/**
 * The locales and states `/dev/components/checkout-steps/{locale}/{state}` serves (spec 010
 * AC-108, spec 013 AC-62; TASK-424). Plain data with no import, so the axe and visual suites read
 * the same list the route validates against.
 */

/** The four locales the axe matrix audits, and the right-to-left pseudo-locale it shoots. */
export const CHECKOUT_STEP_LOCALES = [
  "en-gb",
  "en",
  "de",
  "pl",
  "ar-XB",
] as const;

/**
 * Step 2 ("Your card"), and step 3 ("Your details") for a guest without the provider row, a
 * guest with it, and a signed-in buyer (spec 010 AC-108); then step 3 with the express panel
 * (spec 013 AC-62), whose ready, refused and absent states the Stripe.js double decides.
 */
export const CHECKOUT_STEP_STATES = [
  "card",
  "details-guest",
  "details-providers",
  "details-signed-in",
  "details-express",
] as const;

export type CheckoutStepState = (typeof CHECKOUT_STEP_STATES)[number];
