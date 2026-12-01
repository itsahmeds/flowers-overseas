# TASK-500 — Airwallex adapter, no database: token auth and cache, version pin, `toAirwallexAmount`/`fromAirwallexAmount`, status tables, create, retrieve, cancel, capture and refund, webhook verify and normalise, `listEventsSince`, spec 013's contract suite on recordings, `AIRWALLEX_*` env, CSP origins, the sandbox 3DS proof

Row: `TASKS.md` → TASK-500. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-500`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 014 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-5, AC-6, AC-7, AC-8, AC-9, AC-10, AC-12 (verify half).
- **The fallback is Airwallex, not Mollie** (§1: Mollie cannot onboard the Wyoming LLC, ADR-0021). The ADR superseding ADR-0005's fallback half is written by `/adr`, not here.
- **Adapter only, no database:** `AirwallexProvider` implements spec 013's `PaymentProvider` unchanged and passes spec 013's exported contract suite against MSW recordings under `tests/contract/fixtures/airwallex/<api-version>/`; token auth with an in-memory cache; `request_id` on every write; automatic capture; 3DS on every card; the six non-personal metadata keys; amounts as exact two-decimal strings with no float arithmetic.
- **Webhook verify half:** HMAC-SHA256 of `x-timestamp` + raw body, 300-second window, normalise to spec 013's event shape. The route and inbox are TASK-501's.
- **Env:** four `AIRWALLEX_*` keys all or none; `prod` only in production; with none set no Airwallex step registers.
- **Founder dependency:** AC-9's sandbox proof and real recordings need the founder's Airwallex sandbox credentials (§12 founder steps 1 to 5; no agent handles a secret). Build against Airwallex's documented shapes first; if credentials are missing at the end, leave AC-9 as a carry-forward here and say so in the PR.

## Read

- `specs/014-payment-fallback.md`: `## 0. Index` first, then §1; §5.1, §5.2 (adapter, amounts, status tables, webhooks); §9 AC-5 to AC-10, AC-12; §12 task 1; §13 Q1, Q2
- `docs/codebase-map.md`: where everything lives
- `src/modules/payments/provider.ts`, `src/modules/payments/stripe/`, `src/modules/payments/fake/`, `tests/contract/` (spec 013's contract suite)
- `src/lib/env.ts`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-02), AC-9 and the recordings wait on the founder.** Founder step
  (spec 014 §12 actions 5 and 6, sandbox half; secrets only into Railway, never into chat or the
  repo): in the Airwallex web app switch to the **sandbox** account, open *Developer > API keys*,
  create a key, and set in Railway's **staging** environment `AIRWALLEX_ENV=demo`,
  `AIRWALLEX_CLIENT_ID=<client id>`, `AIRWALLEX_API_KEY=<api key>`; then *Developer > Webhooks*,
  add `https://staging.flowersoverseas.com/api/webhooks/airwallex` subscribed to exactly
  `SUBSCRIBED_AIRWALLEX_EVENT_NAMES` (`src/modules/payments/airwallex/webhook.ts`) and set its
  secret as `AIRWALLEX_WEBHOOK_SECRET`. All four or none (`validateEnv` refuses a partial set).
  After that: AC-9's proof (intent by the adapter, hosted page, 3DS test card, retrieved
  `SUCCEEDED` with captured = total) runs on staging, the fixtures under
  `tests/contract/fixtures/airwallex/2026-08-21/` are re-recorded from sandbox responses, and the
  hosted-page axe result and cookie record go into the runbook. Check at recording: the sandbox
  host (`api.sandbox.airwallex.com` per the 2026 API reference), the dispute event names, the
  `duplicate_request` answer to a reused `request_id`, and whether `auto_capture` in
  `payment_method_options.card` holds for a hosted-page payment (else pass `autoCapture` in the
  redirect).
- **For TASK-501 (2026-12-02): `providerColumn()`** in `src/modules/payments/lifecycle.ts` and
  `balance.ts` maps every provider that is not `mollie` to `stripe`. With `name: "airwallex"` now in
  `PaymentProvider`, an Airwallex payment row would be written `provider = 'stripe'`: map
  `airwallex` there together with the migration that adds the value to the provider checks.
  `airwallexProviderFromEnv()` (`provider-env.ts`) is the registration seam (`null` = no step).
- **For the step-3 task (AC-7's `return_url`, AC-21):** `CreateIntentInput` (spec 013, unchanged)
  carries no locale, so the adapter sends no `return_url`. The redirect decision of §12 task 1:
  the island calls Airwallex.js `redirectToCheckout` with `successUrl` =
  `https://<host>/{locale}/checkout/return`, where the locale is known; `AIRWALLEX_CSP_ORIGINS`
  (`airwallex/version.ts`, `https://static.airwallex.com`) is what step 3 adds to its CSP.
- **Deviation recorded (AC-7):** `merchant_order_id` is the purchase id (a plan's subscription
  id), not the `FO-XXXX-XXXX` reference: since spec 013 §14 A-founder-2026-10-22 item 3 one intent
  pays one to five orders, five joined references can exceed Airwallex's 64 characters, and the
  adapter finds a duplicate create's intent by listing on it.
- **For spec 021's risk facts:** the adapter maps card brand, last four, issuer country,
  fingerprint and wallet; it does **not** map `fraud_data.risk_level`/`score` to `riskLevel`/
  `riskScore`, whose values `riskFactsFor` reads with Stripe Radar's meaning. A later task decides
  the Airwallex mapping.
- **Railway (spec 040):** the four keys join `ENV_KEYS`, so `railway:check` lists them as
  declared; set them (blank until the account exists) in each Railway environment as for the
  other optional groups.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-02, AC-5 "passes spec 013's contract suite unchanged": two cases cannot pass on
  Airwallex.** (1) `early fraud warning lookup` (added by spec 021, TASK-495, after spec 014 was
  approved): Airwallex publishes no early fraud warning API (its API reference has disputes only).
  (2) `events`: the case wants one listed event per transition, but Airwallex has no event list;
  spec 014 §5.2 itself specifies one synthetic `sync:{objectId}:{status}` event per object. The
  adapter runs every other case unchanged; for these two it returns `not_found`/`[]` and the
  synthetic events, each asserted in `tests/contract/airwallex-adapter.test.ts`, and a test fails
  if any other case is left out. Proposed answer: amend AC-5 to "every case except these two".
  To: founder / spec-writer. **Open.**

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: adapter, amounts, auth cache, status tables, webhook verify, env group committed;
  emulator and recorded shapes; contract run green except the two escalated cases; unit tests for
  amounts (1 to 10 000 000 property), status, webhook, env. PR #609. Next: founder's sandbox keys.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #609. `src/modules/payments/airwallex/` (`adapter.ts`, `amount.ts`, `auth.ts`, `schemas.ts`,
`status.ts`, `version.ts` pinning `2026-08-21`, `webhook.ts`), `src/lib/env.airwallex.ts` with the
four `AIRWALLEX_*` keys in the env contract and `.env.example`, `airwallexProviderFromEnv()`, and
spec 013's metadata builder shared (`intentMetadataFor`). Tests: contract 37
(`tests/contract/airwallex-adapter.test.ts`: 12 of spec 013's 14 contract cases, wire body,
token cache, failures, fixtures scan), unit 115 (`airwallex-amount` with the 1 to 10 000 000
round trip in three currencies, `airwallex-status`, `airwallex-webhook`, `airwallex-env`), plus
`env.test.ts`'s key count. No build: no client bundle changed. AC-9, the real recordings, the
hosted-page axe and cookie record wait on the founder's sandbox keys (carry-forward above);
AC-5's two cases are escalated.
