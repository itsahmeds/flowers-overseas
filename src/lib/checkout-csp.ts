/**
 * Which checkout responses carry step 3's policy, and with which headers (spec 013 §5.4, AC-2 as
 * ruled on 2026-11-04; ADR-0016, ADR-0020; TASK-262).
 *
 * **The ruling** (orchestrator, under the founder's delegation, option (a) of the TASK-262
 * escalation): step 3 shares `/{locale}/checkout` with steps 1 and 2 and the `demo`/`closed`
 * screens, and the page picks the screen from the database, which the proxy never reads. So the
 * proxy keys on what it can see: when **both** Stripe keys are configured (the same test as
 * `src/modules/payments/wiring.ts`, which registers the Stripe steps only then), every
 * `/{locale}/checkout` page response carries `payStepCspValue()` with a fresh nonce; without both
 * keys nothing here runs and checkout keeps the static policy of `next.config.ts` byte for byte.
 * No other path is touched: not `/checkout/done`, not `/checkout/return`, not the basket.
 *
 * **Which headers.** `Content-Security-Policy-Report-Only` always carries the pay-step policy (it
 * replaces the static Report-Only value on this path, so the report stream is about this policy
 * and not a second one that cannot know the nonce); `Content-Security-Policy` carries the same
 * value only when the deployment enforces (`cspEnforced`, the exact string
 * `CSP_REPORT_ONLY=false`). The same headers go onto the **request**, because Next reads the
 * nonce from the request's CSP header to put it on its own scripts.
 *
 * The static options are the ones `next.config.ts` passes (the consent bootstrap's hash, the GA4
 * gate, the host platform), so the pay-step policy is that policy plus the nonce,
 * `'strict-dynamic'` and §5.4's Stripe origins.
 */
import { ADMIN_BASE_PATH } from "./admin-headers";
import { consentBootstrapHash } from "./consent-bootstrap";
import {
  CSP_HEADER,
  CSP_REPORT_ONLY_HEADER,
  newCspNonce,
  payStepCspValue,
  providerSignInCspValue,
  strictPageCspValue,
} from "./csp";
import { cspEnforced } from "./csp-response.ts";
import { airwallexConfig } from "./env.airwallex";
import { appleProviderConfig, googleProviderConfig } from "./env.auth";
import { type EnvSource, appEnvironment, hostPlatform } from "./env.schema";
import { consentSources } from "../modules/analytics/consent-sources.ts";
import { isFloristPath } from "@/config/florists";
import { parseLocaleFromPath } from "@/modules/i18n/routing";

/** The checkout steps' address after the locale (spec 010 §2, "three steps on one URL"). */
const CHECKOUT_REST = "/checkout";

/** The two keys `ensureStripePaymentSteps()` needs before it registers anything. */
export const STRIPE_KEY_NAMES = [
  "STRIPE_SECRET_KEY",
  "STRIPE_PUBLISHABLE_KEY",
] as const;

/** Both Stripe keys are present and non-empty (wiring.ts's own test, nothing looser). */
export function stripeKeysConfigured(source: EnvSource): boolean {
  return STRIPE_KEY_NAMES.every((name) => (source[name] ?? "") !== "");
}

/** `/{launch locale}/checkout` exactly: the steps page, and no sub-path of it. */
export function isCheckoutStepsPath(pathname: string): boolean {
  const { locale, rest } = parseLocaleFromPath(pathname);
  return locale !== undefined && rest === CHECKOUT_REST;
}

/**
 * Step 4's hosted payment page variant (spec 014 §5.4, AC-21; TASK-502). The proxy reads no
 * database, so it cannot know which processor a basket's destinations choose; the page does. The
 * page therefore names its variant in its own address, `?step=review&pay=hosted`, and redirects
 * to the address that matches the processor it prepared whenever the two differ
 * (`_views/PayStep.tsx`). The proxy reads only that parameter: with all four `AIRWALLEX_*` keys
 * set it sends the Airwallex policy for it, and it tells the page what the address asked for in
 * `PAY_VARIANT_HEADER` (any client-sent copy dropped first). The parameter chooses a policy and
 * nothing else: the processor itself is `processorFor`'s, on the server, at render and at Pay.
 */
export const PAY_VARIANT_PARAM = "pay";
export const HOSTED_PAY_VARIANT = "hosted";
export const PAY_VARIANT_HEADER = "x-fo-pay-variant";

/** Whether the steps page's address asks for the hosted payment page variant. */
export function asksForHostedVariant(search: URLSearchParams): boolean {
  return search.get(PAY_VARIANT_PARAM) === HOSTED_PAY_VARIANT;
}

/** All four Airwallex keys are present (the test `airwallexProviderFromEnv()` registers on). */
export function airwallexKeysConfigured(source: EnvSource): boolean {
  return airwallexConfig(source, appEnvironment(source)) !== null;
}

export interface CheckoutCspHeader {
  readonly key: string;
  readonly value: string;
}

/**
 * Whether Google's or Apple's configuration is complete (spec 018 S.6): step 3 can then render a
 * provider button, so its `form-action` names the provider origins (S.2, S.5; TASK-420). The
 * proxy reads no flag (the database is the page's), so this keys on the configuration as the
 * Stripe policy keys on the Stripe keys; with neither configured, no provider origin is added.
 */
export function providerFormsConfigured(source: EnvSource): boolean {
  return (
    googleProviderConfig(source) !== null ||
    appleProviderConfig(source) !== null
  );
}

/**
 * The headers to set on a request for `pathname`, or `null` when this path keeps the static
 * policy (not the steps page, or neither both Stripe keys nor a provider's configuration). With
 * the Stripe keys, step 3's pay policy, its `form-action` with the provider origins when a
 * provider is configured; with a provider alone, the provider sign-in policy of the account page.
 * One nonce per call, from `makeNonce`.
 */
export function checkoutCspHeaders(
  pathname: string,
  source: EnvSource,
  makeNonce: () => string = newCspNonce,
  hosted = false,
): readonly CheckoutCspHeader[] | null {
  if (!isCheckoutStepsPath(pathname)) return null;
  const stripe = stripeKeysConfigured(source);
  const providerForms = providerFormsConfigured(source);
  if (!stripe && !providerForms) return null;
  const options = {
    nonce: makeNonce(),
    inlineHashes: [consentBootstrapHash()],
    // The one reader (spec 004 AC-21), so the CSP and the tag agree on whether GA4 loads.
    ga4: consentSources(source).ga4MeasurementId !== undefined,
    platform: hostPlatform(source),
  };
  const value = stripe
    ? payStepCspValue(appEnvironment(source), {
        ...options,
        providerForms,
        // Spec 014 AC-21: the hosted page variant's policy, only where Airwallex can be used.
        processor:
          hosted && airwallexKeysConfigured(source) ? "airwallex" : "stripe",
      })
    : providerSignInCspValue(appEnvironment(source), options);
  return cspEnforced(source)
    ? [
        { key: CSP_REPORT_ONLY_HEADER, value },
        { key: CSP_HEADER, value },
      ]
    : [{ key: CSP_REPORT_ONLY_HEADER, value }];
}

/** `/{launch locale}/account` exactly: the page that renders the provider buttons (S.1). */
export function isAccountSignInPath(pathname: string): boolean {
  const { locale, rest } = parseLocaleFromPath(pathname);
  return locale !== undefined && rest === "/account";
}

/**
 * The per-request surfaces (spec 004 AC-23, enforcement half; TASK-591, finding SEC-6): the admin,
 * the florist pages, and under a launch locale the account, tracking and review pages. Each is
 * rendered per request (`force-dynamic`), so a nonce never lands in a cached document (ADR-0016)
 * and Next stamps it on its own scripts. The checkout steps page is not here: its policy is
 * `checkoutCspHeaders()`'s.
 */
export const STRICT_CSP_SURFACES = [
  "admin",
  "florist",
  "account",
  "track",
  "review",
] as const;
export type StrictCspSurface = (typeof STRICT_CSP_SURFACES)[number];

/** Under a launch locale: the path after the locale that starts each surface. */
const LOCALE_SURFACE_PATHS: readonly (readonly [string, StrictCspSurface])[] = [
  ["/account", "account"],
  ["/track", "track"],
  ["/review", "review"],
];

const isUnder = (path: string, base: string): boolean =>
  path === base || path.startsWith(`${base}/`);

/** Which per-request surface `pathname` belongs to, or `null` for every other path. */
export function strictCspSurface(pathname: string): StrictCspSurface | null {
  if (isUnder(pathname, ADMIN_BASE_PATH)) return "admin";
  if (isFloristPath(pathname)) return "florist";
  const { locale, rest } = parseLocaleFromPath(pathname);
  if (locale === undefined) return null;
  const match = LOCALE_SURFACE_PATHS.find(([base]) => isUnder(rest, base));
  return match === undefined ? null : match[1];
}

/**
 * The headers of a per-request surface: `strictPageCspValue()` with a fresh nonce, **enforced**
 * whatever `CSP_REPORT_ONLY` says (that switch exists because the static policy cannot name the
 * flight blocks of a cached page; a nonce has no such gap), and the same value under the
 * Report-Only name, so it replaces the static Report-Only policy that cannot know the nonce.
 * `/{locale}/account` keeps the provider origins in `form-action` (spec 018 AC-63). `null` for
 * every other path, whose policy is unchanged.
 */
export function strictPageCspHeaders(
  pathname: string,
  source: EnvSource,
  makeNonce: () => string = newCspNonce,
): readonly CheckoutCspHeader[] | null {
  if (strictCspSurface(pathname) === null) return null;
  const value = strictPageCspValue(appEnvironment(source), {
    nonce: makeNonce(),
    inlineHashes: [consentBootstrapHash()],
    ga4: consentSources(source).ga4MeasurementId !== undefined,
    platform: hostPlatform(source),
    providerForms: isAccountSignInPath(pathname),
  });
  return [
    { key: CSP_REPORT_ONLY_HEADER, value },
    { key: CSP_HEADER, value },
  ];
}
