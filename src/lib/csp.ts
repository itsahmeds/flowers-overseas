/**
 * Content-Security-Policy and the other security response headers (spec 004 §5.2, AC-23,
 * **ADR-0016**; TASK-046). Discharges the "CSP with nonces" deferred row of
 * `docs/architecture.md` §4 and spec 001 §8.
 *
 * ## Why a static allowlist plus a hash, and not a nonce
 *
 * `plan/01` §9 said "CSP with nonces". A nonce cannot exist in an ISR/SSG response without either
 * making it a public constant — worthless, since an injected script can read it out of the
 * document — or rendering every indexable page per request, which is a direct hit on priorities #1
 * and #2 and on the whole LCP budget. So the policy is a **constant per environment**, emitted
 * from `next.config.ts`'s `headers()`, with a build-time `'sha256-'` hash slot for the single
 * ≤1 KB inline Consent-Mode block that TASK-050 ships. The full argument, the alternatives and the
 * accepted trade-off are ADR-0016; the nonce plus `'strict-dynamic'` variant is reserved for the
 * `no-store` routes (checkout, account, admin, vendor) and belongs to the spec that ships the
 * first one. Spec 013 (TASK-262) builds the first: `payStepCspValue()`, step 3's policy in `test`
 * and `live`, which is this static policy plus a nonce, `'strict-dynamic'` and §5.4's Stripe
 * origins. TASK-591 (SEC-6) adds `strictPageCspValue()`, enforced on the admin, the florist pages
 * and the account, tracking and review pages (`src/lib/checkout-csp.ts`).
 *
 * ## Why the header lives in `next.config.ts` and not in `src/proxy.ts`
 *
 * Both can set a response header. `headers()` is applied by the platform to **cached** responses
 * as well, which is precisely the response class the policy has to cover, and it is a static
 * config value that can be asserted from a unit test without a running server — the same reason
 * `src/lib/robots-headers.ts` exists. `src/proxy.ts` stays what spec 001 §11 made it: a
 * request-id and one log line, "nothing else". The day a `no-store` route needs a per-request
 * nonce, that is the file it comes from, and it will *add* a header to those routes rather than
 * replace this one.
 *
 * ## Report-Only static policy, enforced per-response policy (TASK-058)
 *
 * The static policy below is **always** sent as `Content-Security-Policy-Report-Only`, on every
 * response: it is the evidence policy, and the only policy on responses that are not cached HTML
 * documents (`/api/*`, the per-request listing variants of `_query`, an error render).
 *
 * It cannot be the enforced one, because Next 16 emits inline `self.__next_f.push(…)`
 * flight blocks per document whose bytes differ per route, build and ISR regeneration (spec 004
 * §14 A2). The enforced policy is therefore written **per cached document**, by
 * `src/lib/csp-cache-handler.ts`: this exact static string, read back from the build's
 * `routes-manifest.json`, plus the `'sha256-…'` of every flight block in that document — and of
 * no other inline script, so a stored injection stays blocked (`src/lib/csp-response.ts`,
 * ADR-0020). `CSP_REPORT_ONLY=false` switches that header on at **run time**
 * — it is read by the server, not baked by the build — and absent or any other value leaves it
 * off. The reasoning against ADR-0016's cached-HTML rule (a hash describes bytes and is safe to
 * cache; a nonce is not) is in `src/lib/csp-response.ts` and ADR-0020.
 *
 * `Reporting-Endpoints` plus `report-to` is the current reporting shape; the deprecated
 * `report-uri` is emitted alongside because Safari and older Chromium still only implement that
 * one, and a violation nobody hears about is the failure mode this whole exercise exists to avoid.
 * Both policies report to the same endpoint; `/api/csp-report` logs each report's `disposition`
 * so an enforced block and a Report-Only flight-block report never read alike
 * (`docs/runbooks/csp-enforce.md`).
 */
import type { DeploymentEnvironment, HostPlatform } from "./env.schema";
import { MEDIA_ORIGIN } from "./media-origin";
// Spec 014 §5.4 (TASK-502): the one constant naming Airwallex's origins, TASK-500's.
import { AIRWALLEX_CSP_ORIGINS } from "../modules/payments/airwallex/version.ts";
import type { HeaderRule } from "./robots-headers";

import { CSP_HEADER, CSP_REPORT_ONLY_HEADER } from "./csp-response.ts";
import { ALL_PATHS } from "./robots-headers";

export { CSP_HEADER, CSP_REPORT_ONLY_HEADER };

/** The route `POST`ing violation reports lands on (`src/app/api/csp-report/route.ts`). */
export const CSP_REPORT_PATH = "/api/csp-report";

/** The `Reporting-Endpoints` group name `report-to` refers to. */
export const CSP_REPORT_GROUP = "csp-endpoint";

/**
 * Vercel injects its preview-feedback widget into protected previews from this origin. It is
 * absent from production, so the production policy must not name it — spec 001 left this as a
 * deferred row (`/review 8`) and AC-23 asserts both header strings. `tests/e2e/shell.spec.ts`
 * drops its own non-local allowance once the enforce flip lands.
 */
export const VERCEL_LIVE_ORIGIN = "https://vercel.live";

/**
 * The Google sources of the **consent-active** build only (spec 023 §5.0 "CSP", AC-31; ADR-0016,
 * ADR-0022; TASK-492), exactly Google's GA4 guidance [G8]: `script-src` names the tag manager,
 * `connect-src` the tag manager and both measurement hosts, `img-src` the tag manager and the
 * measurement host. With no measurement id none of them is in any policy, which is what keeps
 * every build without an id free of a Google allowance (production today).
 *
 * The trade-off is ADR-0016's accepted one: `googletagmanager.com` serves arbitrary container
 * code, so an XSS that can inject a `<script src>` to it is not blocked on a cached page. That is
 * why the sources are gated on configuration rather than allowed pre-emptively.
 */
export const GOOGLE_TAG_MANAGER_ORIGIN = "https://*.googletagmanager.com";

/** GA4's measurement host, regionalised (`region1.google-analytics.com` in the EU). */
export const GOOGLE_ANALYTICS_ORIGIN = "https://*.google-analytics.com";

/** GA4's second measurement host family (`*.analytics.google.com`), `connect-src` only. */
export const GOOGLE_ANALYTICS_COLLECT_ORIGIN = "https://*.analytics.google.com";

export const REPORTING_ENDPOINTS_HEADER = "Reporting-Endpoints";

export interface CspOptions {
  /**
   * `'sha256-…'` values for inline `<script>` blocks, base64 as the CSP grammar wants them and
   * **without** the surrounding quotes, which are added here. Empty in this spec: the app has no
   * inline script yet. TASK-050 adds one — the Consent-Mode default block — in the same PR as
   * the script itself, because a bootstrap the policy would report is a false negative in the
   * Report-Only evidence. The application contains **exactly one application inline script**;
   * Next's flight blocks are authorised per document, not here (spec 004 §14 A2, TASK-058:
   * `src/lib/csp-response.ts`).
   */
  readonly inlineHashes?: readonly string[];
  /**
   * Whether a GA4 measurement id is configured (TASK-050). `true` adds the tag origin to
   * `script-src` and the tag plus measurement origins to `connect-src`; `false` — the Phase 0
   * default in CI, locally, on previews and in production — leaves the policy free of any
   * analytics origin, which is what makes AC-21's "zero `googletagmanager.com` requests"
   * enforceable rather than merely observed.
   */
  readonly ga4?: boolean;
  /**
   * Which platform serves this deployment (spec 040 §5.2, AC-6; TASK-097). It decides one thing
   * and one thing only: whether `vercel.live` is in the policy. **Defaults to `"local"`**, the
   * shortest allowlist, because ADR-0016's rule is that a shorter allowlist is strictly better
   * and a default that widens a policy is the wrong way round. `next.config.ts` passes
   * `hostPlatform(process.env)`.
   */
  readonly platform?: HostPlatform;
}

/**
 * Whether this deployment gets the `vercel.live` allowance (spec 040 §5.2, AC-6; TASK-097).
 *
 * Two terms, and both must hold: the widget is injected **by Vercel** into non-production
 * deployments, so it is `hostPlatform === "vercel" && environment !== "production"`. On Railway
 * the origin is absent in *every* environment — there is no `vercel.live` there to inject
 * anything — and a policy that names an origin nothing can serve is exactly the widening ADR-0016
 * says to avoid. A local `next start` is the same case: the platform is `"local"`, so the
 * allowance is gone, and the Playwright suites that already branch on `isLocal` say so.
 *
 * Before spec 040 this was `environment !== "production"` alone, which was correct while Vercel
 * was the only host. The Vercel *strings* are unchanged: `allowsPreviewFeedback(e, "vercel")`
 * reproduces the old answer for every environment.
 */
export function allowsPreviewFeedback(
  environment: DeploymentEnvironment,
  platform: HostPlatform,
): boolean {
  return platform === "vercel" && environment !== "production";
}

/**
 * HSTS is production-only: an `http://localhost` build must not pin itself to https. Unchanged by
 * spec 040 — `staging` deliberately sends **no** HSTS, because it runs on a Railway subdomain we
 * do not want a browser to pin (§5.2).
 *
 * On a Vercel **preview** a `Strict-Transport-Security` header arrives anyway — the platform adds
 * it, because `*.vercel.app` is itself on the HSTS preload list (measured on this PR's first CI
 * run). That is the platform's header, not ours, and it is why `tests/e2e/security-headers.spec.ts`
 * cannot assert the absence of HSTS on a preview. Ours matters on the custom domain, where nobody
 * else sends one.
 */
export function sendsHsts(environment: DeploymentEnvironment): boolean {
  return environment === "production";
}

/** The environments served over https, and therefore the ones with something to upgrade to. */
const UPGRADES_INSECURE_REQUESTS: readonly DeploymentEnvironment[] = [
  "preview",
  "staging",
  "production",
];

const quoted = (hash: string): string => `'${hash}'`;

type Directive = readonly [string, readonly string[]];

/**
 * The static policy's directives, in the order AC-23 pins. One list, read by `cspValue()` and
 * (with three directives widened) by `payStepCspValue()`, so the pay step's policy can only ever
 * be this policy plus a nonce, `'strict-dynamic'` and Stripe's origins: never a second copy that
 * drifts.
 */
function staticDirectives(
  environment: DeploymentEnvironment,
  options: CspOptions,
): readonly Directive[] {
  const previewFeedback = allowsPreviewFeedback(
    environment,
    options.platform ?? "local",
  );
  const live = previewFeedback ? [VERCEL_LIVE_ORIGIN] : [];
  // Present only when an id is configured (spec 023 AC-31); the build reads that from the env.
  const ga4 = options.ga4 ?? false;
  const tagManager = ga4 ? [GOOGLE_TAG_MANAGER_ORIGIN] : [];
  const analytics = ga4
    ? [
        GOOGLE_ANALYTICS_ORIGIN,
        GOOGLE_ANALYTICS_COLLECT_ORIGIN,
        GOOGLE_TAG_MANAGER_ORIGIN,
      ]
    : [];
  const pixels = ga4
    ? [GOOGLE_ANALYTICS_ORIGIN, GOOGLE_TAG_MANAGER_ORIGIN]
    : [];

  return [
    ["default-src", ["'self'"]],
    // `'self'` plus one hash per inline block — in Phase 0 exactly one application inline
    // script, the ≤1 KB Consent-Mode bootstrap of `src/lib/consent-bootstrap.ts` (TASK-050);
    // Next's own flight blocks are unauthorised here, see `inlineHashes` above — plus the GA4
    // tag origin when a measurement id is configured. No `'unsafe-inline'`, no `'unsafe-eval'`,
    // and no Google Fonts origin: the fonts are self-hosted (spec 004 §5.1).
    [
      "script-src",
      [
        "'self'",
        ...(options.inlineHashes ?? []).map(quoted),
        ...tagManager,
        ...live,
      ],
    ],
    // A documented relaxation, with the reason: React writes `style` attributes and Next inlines
    // critical CSS, so a policy without `'unsafe-inline'` would report on every page. Revisited
    // the day either stops being true (spec 004 §5.2).
    ["style-src", ["'self'", "'unsafe-inline'"]],
    // The media origin joins `img-src` with TASK-138's R2 flip: every photograph but the home
    // hero is an object in `flowersoverseas-media`, so a policy of `'self' data: blob:` would
    // block the catalogue. The hero stays on this origin (founder, 2026-10-03, option (a)) and
    // `'self'` already allows it. One constant, shared with the loader that builds the URLs
    // (`src/lib/media-origin.ts`), because a policy and a `src` that disagree is a page of
    // blocked images — and it is named unconditionally, in every environment, since the bucket
    // is the same one everywhere (there is no preview bucket; see TASK-138's defect note).
    ["img-src", ["'self'", "data:", "blob:", MEDIA_ORIGIN, ...pixels]],
    // Self-hosted Latin + Latin-Ext faces; no Google Fonts origin, ever (spec 004 §5.1).
    ["font-src", ["'self'"]],
    // No Sentry ingest: the browser SDK is off public routes in Phase 0 and returns scoped to
    // checkout in spec 013 (`docs/architecture.md` §4).
    ["connect-src", ["'self'", ...analytics, ...live]],
    ["frame-src", live.length > 0 ? live : ["'none'"]],
    ["frame-ancestors", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["object-src", ["'none'"]],
    ["form-action", ["'self'"]],
    ["report-to", [CSP_REPORT_GROUP]],
    ["report-uri", [CSP_REPORT_PATH]],
  ];
}

/** The directives as one header value, plus `upgrade-insecure-requests` where it applies. */
function serialise(
  environment: DeploymentEnvironment,
  directives: readonly Directive[],
): string {
  const parts = directives.map(
    ([name, values]) => `${name} ${values.join(" ")}`,
  );
  // Valueless directive, so it is appended rather than joined. Only where there is https to
  // upgrade to: on `http://localhost` it is noise in every header dump. `staging` joined the list
  // in spec 040 (§5.2, AC-6) — it is https and production-like, and it is the environment the
  // florist demos run on.
  if (UPGRADES_INSECURE_REQUESTS.includes(environment)) {
    parts.push("upgrade-insecure-requests");
  }
  return `${parts.join("; ")};`;
}

/**
 * The policy string for an environment. Directive order and spacing are stable, because AC-23
 * asserts the whole string and a reviewer has to be able to read a diff of it.
 */
export function cspValue(
  environment: DeploymentEnvironment,
  options: CspOptions = {},
): string {
  return serialise(environment, staticDirectives(environment, options));
}

/**
 * Step 3's Stripe sources, exactly spec 013 §5.4's list (spec 010 §12's three origins plus
 * `*.js.stripe.com`, which Stripe's current CSP guidance for the Payment Element adds). Nothing
 * broader: no `https://*.stripe.com`, no `m.stripe.network`, no `img-src` or `style-src`
 * allowance, so a widening is a reviewed diff of this constant (ADR-0016).
 */
export const PAY_STEP_STRIPE_SOURCES = {
  script: ["https://js.stripe.com", "https://*.js.stripe.com"],
  frame: [
    "https://js.stripe.com",
    "https://*.js.stripe.com",
    "https://hooks.stripe.com",
  ],
  connect: ["https://api.stripe.com"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

/**
 * A CSP nonce is base64 (RFC 4648 §4) per the CSP3 `nonce-source` grammar. Checked before it is
 * written into a policy, so a value carrying `'`, `;` or a space can never end the source and
 * open a directive of its own.
 */
const NONCE_GRAMMAR = /^[A-Za-z0-9+/]{22,}={0,2}$/u;

/** Whether `value` is a nonce this module will put into a policy (22+ base64 characters). */
export function isCspNonce(value: string): boolean {
  return NONCE_GRAMMAR.test(value);
}

/**
 * This request's nonce, as the proxy put it into the request's policy header for Next to stamp
 * its own scripts (`src/lib/checkout-csp.ts`), so a server component can stamp an inline script
 * of its own the same way; `null` when the request carries no nonced policy.
 */
export function requestCspNonce(headers: {
  get(name: string): string | null;
}): string | null {
  for (const name of [CSP_HEADER, CSP_REPORT_ONLY_HEADER]) {
    const nonce = /'nonce-([^']+)'/u.exec(headers.get(name) ?? "")?.[1];
    if (nonce !== undefined && isCspNonce(nonce)) return nonce;
  }
  return null;
}

/**
 * A fresh per-request nonce: 128 bits from the platform CSPRNG (Web Crypto, so the proxy and a
 * route can both call it), base64. One per response, never stored, never reused: the response it
 * goes into is `no-store` (spec 013 §5.4, ADR-0016).
 */
export function newCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export interface PayStepCspOptions extends CspOptions {
  /** This response's nonce, from `newCspNonce()`; anything else throws. */
  readonly nonce: string;
  /**
   * Spec 018 §14 A-founder-2026-10-25a S.2, S.5 (TASK-420): step 3's provider forms, so
   * `form-action` is `'self'` and the two provider origins. Absent or false: the static value.
   */
  readonly providerForms?: boolean;
  /**
   * Spec 014 §5.4 "CSP", AC-21 (TASK-502): the processor step 4 is rendered for. `stripe` (the
   * default) adds Stripe's sources; `airwallex` adds exactly `AIRWALLEX_CSP_ORIGINS` and no
   * Stripe origin.
   */
  readonly processor?: "stripe" | "airwallex";
}

/**
 * Step 3's policy in `test` and `live` (spec 013 §5.4, AC-2; ADR-0016, ADR-0020): the static
 * policy of the same environment and options, with
 *
 *  - `script-src` gaining `'nonce-…'` and `'strict-dynamic'` after its own sources, then Stripe's
 *    two script origins. `'strict-dynamic'` is what lets the nonced bundle insert Stripe.js
 *    (`loadStripeJs`); a CSP3 browser then ignores `'self'` and the host sources, and a CSP2
 *    browser falls back to them, which is why they stay;
 *  - `frame-src` naming Stripe's three frame origins (instead of `'none'`; beside `vercel.live`
 *    where a preview has it);
 *  - `connect-src` gaining `https://api.stripe.com`.
 *
 * Every other directive is byte for byte the static one. The spec names no browser Sentry
 * origin, and browser Sentry is not built, so none is added (TASK-262 brief, carry-forwards).
 */
export function payStepCspValue(
  environment: DeploymentEnvironment,
  options: PayStepCspOptions,
): string {
  if (!isCspNonce(options.nonce)) {
    throw new Error("payStepCspValue: the nonce is not a base64 CSP nonce");
  }
  if (options.processor === "airwallex") {
    return hostedPayStepCspValue(environment, options);
  }
  const directives = staticDirectives(environment, options).map(
    ([name, values]): Directive => {
      switch (name) {
        case "script-src":
          return [
            name,
            [
              ...values,
              `'nonce-${options.nonce}'`,
              "'strict-dynamic'",
              ...PAY_STEP_STRIPE_SOURCES.script,
            ],
          ];
        case "frame-src":
          return [
            name,
            [
              ...PAY_STEP_STRIPE_SOURCES.frame,
              ...values.filter((value) => value !== "'none'"),
            ],
          ];
        case "connect-src":
          return [name, [...values, ...PAY_STEP_STRIPE_SOURCES.connect]];
        case "form-action":
          return options.providerForms === true
            ? [name, ["'self'", ...PROVIDER_FORM_ACTION_SOURCES]]
            : [name, values];
        default:
          return [name, values];
      }
    },
  );
  return serialise(environment, directives);
}

/**
 * Step 4's policy when the processor is Airwallex (spec 014 §5.4, AC-21; TASK-502): the static
 * policy with `script-src` gaining the nonce, `'strict-dynamic'` (the nonced bundle inserts
 * Airwallex.js after the press) and `AIRWALLEX_CSP_ORIGINS.script`. The hosted page is a
 * top-level navigation, so `frame-src` and `connect-src` stay the static ones: no Stripe origin
 * and no other Airwallex origin. `form-action` as on the Stripe variant.
 */
function hostedPayStepCspValue(
  environment: DeploymentEnvironment,
  options: PayStepCspOptions,
): string {
  const directives = staticDirectives(environment, options).map(
    ([name, values]): Directive => {
      switch (name) {
        case "script-src":
          return [
            name,
            [
              ...values,
              `'nonce-${options.nonce}'`,
              "'strict-dynamic'",
              ...AIRWALLEX_CSP_ORIGINS.script,
            ],
          ];
        case "form-action":
          return options.providerForms === true
            ? [name, ["'self'", ...PROVIDER_FORM_ACTION_SOURCES]]
            : [name, values];
        default:
          return [name, values];
      }
    },
  );
  return serialise(environment, directives);
}

/**
 * The provider origins the account page's forms lead to (spec 018 §14 A-founder-2026-10-25a S.2,
 * AC-63): Chrome applies `form-action` to the redirect that follows a form post, so the start
 * action's `303` to Google or Apple needs them. Nothing else: no script, frame or connect source.
 */
export const PROVIDER_FORM_ACTION_SOURCES = [
  "https://accounts.google.com",
  "https://appleid.apple.com",
] as const;

/**
 * `/{locale}/account`'s policy (S.2, AC-63; TASK-415): the static policy of the same environment
 * with `script-src` gaining this response's nonce and `'strict-dynamic'` (the page posts a server
 * action, so Next's own scripts carry the nonce, as on checkout step 3) and `form-action` exactly
 * `'self'` and the two provider origins. Every other directive is the static policy's.
 */
export function providerSignInCspValue(
  environment: DeploymentEnvironment,
  options: PayStepCspOptions,
): string {
  if (!isCspNonce(options.nonce)) {
    throw new Error(
      "providerSignInCspValue: the nonce is not a base64 CSP nonce",
    );
  }
  const directives = staticDirectives(environment, options).map(
    ([name, values]): Directive => {
      switch (name) {
        case "script-src":
          return [
            name,
            [...values, `'nonce-${options.nonce}'`, "'strict-dynamic'"],
          ];
        case "form-action":
          return [name, ["'self'", ...PROVIDER_FORM_ACTION_SOURCES]];
        default:
          return [name, values];
      }
    },
  );
  return serialise(environment, directives);
}

export interface StrictPageCspOptions extends CspOptions {
  /** This response's nonce, from `newCspNonce()`; anything else throws. */
  readonly nonce: string;
  /** The page renders the provider sign-in forms: `form-action` adds the provider origins. */
  readonly providerForms?: boolean;
}

/**
 * The enforced policy of the per-request surfaces (spec 004 AC-23, enforcement half; ADR-0016;
 * TASK-591, finding SEC-6): the admin, the florist pages, `/{locale}/account/**`,
 * `/{locale}/track/**` and `/{locale}/review/**`. The static policy of the same environment with
 *
 *  - `script-src` gaining this response's nonce and `'strict-dynamic'`, and never
 *    `'unsafe-inline'` (Next stamps the nonce on its own scripts; the consent bootstrap keeps its
 *    hash, which `'strict-dynamic'` still honours);
 *  - `base-uri 'none'` (no surface writes a `<base>`);
 *  - `form-action 'self'`, plus the two provider origins only where the page renders the
 *    provider forms (`/{locale}/account`, spec 018 AC-63).
 *
 * `frame-ancestors 'none'`, `object-src 'none'` and both report directives are the static ones.
 * No third-party origin is added: none of these surfaces loads one.
 */
export function strictPageCspValue(
  environment: DeploymentEnvironment,
  options: StrictPageCspOptions,
): string {
  if (!isCspNonce(options.nonce)) {
    throw new Error("strictPageCspValue: the nonce is not a base64 CSP nonce");
  }
  const directives = staticDirectives(environment, options).map(
    ([name, values]): Directive => {
      switch (name) {
        case "script-src":
          return [
            name,
            [...values, `'nonce-${options.nonce}'`, "'strict-dynamic'"],
          ];
        case "base-uri":
          return [name, ["'none'"]];
        case "form-action":
          return options.providerForms === true
            ? [name, ["'self'", ...PROVIDER_FORM_ACTION_SOURCES]]
            : [name, ["'self'"]];
        default:
          return [name, values];
      }
    },
  );
  return serialise(environment, directives);
}

/**
 * Step 3's header: the enforcing name only when the deployment enforces (`cspEnforced()`, the
 * exact string `CSP_REPORT_ONLY=false`), the Report-Only name otherwise, so a report-only
 * deployment can watch Stripe's loads before the flip exactly as every other page is watched.
 */
export function payStepCspHeader(
  environment: DeploymentEnvironment,
  options: PayStepCspOptions & { readonly enforce: boolean },
): { key: string; value: string } {
  return {
    key: options.enforce ? CSP_HEADER : CSP_REPORT_ONLY_HEADER,
    value: payStepCspValue(environment, options),
  };
}

/**
 * The static CSP header. Always the Report-Only name (TASK-058): the enforced policy is the
 * per-document one `src/lib/csp-cache-handler.ts` writes, because only it can name the flight
 * blocks' hashes. Enforcing this string would block hydration on every page (spec 004 §14 A2).
 */
export function cspHeader(
  environment: DeploymentEnvironment,
  options: CspOptions = {},
): { key: string; value: string } {
  return {
    key: CSP_REPORT_ONLY_HEADER,
    value: cspValue(environment, options),
  };
}

/**
 * `Permissions-Policy`, minimal: every powerful feature this product does not use is switched off
 * for every origin. `payment=()` is correct today and is the one entry spec 013 must revisit when
 * Stripe's Payment Request API lands — noted here rather than pre-allowed, so the relaxation is a
 * reviewed diff.
 */
export const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "autoplay=()",
  "camera=()",
  "display-capture=()",
  "encrypted-media=()",
  "geolocation=()",
  "gyroscope=()",
  "magnetometer=()",
  "microphone=()",
  "midi=()",
  "payment=()",
  "picture-in-picture=()",
  "publickey-credentials-get=()",
  "screen-wake-lock=()",
  "usb=()",
  "xr-spatial-tracking=()",
].join(", ");

/**
 * Two years, subdomains included, `preload` declared. Production only, and one consequence worth
 * stating: `preload` is a commitment — the day `flowersoverseas.com` is submitted to the HSTS
 * preload list, http on any subdomain stops working for browsers shipping that list, and removal
 * takes months. Kept because every environment of this product is https by policy anyway
 * (`NEXT_PUBLIC_SITE_URL` must use https in preview and production, `src/lib/env.schema.ts`).
 */
export const HSTS_VALUE = "max-age=63072000; includeSubDomains; preload";

/**
 * Every security header for an environment, in `next.config.ts`'s `headers()` shape, on `/(.*)`
 * — HTML documents and `/api/*` alike. Fresh objects on every call, like `noindexHeaderRules()`.
 *
 * `X-Frame-Options: DENY` is sent **as well as** `frame-ancestors 'none'`: the CSP directive is
 * the modern, correct one, and the legacy header is what a browser that ignores the Report-Only
 * policy still obeys. While the CSP is Report-Only, `frame-ancestors` reports rather than blocks,
 * so `X-Frame-Options` is the only clickjacking protection actually in force — which is the whole
 * reason it is not dropped as redundant. That stays true after the enforce flip on every response
 * that is not a cached document (TASK-058).
 */
export function securityHeaderRules(
  environment: DeploymentEnvironment,
  options: CspOptions = {},
): HeaderRule[] {
  const headers = [
    {
      key: REPORTING_ENDPOINTS_HEADER,
      value: `${CSP_REPORT_GROUP}="${CSP_REPORT_PATH}"`,
    },
    cspHeader(environment, options),
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ];
  if (sendsHsts(environment)) {
    headers.push({ key: "Strict-Transport-Security", value: HSTS_VALUE });
  }
  return [{ source: ALL_PATHS, headers }];
}
