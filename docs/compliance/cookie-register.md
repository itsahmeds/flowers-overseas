# Cookie and client-storage register

Every cookie, `localStorage` and `sessionStorage` key the application itself sets **or intends to
set**, with its classification, lifetime and the user action that creates it. A spec that adds
client storage without a row here is incomplete (`plan/07` §6, ePrivacy Art. 5(3) / GDPR).

**Source of truth: `src/config/cookies.ts`** (spec 004 §5.1, TASK-050). That file is the machine
register the consent settings panel, spec 007's cookie-policy page and AC-22's session check read,
and the table under "The register" below is **generated from it** by `pnpm cookies:check --write`
— `tests/unit/cookies-config.test.ts` fails when the committed block differs, and fails again when
a registered name is missing from the prose. Two hand-kept lists of the same lifetimes would
drift, and a drifting lifetime is a compliance defect rather than a documentation nit: a visitor
would be shown one number and given another. So a new cookie is added **in code**, and the prose
below is where its reasoning is written.

Two rules the register exists to make checkable:

1. **Nothing non-essential is set before consent**, and nothing at all is set by the *server* on a
   cacheable page — a `Set-Cookie` on a static document would fork the CDN cache and would mean a
   visitor received storage without acting (spec 003 AC-12: `GET /` and `GET /{locale}` return
   zero `Set-Cookie` headers).
2. **Strictly necessary / functional storage carries no consent gate but is still declared.**
   The exemption in ePrivacy Art. 5(3) is from consent, not from disclosure.

Third-party storage set by the *platform* rather than by the application (Vercel Deployment
Protection SSO on protected previews; the `vercel.live` preview-feedback script) is out of scope
here and recorded in `ropa.md` row 2 — it exists only on previews, never on a production response.

## The register

Generated — do not edit between the markers.

<!-- generated: cookie register from src/config/cookies.ts — `pnpm cookies:check --write` -->

| Key | Kind | Category | Consent | Party | Written by | Status | Lifetime | Purpose key | Attributes | Spec |
|---|---|---|---|---|---|---|---|---|---|---|
| `fo_locale` | cookie | essential | not required (Art. 5(3) exemption) | first | browser | set today | 365 days (31536000 s) | `consent.cookies.locale.purpose` | `Path=/; SameSite=Lax; Secure outside development` | 003 |
| `fo_consent` | cookie | essential | not required (Art. 5(3) exemption) | first | browser | set today | 365 days (31536000 s) on accept / 183 days (15811200 s) on reject | `consent.cookies.consent.purpose` | `Path=/; SameSite=Lax; Secure outside development` | 004 |
| `fo_dest` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 180 days (15552000 s) | `consent.cookies.dest.purpose` | `Path=/; SameSite=Lax; Secure` | 004 |
| `fo_currency` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 365 days (31536000 s) | `consent.cookies.currency.purpose` | `Path=/; SameSite=Lax; Secure outside development` | 018 |
| `fo_checkout` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 30 days (2592000 s) | `consent.cookies.basket.purpose` | `Path=/; SameSite=Lax; HttpOnly; Secure` | 010 |
| `fo_basket` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 30 days (2592000 s) | `consent.cookies.basketCount.purpose` | `Path=/; SameSite=Lax; Secure` | 010 |
| `fo_checkout_echo` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 300 s (300 s) | `consent.cookies.checkoutEcho.purpose` | `Path=/{locale}/checkout; SameSite=Lax; HttpOnly; Secure` | 010 |
| `fo_ref` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 30 days (2592000 s) | `consent.cookies.referral.purpose` | `Path=/; SameSite=Lax; HttpOnly; Secure` | 050 |
| `fo_ref_n` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 30 days (2592000 s) | `consent.cookies.referralNote.purpose` | `Path=/; SameSite=Lax; Secure` | 050 |
| `__Secure-fo-buyer.session-token` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 30 days (2592000 s) | `consent.cookies.session.purpose` | `Path=/; SameSite=Lax; HttpOnly; Secure` | 018 |
| `__Secure-fo-buyer.csrf-token` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | session (cleared with the tab) | `consent.cookies.csrf.purpose` | `Path=/; SameSite=Lax; HttpOnly; Secure` | 018 |
| `__Secure-fo-buyer.callback-url` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 1 hours (3600 s) | `consent.cookies.signInReturn.purpose` | `Path=/; SameSite=None; HttpOnly; Secure` | 018 |
| `__Secure-fo-buyer.state` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 900 s (900 s) | `consent.cookies.providerSignIn.purpose` | `Path=/api/auth/buyer; SameSite=None; HttpOnly; Secure` | 018 |
| `__Secure-fo-buyer.pkce.code_verifier` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 900 s (900 s) | `consent.cookies.providerSignIn.purpose` | `Path=/api/auth/buyer; SameSite=None; HttpOnly; Secure` | 018 |
| `__Secure-fo-buyer.nonce` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 900 s (900 s) | `consent.cookies.providerSignIn.purpose` | `Path=/api/auth/buyer; SameSite=None; HttpOnly; Secure` | 018 |
| `__Secure-fo-buyer.pending-link` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 1 hours (3600 s) | `consent.cookies.pendingLink.purpose` | `Path=/; SameSite=Lax; HttpOnly; Secure` | 018 |
| `__Secure-fo-admin.session-token` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 12 hours (43200 s) | `consent.cookies.staffSession.purpose` | `Path=/admin; SameSite=Lax; HttpOnly; Secure` | 012 |
| `__Secure-fo-admin.csrf-token` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | session (cleared with the tab) | `consent.cookies.csrf.purpose` | `Path=/admin; SameSite=Lax; HttpOnly; Secure` | 012 |
| `__Secure-fo-admin.callback-url` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | session (cleared with the tab) | `consent.cookies.signInReturn.purpose` | `Path=/admin; SameSite=Lax; HttpOnly; Secure` | 012 |
| `__Secure-fo-florist.session-token` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | 30 days (2592000 s) | `consent.cookies.staffSession.purpose` | `Path=/vendor; SameSite=Lax; HttpOnly; Secure` | 011 |
| `__Secure-fo-florist.csrf-token` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | session (cleared with the tab) | `consent.cookies.csrf.purpose` | `Path=/vendor; SameSite=Lax; HttpOnly; Secure` | 011 |
| `__Secure-fo-florist.callback-url` | cookie | essential | not required (Art. 5(3) exemption) | first | server (uncached responses only) | set today | session (cleared with the tab) | `consent.cookies.signInReturn.purpose` | `Path=/vendor; SameSite=Lax; HttpOnly; Secure` | 011 |
| `__stripe_mid` | cookie | essential | not required (Art. 5(3) exemption) | third | third-party-script | set today | 395 days (34128000 s) | `consent.cookies.stripeMid.purpose` | `Path=/; SameSite=Strict; Secure` | 013 |
| `__stripe_sid` | cookie | essential | not required (Art. 5(3) exemption) | third | third-party-script | set today | 1800 s (1800 s) | `consent.cookies.stripeSid.purpose` | `Path=/; SameSite=Strict; Secure` | 013 |
| `_ga` | cookie | analytics | **required** | third | third-party-script | declared, not set | 365 days (31536000 s) | `consent.cookies.ga.purpose` | `Path=/; SameSite=Lax; Secure` | 004 |
| `_ga_*` | cookie | analytics | **required** | third | third-party-script | declared, not set | 365 days (31536000 s) | `consent.cookies.gaContainer.purpose` | `Path=/; SameSite=Lax; Secure` | 004 |

<!-- /generated: cookie register -->

## Application storage — the narrative


| Key | Kind | Classification | Consent | Set by | Lifetime | Attributes / scope | Value domain | Purpose | Spec |
|---|---|---|---|---|---|---|---|---|---|
| `fo_locale` | Cookie, first-party | Strictly necessary / functional (a user preference the visitor asked us to remember) | **Not required** (ePrivacy Art. 5(3) exemption; `plan/07` §6 lists it as essential) | The **browser**, only on an explicit user action in the language popup: choosing a language (the chosen locale), or closing the popup by its close button, `Esc` or a tap outside (the page's locale). Closing is an explicit act (spec 003 §13 Q4, §14 A16 clause 5). Never by the server, never on a cached page, never on load. | 365 days (`Max-Age=31536000`, `plan/03` §1) | `Path=/`, `SameSite=Lax`, `Secure` outside development, **not** `HttpOnly` (the browser writes and reads it) | Closed set of exactly the four launch locale codes: `en`, `en-gb`, `de`, `pl`. Parsed by `LocaleCookieSchema`; anything else — a forged `fo_locale=zz`, a truncated percent-escape — is ignored and rewritten | Remember the language the visitor chose or kept, so the language popup does not open again. It **never** changes what a URL returns: the locale comes from the path and from nothing else, so no response varies by cookie and no redirect is ever made from it (ADR-0006, spec 003 AC-9, AC-12) | 003 (TASK-041) |
| `fo_consent` | Cookie, first-party | Strictly necessary / functional (the record of a consent decision is itself exempt: without it we would have to ask again on every page) | **Not required** for the cookie; it *is* the record of the answer to the question | The **browser**, only on an explicit press of Accept all, Reject all or Save in the consent banner (TASK-051). Never by the server, never on a cached page, never on `Esc` — a dismissal is not consent and writes nothing | 365 days (`Max-Age=31536000`) on accept, 183 days (`Max-Age=15811200`) on reject: a refusal is revisited sooner than an acceptance (`plan/07` §5) | `Path=/`, `SameSite=Lax`, `Secure` outside development, **not** `HttpOnly` (the island writes and reads it) | JSON `{v, a, m, ts, cid}` — policy version, analytics bool, marketing bool, ISO timestamp and an unlinkable random `cid`. A forged or unparsable value is treated as **no consent** and rewritten | Remember the decision so the banner does not ask again, prove that consent was given (GDPR Art. 7(1)), and carry the `cid` that ties the browser's copy to the server-side consent record in `ropa.md` row 3 | 004 (TASK-050 schema and sink, TASK-051 the writer) |
| `fo_dest` | Cookie, first-party | Strictly necessary / functional (storage needed for a service the visitor explicitly asked for: seeing prices for the country they chose) | **Not required** (ePrivacy Art. 5(3) second subparagraph; UK PECR reg. 6(4)(b); WP29 Opinion 04/2012 places a preference set on the user's explicit action inside the exemption) | The **server**, only on the country chooser's choice response: the uncached `303` (`Cache-Control: private, no-store`) that answers the visitor's click on a country or typed country name, or a click on a path-form link (`/{locale}/{chooseSegment}/{iso2}/{next}`). Never on a cached document, never on a page view, never on load. The island's URL rule (TASK-391) may later rewrite an **existing** one to the country in the URL; nothing creates one without a choice. `shop.choose.remember` says, on the chooser itself, that the country is kept | 180 days (`Max-Age=15552000`) | `Path=/`, `SameSite=Lax`, `Secure`, **not** `HttpOnly` (the island reads it) | One lowercase ISO 3166-1 alpha-2 code of a country in the shop set; anything else is ignored by every reader | Remember the country the visitor chose to send flowers to, so the chooser offers "Continue to {country}" first and (TASK-391) a country-less page can show that country's prices after load. It never changes what a cached URL returns: the URL's country always wins (spec 004 §14 A-founder-2026-10-24a item 3, AC-81) | 004 (TASK-385) |
| `__Secure-fo-buyer.state`, `__Secure-fo-buyer.pkce.code_verifier`, `__Secure-fo-buyer.nonce`, `__Secure-fo-buyer.pending-link` | Cookie, first-party | Strictly necessary (the sign-in the buyer asked for) | **Not required** (ePrivacy Art. 5(3) second subparagraph) | The **server**, only after the buyer presses "Continue with Google" or "Continue with Apple": the `no-store` answer of `startProviderSignIn` sets the three transient cookies, and a provider callback whose email the provider does not vouch for sets `pending-link`. Never on a page view | 15 minutes (`Max-Age=900`) for the three; one hour for `pending-link` | The three: `Path=/api/auth/buyer`, `SameSite=None`, `HttpOnly`, `Secure` (Apple's callback is a cross-site `POST`, which carries no `Lax` cookie). `pending-link`: `Path=/`, `SameSite=Lax`, `HttpOnly`, `Secure` | Auth.js's `state`, PKCE verifier and `nonce` (opaque); 32 random bytes whose SHA-256 alone is stored in `auth_pending_link` | Protect the OpenID Connect round trip against forged or replayed answers, and finish an unconfirmed provider sign-in only in the browser that started it (spec 018 §14 A-founder-2026-10-25a S.2, S.3, S.8). With providers on, the buyer surface's `__Secure-fo-buyer.callback-url` (a same-origin return path, checked again at use) becomes `SameSite=None` for the same reason | 018 (TASK-413) |
| `fo_currency` | Cookie, first-party | Strictly necessary / functional (a preference the buyer saved) | **Not required** (ePrivacy Art. 5(3) second subparagraph) | The **server**, only on the `no-store` answer to the buyer saving a currency on the account's details page (spec 018 C.7.2, AC-53). Never on a public page. Dark while the `account.open` flag is off | 365 days (`Max-Age=31536000`) | `Path=/`, `SameSite=Lax`, `Secure` outside development, **not** `HttpOnly` | One ISO 4217 code the site offers | Remember the currency the buyer chose to pay in | 018 (written), 008 (read) |
| `fo_checkout` | Cookie, first-party | Strictly necessary (the basket the visitor is filling) | **Not required** (ePrivacy Art. 5(3) second subparagraph) | The **server**, only on the `no-store` answers of the checkout start route and the checkout's step actions (and the basket reminder's restore link), after the visitor adds to the basket or starts a checkout. Dark for a destination whose `checkout.open` flag is off | 30 days after the last change (`Max-Age=2592000`) | `Path=/`, `SameSite=Lax`, `HttpOnly`, `Secure` | A 256-bit random token (43 base64url characters); the database stores only its SHA-256 | Find the visitor's basket and checkout draft again. Recipient, card and buyer details stay on the server (spec 010 D7, AC-6) | 010 (TASK-203) |
| `fo_basket` | Cookie, first-party | Strictly necessary (part of the basket) | **Not required** | The **server**, on the same `no-store` answers as `fo_checkout`, whenever the number of unplaced lines changes; deleted (`Max-Age=0`) at zero and when the basket is placed | 30 days (`Max-Age=2592000`) | `Path=/`, `SameSite=Lax`, `Secure`, **not** `HttpOnly` (the header's count island reads it) | Digits only, `^[0-9]{1,2}$`: the number of unplaced lines, nothing else | Show the basket count in the header without a request (spec 010 D10, AC-62) | 010 (TASK-203) |
| `fo_checkout_echo` | Cookie, first-party | Strictly necessary (the checkout form the visitor is sending) | **Not required** | The **server**, only on the `no-store` 303 that answers a checkout post the server refused (field errors, the daily cap), and on the start route's 303 for a destination whose checkout is closed when the visitor has no open basket; the next checkout post deletes it | 5 minutes (`Max-Age=300`) | `Path=/{locale}/checkout`, `SameSite=Lax`, `HttpOnly`, `Secure` | Base64url JSON: the step, the posted values and the error message keys, at most 3 600 bytes; or, for the closed state, the destination's country code and the product's SKU; never logged, never in a URL | Draw the refused screen again with what the visitor typed, also with JavaScript off (spec 010 §5.3, AC-7); say that the destination the visitor pressed for takes no orders yet, with the way back to the product, without a query string (AC-3, AC-34) | 010 (TASK-204, TASK-556) |
| `__Secure-fo-buyer.session-token`, `__Secure-fo-buyer.csrf-token`, `__Secure-fo-buyer.callback-url` | Cookie, first-party | Strictly necessary (the sign-in the buyer asked for) | **Not required** | The **server**: `callback-url` on the `no-store` answer to a sign-in request that names a return path; `session-token` and `csrf-token` on the `no-store` 303 of the sign-in link's confirm route (Auth.js's email callback, run in process) and of a provider callback. Dark while `account.open` is off | `session-token` 30 days, rolling (spec 018 C.3); `csrf-token` no `Max-Age` (cleared when the browser closes); `callback-url` one hour | `Path=/`, `HttpOnly`, `Secure`; `SameSite=Lax`, except `callback-url`, which is `SameSite=None` because the surface has OAuth providers | An opaque session token bound to the buyer surface; Auth.js's CSRF token; a same-origin path, checked again at use | Keep the buyer signed in, protect the sign-in against forged requests, and return the buyer to the page they signed in from | 018 (TASK-344, TASK-413) |
| `fo_ref`, `fo_ref_n` | Cookie, first-party | Strictly necessary (the friend's offer the visitor asked for) | **Not required** (spec 050 §8 "Our position") | The **server**, only on `GET /{locale}/invite/{code}`: a `no-store` 302 that answers the visitor's own click on a friend's link. It sets nothing while `referrals.enabled` is off or the code is unknown, malformed or disabled. The saved-offer note's close button deletes `fo_ref_n` in the browser | 30 days (`Max-Age=2592000`) | `Path=/`, `SameSite=Lax`, `Secure`; `fo_ref` is `HttpOnly`, `fo_ref_n` is not (the note reads it) | `fo_ref`: the eight-character code; `fo_ref_n`: the digit `1` | Apply the friend's welcome offer at checkout and record which code the friend used. Never read by analytics or sent to GA4, Stripe metadata or Sentry; no identifier of the friend; read only under `src/modules/referrals` and on the no-store checkout routes | 050 (TASK-484, TASK-486) |
| `__Secure-fo-admin.session-token`, `__Secure-fo-admin.csrf-token`, `__Secure-fo-admin.callback-url` | Cookie, first-party | Strictly necessary (a staff sign-in) | **Not required** | The **server**, only on the `no-store` 303 of `/admin/api/auth/confirm`. Never under any path but `/admin` | `session-token` 12 hours, never extended (spec 012 §13 Q6); `csrf-token` and `callback-url` no `Max-Age` (Auth.js writes them without one) | `Path=/admin`, `SameSite=Lax`, `HttpOnly`, `Secure` | Opaque session token bound to the admin surface; Auth.js's CSRF token; the admin home URL | Keep a staff member signed in to admin | 012 (TASK-217) |
| `__Secure-fo-florist.session-token`, `__Secure-fo-florist.csrf-token`, `__Secure-fo-florist.callback-url` | Cookie, first-party | Strictly necessary (a florist's sign-in to their own pages) | **Not required** | The **server**, on the `no-store` 303 of `/vendor/api/auth/confirm`; the proxy re-issues `session-token` for 30 more days on a florist page `GET` (rolling). Never under any path but `/vendor` | `session-token` 30 days, rolling (spec 011 §2); `csrf-token` and `callback-url` no `Max-Age` | `Path=/vendor`, `SameSite=Lax`, `HttpOnly`, `Secure` | Opaque session token bound to the florist surface; Auth.js's CSRF token; the florist home URL | Keep a florist signed in to their order pages | 011 (TASK-212) |
| `__stripe_mid`, `__stripe_sid` | Cookie, written by Stripe.js on our pages | Strictly necessary (fraud prevention for the payment the visitor asked for) | **Not required** (ePrivacy Art. 5(3) second subparagraph; spec 013 §8) | **Stripe.js**, loaded on checkout steps 3 and 4 while `payments.stripe` is on, with advanced fraud signals on (spec 013 X.8). The product page's express panel loads Stripe.js with advanced fraud signals off and sets neither (spec 010 AC-97) | `__stripe_mid` 395 days, `__stripe_sid` 30 minutes, as declared; to confirm in a live Stripe session (see Escalations in `docs/tasks/TASK-537.md`) | `Path=/`, `SameSite=Strict`, `Secure` | Stripe's random device and session identifiers | Let Stripe Radar tell a real buyer from a fraudulent payment | 013 |

## Declared but not set (recorded so the absence is deliberate)

`_ga` and `_ga_*` are in the machine register with `status: "declared"`, so the settings panel and
the cookie policy can disclose them before the tag writes them: a visitor cannot consent to a list
nobody showed. The other rows below are not in the register at all, because nothing writes them.

Every other register row is `set`: code in `src/` writes it. Where a flag that is off keeps the
route dark (`checkout.open`, `account.open`, `payments.stripe`, the referral programme's
`referrals.enabled`), the narrative above names it; the row stays `set`, because switching the flag
on is a data change that must not make the disclosure wrong. `fo_session` and `fo_csrf`, declared
by spec 004 before the sign-in existed, are gone: the sign-in uses Auth.js's
`__Secure-fo-*.session-token` and `.csrf-token`, and the checkout's server actions rely on Next.js's
origin check, not a cookie.

| Would-be key | Why there is none yet |
|---|---|
| `_ga`, `_ga_*` | Google Analytics 4 is wired but dark: the loader ships in spec 004 gated on `NEXT_PUBLIC_GA4_MEASUREMENT_ID`, which is unset in CI, locally and on previews, so no `googletagmanager.com` request is made and no analytics cookie exists. When the founder sets the id, the tag loads under Consent Mode v2 **default denied**, sends cookieless pings, and writes these two cookies only after an accept. Setting that variable is a RoPA-affecting act (`ropa.md` row 4). |
| A/B test bucket | No experiments until spec 024. |
| A locale cookie set by `next-intl/middleware` | The library's middleware would set its own cookie **and redirect** `/` to a detected locale. It is not used, and importing it is a lint error (`fo/no-geo-redirect`, spec 003 AC-10). |

## Where this is enforced

- `src/modules/i18n/hints.ts` — the only writer of `fo_locale`, the attribute list above, and
  `LocaleCookieSchema` as the value gate.
- `src/modules/i18n/ui/LanguagePopupIsland.tsx` — the only place that calls it: on a choice and on
  each of the three ways to close the popup.
- `tests/e2e/language-popup.spec.ts`, `tests/e2e/root-redirect.spec.ts` and
  `tests/unit/locale-cookie.test.ts` — zero `Set-Cookie` on `/` (the 308) and `/{locale}`, the
  attributes as written above after each act, and the forged-value rewrite (spec 003 AC-12).
- `src/config/cookies.ts` — the machine register itself, zod-parsed at module load, and the
  `fo_consent` lifetimes (`CONSENT_ACCEPT_MAX_AGE_SECONDS` / `CONSENT_REJECT_MAX_AGE_SECONDS`) the
  banner island reads instead of restating them.
- `scripts/cookie-register.ts` (`pnpm cookies:check`) — renders the generated block above from that
  file; `tests/unit/cookies-config.test.ts` fails on a stale block, on a row whose category and
  consent flag disagree, on a duplicate name, and on a registered name missing from this prose.
- `tests/e2e/consent.spec.ts` — collects every cookie a real browsing session accumulates and fails
  on one that `isRegisteredCookie()` does not know (AC-22); the post-accept half runs with the
  banner in TASK-051.
- The cookie policy page that spec 007 ships reads this table; it is not a second list.

## Airwallex (spec 014, the payment fallback)

No cookie is registered for Airwallex. Step 4's hosted payment page variant (TASK-502) sets no
cookie of ours and loads Airwallex.js (`https://static.airwallex.com`) only after the buyer
presses Pay, immediately before the browser leaves for Airwallex's hosted page. Cookies set on
Airwallex's own domain are Airwallex's and are named in the privacy notice (spec 041). Whether
Airwallex.js writes anything on our origin in the moment before the redirect is recorded in the
sandbox by the staging proof (spec 014 §8 "Cookies"; the TASK-502 brief's carry-forward): any such
cookie is classified (essential if it is fraud prevention) and added to `src/config/cookies.ts`
and the table above before the fallback is switched on in production.

