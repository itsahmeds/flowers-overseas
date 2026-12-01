/**
 * The Airwallex API version every request pins, and the two hosts (spec 014 §5.2
 * `airwallex/version.ts`; TASK-500).
 *
 * Sent as `x-api-version` on every call, so a default changed in the Airwallex dashboard cannot
 * change what the adapter reads. The recorded shapes under
 * `tests/contract/fixtures/airwallex/<version>/` are this version's (the directory name equals
 * the constant, AC-5). Changing the pin is a reviewed PR that moves the fixtures with it.
 */
export const AIRWALLEX_API_VERSION = "2026-08-21";

/** The two Airwallex environments (`AIRWALLEX_ENV`): the sandbox and production. */
export const airwallexEnvironments = ["demo", "prod"] as const;
export type AirwallexEnvironment = (typeof airwallexEnvironments)[number];

/** Each environment's REST origin, the only hosts the adapter talks to. */
export const AIRWALLEX_API_BASES: Readonly<
  Record<AirwallexEnvironment, string>
> = {
  demo: "https://api.sandbox.airwallex.com",
  prod: "https://api.airwallex.com",
};

/**
 * What step 3 adds to its CSP when the processor is Airwallex (spec 014 §5.2 step 3, AC-21; the
 * redirect decision of §12 task 1): Airwallex.js from its static origin, whose
 * `redirectToCheckout` sends the buyer to the hosted payment page. The hosted page is a top-level
 * navigation, so no frame or connect origin is needed. Wired into `src/lib/csp.ts` by the step-3
 * task (AC-21), not here.
 */
export const AIRWALLEX_CSP_ORIGINS = {
  script: ["https://static.airwallex.com"],
} as const;
