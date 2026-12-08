/**
 * The locales and states `/dev/components/payments/{locale}/{state}` serves (spec 013 AC-34;
 * TASK-265). Plain data with no import, so the axe and visual suites read the same list the route
 * validates against.
 */

/** The four locales AC-34 audits, and the right-to-left pseudo-locale it shoots. */
export const PAYMENT_HARNESS_LOCALES = [
  "en-gb",
  "en",
  "de",
  "pl",
  "ar-XB",
] as const;

/** Step 3 (`test`): the Element mounted, and the same after a bank's decline. */
export const STEP_THREE_STATES = ["step3-ready", "step3-declined"] as const;

/** One per confirmation state of spec 013 §5.3's table. */
export const CONFIRMATION_FIXTURES = [
  "paid",
  "not-completed",
  "cancelled-unpaid",
  "being-made",
  "on-its-way",
  "delivered",
  "closed",
  "cancelled-by-you-refunding",
  "cancelled-by-you-refunded",
  "not-delivered-refunding",
  "not-delivered-refunded",
] as const;

export type ConfirmationFixture = (typeof CONFIRMATION_FIXTURES)[number];

export const PAYMENT_HARNESS_STATES = [
  ...STEP_THREE_STATES,
  ...CONFIRMATION_FIXTURES,
] as const;
