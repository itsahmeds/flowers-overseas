import path from "node:path";

import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import createNextIntlPlugin from "next-intl/plugin";

import { adminHeaderRules } from "./src/lib/admin-headers";
import {
  accountHeaderRules,
  basketHeaderRules,
  basketReminderHeaderRules,
  reviewHeaderRules,
  trackHeaderRules,
  planHeaderRules,
} from "./src/lib/transactional-headers";
import { floristHeaderRules } from "./src/lib/florist-headers";
import { chooserHeaderRules } from "./src/lib/chooser-routes";
import { searchHeaderRules, searchRewriteRules } from "./src/lib/search-routes";
import {
  reviewsHeaderRules,
  reviewsRewriteRules,
} from "./src/lib/reviews-routes";
import { checkoutHeaderRules } from "./src/modules/seo/transactional";
import { consentBootstrapHash } from "./src/lib/consent-bootstrap";
import { securityHeaderRules } from "./src/lib/csp";
import { assertBuildEnv } from "./src/lib/env.assert";
import { listingCacheHeaderRules } from "./src/lib/listing-cache-headers";
import {
  listingRewriteRules,
  parameterRouteHeaderRules,
  parameterisedHubHeaderRules,
} from "./src/lib/listing-rewrites";
import {
  appEnvironment,
  ga4MeasurementId,
  hostPlatform,
} from "./src/lib/env.schema";
import {
  mediaCacheHeaderRules,
  mediaHeaderRules,
} from "./src/lib/media-headers";
import { mediaProxyRewriteRules } from "./src/lib/media-origin";
import {
  productParameterCacheHeaderRules,
  productParameterRewriteRules,
  productRewriteRules,
  productRouteHeaderRules,
} from "./src/lib/product-rewrites";
import { noindexHeaderRules } from "./src/lib/robots-headers";
import { rootRedirectRules } from "./src/lib/root-redirect";

// Fail the build before compiling anything when a variable **the build consumes** is missing or
// malformed. The error names the offending keys and prints no value (spec 001 AC-10, TASK-005).
//
// `assertBuildEnv()` grades `BUILD_ENV_KEYS` only — `APP_ENV` plus the `NEXT_PUBLIC_*` set — and
// not the whole 28-key contract (spec 001 §14 A17, spec 040 §14 A1; TASK-135). Those are the keys
// a compiled artefact actually carries: `APP_ENV` decides the headers baked in below, the
// `NEXT_PUBLIC_*` values are inlined into the browser bundle. The server-only keys —
// `DATABASE_URL`, the R2 credentials, `INTERNAL_CRON_SECRET` — are asserted at server start by
// `instrumentation.ts` instead, because the alternative is handing a `docker build` ten secrets it
// would then carry in its layer history. Trigger: the Railway staging build log of 2026-09-18,
// where `RUN pnpm build` failed on ten keys that no build has ever read.
assertBuildEnv();

// `X-Robots-Tag: noindex` on every response outside production, permanently: previews and
// staging are never indexable (spec 001 §2, §6, AC-15, TASK-006). Production gets no header here
// — `src/app/robots.ts` and the root `noindex` meta cover the 001 production alias, and spec 007
// lifts exactly those two. `/api/*` sets its own `X-Robots-Tag` in every environment
// (`src/lib/health.ts`).
//
// Spec 040 §5.2 (TASK-097): the signal is `APP_ENV`, set by whichever platform runs the app, with
// `VERCEL_ENV` kept only as the compatibility fallback of the cold Vercel rollback. Unset resolves
// to `development` and therefore to `noindex`, which is the safe direction on a new host; a
// present-but-unparseable value throws here and fails the build naming the key.
const environment = appEnvironment(process.env);

// The host, for the two things it decides: whether `vercel.live` belongs in the policy (§5.2,
// AC-6), and whether the build emits standalone output (below, TASK-135). Both are properties of
// the deploying toolchain rather than of the product — a Vercel preview and a Railway staging
// deploy can share an `APP_ENV`, so `appEnvironment()` cannot express either. **No application
// behaviour may branch on the host**; that rule (spec 040 §5.2) is about what the product does,
// not about how it is packaged.
const platform = hostPlatform(process.env);

// Security headers on every path, per environment (spec 004 §5.2, AC-23, **ADR-0016**;
// TASK-046). `headers()` rather than `src/proxy.ts` because it is applied to cached responses
// too — which is the response class an SSG/ISR site is made of — and because a static config
// value can be asserted from a unit test without a running server (`src/lib/csp.ts` explains the
// choice, `tests/unit/csp.test.ts` asserts both header strings).
//
// This static CSP is always `Content-Security-Policy-Report-Only` (TASK-058). The **enforced**
// policy is per cached document — this same string plus the hashes of that document's flight
// blocks, and of no other inline script — written by the `cacheHandler` below when the server
// runs with `CSP_REPORT_ONLY=false` (`src/lib/csp-response.ts`, spec 004 §14 A2).
//
// `inlineHashes` carries exactly one value (TASK-050): the sha256 of the ≤1 KB Consent-Mode
// default-denied bootstrap in `src/lib/consent-bootstrap.ts`, computed here at build time from
// the same constant `<AnalyticsScripts />` emits into the document. It lands in the same PR as
// the script it authorises, because a bootstrap the policy would report is a false negative in
// the whole Report-Only evidence period. `ga4` adds the tag origins only when a measurement id is
// configured — unset in CI, locally and on previews, so no analytics origin widens the policy of
// an environment that loads no tag.
const headerRules = [
  ...noindexHeaderRules(environment),
  // `/media/*` for a year, `immutable` (spec 006 §2.5, §5.4; TASK-079): since TASK-138 this
  // origin serves only the `hero` slot's committed variants (founder, 2026-10-03, option (a)),
  // and every other photograph carries the same value as metadata on its object in the bucket.
  ...mediaCacheHeaderRules(),
  // The connection hint for the media origin that serves every other photograph — same
  // `MEDIA_ORIGIN` constant as the `img-src` below and as every bucket URL, and a response header
  // rather than a `<link>` because nothing rendered into `<head>` can be emitted ahead of an image
  // preload (`src/lib/media-headers.ts` has the measurements).
  ...mediaHeaderRules(),
  // The country shop root's parameterised requests are rendered per request (the rewrite below
  // sends `?page=`/`?sort=`/a facet to the parameter route; its bare URL is prebuilt) and every
  // response at that address is cached at the edge by full URL for an hour, stale-while-revalidate for a day — spec 008 §5.4 and §13 Q2 as
  // the founder resolved them, under ADR-0018's single replica behind Cloudflare. The sources
  // name each locale's own shop segment, so no other page type's caching changes
  // (`src/lib/listing-cache-headers.ts` carries the reasoning; TASK-114).
  ...listingCacheHeaderRules(),
  // The same shared-cache header on a product address that carries `?tier=` or `?date=`: the
  // rewrite below sends exactly those to the product parameter route, which renders per request;
  // the bare product URL keeps its ISR header (spec 009 AC-24, §14 A10; TASK-128;
  // `src/lib/product-rewrites.ts`).
  ...productParameterCacheHeaderRules(),
  // `X-Robots-Tag: noindex, nofollow` on a **direct** request to the internal parameter route
  // (`/{locale}/_query/…`); a request rewritten there keeps the address it was asked for, which
  // this source does not match. After `noindexHeaderRules()`, so its value is the one served on a
  // direct hit (`src/lib/listing-rewrites.ts`; TASK-170, `/review 143`).
  ...parameterRouteHeaderRules(),
  // The same header on a **direct** request to the internal product route (`/{locale}/-product/…`);
  // a product address rewritten there keeps the address it was asked for, which this source does
  // not match (`src/lib/product-rewrites.ts`; spec 009 AC-37, TASK-228).
  ...productRouteHeaderRules(),
  // `X-Robots-Tag: noindex, follow` on a hub address that carries a listing key: the hubs honour
  // no parameter and are served their prebuilt document, so the header supplies AC-15's
  // `noindex` half that document cannot (`src/lib/listing-rewrites.ts`; TASK-146).
  ...parameterisedHubHeaderRules(),
  // Every `/admin` response: `noindex, nofollow` and `no-store, private` (spec 012 §2.2, AC-5;
  // TASK-217). After the environment-wide `noindex` rule above, so its value wins on `/admin`.
  ...adminHeaderRules(),
  // Every basket response: `noindex, nofollow` and `no-store, private` (spec 010 §14
  // A-founder-2026-10-22 item 12, AC-72; TASK-349). After the environment-wide rule, as above.
  ...basketHeaderRules(),
  // Every florist response: `noindex, nofollow` and `private, no-store` (spec 011 §5.4, AC-22;
  // TASK-212), after the environment-wide rule like admin's.
  ...floristHeaderRules(),
  // `X-Robots-Tag: noindex, nofollow` and `Cache-Control: private, no-store` on every country
  // chooser address, its internal page route and its choice route (spec 004 §14
  // A-founder-2026-10-24a item 3; `src/lib/chooser-routes.ts`; TASK-385). After the listing rules,
  // whose sources a chooser address also matches, so these values are the ones served.
  ...chooserHeaderRules(),
  // Every checkout address under every locale: `noindex, nofollow` and `no-store` (spec 010 §6,
  // AC-30; TASK-204). After the environment-wide rule, so its value wins.
  ...checkoutHeaderRules(),
  ...securityHeaderRules(environment, {
    inlineHashes: [consentBootstrapHash()],
    ga4: ga4MeasurementId(process.env) !== undefined,
    platform,
  }),
  // The tracking routes (spec 018 §6, AC-12; TASK-338): `noindex, nofollow`, `private, no-store`
  // and `Referrer-Policy: no-referrer` on the token routes. **After** the security rules, because
  // the last rule to set a key wins and the site-wide referrer policy must lose on a token URL.
  ...trackHeaderRules(),
  // Spec 049 (TASK-483): the plan status page and the cancel receipt, the tracking page's rules.
  ...planHeaderRules(),
  // Spec 034 (TASK-451): the basket reminder's token routes, no referrer.
  ...basketReminderHeaderRules(),
  // Spec 022a (TASK-371): the review form and its opt-out page, no referrer, no store, noindex.
  ...reviewHeaderRules(),
  // Spec 022a (TASK-373): the reviews page's internal routes, requested directly, say `noindex`.
  ...reviewsHeaderRules(),
  // The buyer account (spec 018 §14 C.13, AC-51; TASK-344): `noindex, nofollow`, `private,
  // no-store`, `strict-origin` on `/{locale}/account` and below (`src/lib/transactional-headers.ts`).
  ...accountHeaderRules(),
  // The search results page (spec 045 §5.4, AC-3; TASK-402): `noindex, follow`, `private,
  // no-store` and `Referrer-Policy: strict-origin`. After the security rules, whose site-wide
  // referrer policy must lose on a search address (`src/lib/search-routes.ts`).
  ...searchHeaderRules(),
];

const nextConfig: NextConfig = {
  // No `X-Powered-By: Next.js` on any response: naming the framework only helps match the next
  // advisory to this site (spec 004 §5.2 security headers; TASK-590, finding SEC-7).
  poweredByHeader: false,
  // The FX snapshot `scripts/build.ts` fetched for this build (spec 005 §14 A7 Corrected 2;
  // TASK-181), inlined into the bundle so `process.env.FX_BUILD_SNAPSHOT` in
  // `src/modules/catalog/static/index.ts` is a constant in the running deployment: no request
  // reads it from the environment and none fetches a rate. Empty — the committed snapshot — for
  // `next dev`, a bare `next build`, and every build whose fetch failed. Public data only: a date
  // and ten integer rates.
  //
  // The GA4 measurement id is inlined the same way, empty when unset (spec 023 AC-5; TASK-492): a
  // build without an id then compiles the GA4 loader's body away (`src/modules/analytics/client/
  // loader.ts`), so it ships no loader, no `import()` and no deferred chunk, exactly as its CSP
  // names no Google source.
  env: {
    FX_BUILD_SNAPSHOT: process.env.FX_BUILD_SNAPSHOT ?? "",
    NEXT_PUBLIC_GA4_MEASUREMENT_ID:
      process.env.NEXT_PUBLIC_GA4_MEASUREMENT_ID ?? "",
  },
  // The container of spec 040 §5.3 (AC-8, TASK-098) runs `node server.js` from `.next/standalone`:
  // Next traces the server's dependencies and writes a self-contained tree, so the runtime image
  // carries no development `node_modules`.
  //
  // **Not on Vercel.** TASK-098 shipped this unconditionally on the claim that "Vercel ignores this
  // setting"; it does not. Vercel runs its own tracer in `onBuildComplete` and reads
  // `.next/next-server.js.nft.json`, which standalone output does not leave at that path, so every
  // deployment after `d0a1d66` failed with `ENOENT … next-server.js.nft.json` — compiled, generated
  // all 31 static pages, then died at the last step, freezing the demo URL of ADR-0018 on its last
  // good build. `hostPlatform()` is the one host axis spec 040 §5.2 allows to exist, and this is a
  // build-output shape rather than application behaviour, so branching on it here is inside that
  // build-output shape, recorded as spec 040 §14 A2. Pinned by `tests/unit/container.test.ts`.
  ...(platform === "vercel" ? {} : { output: "standalone" as const }),
  // Spec 018 §5.2 (TASK-342): the invoice PDF embeds Noto Sans, read from
  // `src/modules/invoices/pdf/fonts` relative to the working directory. The renderer runs in the
  // minute tick's job handlers, so that route's trace carries the two faces into the standalone
  // tree (a `readFileSync` of a computed path is invisible to the tracer).
  outputFileTracingIncludes: {
    "/api/internal/jobs/tick": ["./src/modules/invoices/pdf/fonts/*.ttf"],
  },
  headers: () => Promise.resolve(headerRules),
  // `unauthorized()` and `forbidden()` (spec 012 AC-1, AC-4; TASK-217): the admin guard answers a
  // server action or route handler without a session with a 401, and one without the permission
  // with a 403, rendered by `src/app/admin/unauthorized.tsx` and `forbidden.tsx`.
  // `turbopackSharedRuntime` is set below the object (TASK-375).
  experimental: { authInterrupts: true },
  // The enforced Content-Security-Policy of every cached HTML document (spec 004 §14 A2,
  // ADR-0016; TASK-058). Next's own file-system cache, extended to stamp each `APP_PAGE` entry
  // with the static policy above plus the `'sha256-…'` of that document's flight blocks — the
  // one place the HTML and its headers meet before either is sent. A hash describes bytes, so it
  // is cached with them; no nonce is ever put in cached HTML. Switched on at run time by
  // `CSP_REPORT_ONLY=false`. Next `import()`s it unbundled, on Node's type stripping; traced into the
  // standalone output by Next. **Not on Vercel**, where the platform serves prerenders itself and
  // never consults this handler — so the cold fallback stays Report-Only, which is recorded in
  // `docs/runbooks/csp-enforce.md`.
  ...(platform === "vercel"
    ? {}
    : {
        cacheHandler: path.join(process.cwd(), "src/lib/csp-cache-handler.ts"),
      }),
  // `/` answers one permanent 308 to the x-default locale home, identical for every request: no
  // `has`, no `missing`, nothing read about the visitor, so it is not a geo-redirect (ADR-0006)
  // and the response needs no `Vary` (spec 003 §14 A16 clause 1; TASK-119). It is the only
  // redirect in the application, and `src/lib/root-redirect.ts` says why it lives here and not in
  // `src/proxy.ts` or at the edge.
  redirects: () => Promise.resolve(rootRedirectRules()),
  // A country shop root request carrying a parameter the listing honours is answered by the
  // internal parameter route, so no route file reads the query string and the depth-3 route stays
  // prebuilt — which is what keeps the router's `dynamicParams = false` gate, and so the localised
  // `lang` 404, at that depth (spec 003 AC-8, spec 008 §5.4; TASK-170 E-1, option (a)).
  // `beforeFiles`: before the filesystem routes match, after `src/proxy.ts`. No redirect, and the
  // address in the browser does not change (`src/lib/listing-rewrites.ts`).
  rewrites: () =>
    Promise.resolve({
      // Every product address goes to the product page's own route file, so no listing that shares
      // its depth loads the product island (spec 009 §14 A-founder-2026-10-18a, AC-37; TASK-228;
      // `src/lib/product-rewrites.ts`). Unconditional, and disjoint from the listing rules: its
      // third segment is the locale's `product` segment.
      // A product address carrying `?tier=` or `?date=` goes first to the product parameter route
      // (spec 009 §14 A10; TASK-128): Next stops at the first rewrite whose destination resolves,
      // and the product rule below matches every query.
      beforeFiles: [
        // `/{locale}/{searchSegment}` to the results page's own route, which renders per request
        // (spec 045 §5.2; TASK-402; `src/lib/search-routes.ts`). Disjoint from every rule below:
        // no listing or product address has two segments.
        ...searchRewriteRules(),
        // `/{locale}/{reviews}` to the reviews page's own routes (spec 022a §6; TASK-373;
        // `src/lib/reviews-routes.ts`): `?page=1` a 301, `?page`/`?stars` per request, else ISR.
        // Disjoint from every rule below: no listing or product address has two segments.
        ...reviewsRewriteRules(),
        ...listingRewriteRules(),
        ...productParameterRewriteRules(),
        ...productRewriteRules(),
      ],
      // A page's one `priority` image is asked for on this origin and answered from the media
      // bucket (`src/lib/media-origin.ts`, TASK-650): after `public/`, so the committed `hero`
      // ladder still wins, and before the dynamic routes.
      afterFiles: mediaProxyRewriteRules(),
      fallback: [],
    }),
};

// `turbopackSharedRuntime: false` (TASK-375): Next 16.4 defaults it to `true`, which writes the
// per-route chunk-group bootstrap into every document as an inline `<script id="_R_">`. That
// script is not a flight push, so the per-response policy (ADR-0016, ADR-0020) never hashes it
// and an enforcing policy blocks it: `tests/e2e/csp-enforced.spec.ts` failed on it. Off, the
// document loads `_R_` by `src` from `'self'` (checked in CI's 16.4.2 build). Set apart from the `experimental`
// literal above, which `tests/unit/admin-scans.test.ts` (spec 012 AC-5) reads verbatim.
nextConfig.experimental = {
  ...nextConfig.experimental,
  turbopackSharedRuntime: false,
  // Spec 011 §2 (TASK-215): the proxy (`src/proxy.ts`, every path) buffers a request body and
  // truncates it past 10 MB by default, which would corrupt a delivery photo between 10 and
  // 15 MiB. The photo route bounds its own read at 15 MiB plus the form's framing.
  proxyClientMaxBodySize: "16mb",
};

// next-intl's *rendering* layer only: the plugin points the library at the request config in
// `src/modules/i18n/request.ts` (spec 003 §5.2, TASK-034). `next-intl/middleware` is neither
// imported here nor anywhere else — it would redirect `/` to a detected locale and set its own
// cookie, which ADR-0006 forbids and `fo/no-geo-redirect` fails the lint on (spec 003 §2, AC-10).
const withNextIntl = createNextIntlPlugin("./src/modules/i18n/request.ts");

// Sentry's build plugin is only applied when a DSN exists, so a Phase 0 build (no DSN, no auth
// token, no Vercel project) needs no network and stays a no-op (spec 001 §5, AC-13).
const sentryDsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;

export default sentryDsn
  ? withSentryConfig(withNextIntl(nextConfig), {
      silent: true,
      // Uploading source maps requires SENTRY_AUTH_TOKEN; without it the plugin skips upload.
      sourcemaps: { disable: process.env.SENTRY_AUTH_TOKEN === undefined },
      telemetry: false,
    })
  : withNextIntl(nextConfig);
