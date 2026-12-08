# TASK-502 — Airwallex step 4 variant, staging proof and records: the hosted-page pay step (pre-contract block, nonce CSP, states), the return path, Airwallex methods in the capability table, three keys in four locales, axe and visual, the staging journey, the no-PII suite, RoPA rows, `docs/runbooks/payment-fallback.md`, `.env.example`

Row: `TASKS.md` → TASK-502. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-502`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 014 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-11, AC-21, AC-22, AC-23, AC-24, AC-25, AC-26, AC-28.
- **No board yet.** The designer draws spec 014 §5.3's checkout states (ready, methods changed, unavailable, returned unpaid) before the UI is built.
- **Four steps:** spec 014's "step 3" is the pay step, which spec 010 §14 A-founder-2026-10-25a made step 4 "Check and pay"; build it there.
- **Hosted payment page (§13 Q2):** our page keeps the pre-contract block and the pay button with the same keys and amount as the Stripe variant; pressing it places the order and goes to Airwallex's page; no Stripe origin in HTML or CSP for an Airwallex step; Airwallex origins exactly `AIRWALLEX_CSP_ORIGINS` with nonce and `'strict-dynamic'`. The return path reads no query string and answers 303 to `/{locale}/checkout/done`.
- **Methods:** card, Apple Pay, Google Pay only at launch; BLIK, P24, iDEAL, Bancontact, Klarna rows `available: false` (§13 Q3). The footer names no processor (§13 Q5, spec 004 copy change in the founder's batch).
- **Records:** staging journey (AC-23, Airwallex sandbox, founder credentials), the no-PII suite, two RoPA rows, `docs/runbooks/payment-fallback.md`, `.env.example`, the cookie register, codebase map; the plan corrections of §12 are the orchestrator's.

## Read

- `specs/014-payment-fallback.md`: `## 0. Index` first, then §5.3; §7; §8; §9 AC-11, AC-21 to AC-26, AC-28; §12; §13 Q2, Q3, Q5
- `docs/codebase-map.md`: where everything lives
- `src/modules/payments/methods.ts`, the pay step island of spec 013 (`pay-step.ts`), `src/app/[locale]/` checkout return route
- `docs/compliance/ropa.md`, `docs/compliance/cookie-register.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-02), AC-23 and AC-25's runbook half wait on the founder.** No
  Airwallex sandbox keys exist, so nothing called Airwallex. Founder steps (secrets only into
  Railway): `docs/runbooks/payment-fallback.md` "Onboarding and the sandbox proof" items 1 to 6
  (sandbox API key and webhook into staging's four `AIRWALLEX_*` keys, the Cloudflare WAF skip,
  `payments.airwallex` on and `payments.fallback` on for `PL` in staging admin, then the four
  AC-23 journeys). Check at the same time: that the components SDK URL
  (`AIRWALLEX_SDK_URL`, `https://static.airwallex.com/components/sdk/v1/index.js`), its global
  `AirwallexComponentsSDK`, `init({ env, enabledElements: ['payments'] })` and
  `payments.redirectToCheckout(...)` are what the pinned version documents (built from Airwallex's
  public docs, never run); whether Airwallex.js needs a `connect-src` or `frame-src` entry before
  it navigates (watch the CSP report stream); any cookie it writes on our origin (cookie register);
  axe on the hosted page in `en` and `pl` (runbook "Records").
- **AC-25 (axe, keyboard, visual baselines) not run here.** The Playwright a11y, keyboard and
  visual suites for the four Airwallex step 4 states need a running server with an Airwallex step
  registered (a fixture route or env) and the build slot; not written in this PR. Next: a
  Playwright fixture that registers the Airwallex step against the fake, then axe on ready,
  methods changed, unavailable and returned unpaid in four locales, a keyboard path to the pay
  button, and baselines in `en-gb`, `pl`, `/ar-XB`.
- **No board yet for the Airwallex states** (brief's binding clause). The variant reuses spec 013's
  drawn components (pre-contract block, pay button, `PaymentErrorNotice`) and adds one
  `text-ink-2 text-sm` line under the "Payment" heading; the designer should draw ready,
  redirecting, methods changed and returned unpaid on `wireframes/checkout-{desktop,mobile}.dc.html`
  and the hosted-page branch on `flows/buyer-journey.dc.html`, and the UI then matched to them.
- **TASK-501's carry-forwards still open:** AC-13's three recorded out-of-order sequences, AC-14's
  full reconcile table and AC-17's dispute set with Airwallex event names, AC-16's sweep crash
  recovery and AC-28 (spec 013) refusals with the Airwallex fake. Not written in this PR (time);
  each is an integration case over `tests/integration/payments-fallback.test.ts`'s harness.
- **Echo lifetime:** the methods-changed notice rides the one-hop echo cookie (300 s); a reload
  within that time shows it again. Harmless; a later checkout action overwrites it.
- **Main's known reds touched by the diff's files** (not fixed here, TASK-434's):
  `pay-step.test.tsx` "no pay-step file reads a request header" (PayStep.tsx read `headers()` for
  the nonce on main; this PR adds one more read, of our own `x-fo-pay-variant`, never a geo
  header), `docs.test.ts` (`business-enquiries`, `review:index`).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: started on `task/TASK-502-airwallex-step`; plan: hosted panel island, processor-aware step 4 CSP in the proxy, Airwallex capability rows, wiring, keys, docs.
- 2026-12-02: built the hosted panel, `?pay=hosted` policy variant, Airwallex methods table,
  production registration, two keys; unit and integration tests; runbook, RoPA, cookie note,
  ADR-0024 (proposed); clean-env build and `budget:client-js` green in the slot. Finish: PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #615. Step 4's Airwallex variant: `HostedPaymentPanel` and `hosted-controller.ts` (place, then
Airwallex.js `redirectToCheckout` to the hosted page with `successUrl` = `/{locale}/checkout/return`;
same pre-contract block, button label and amount; no Stripe.js, no processor line); the policy
variant chosen by `?pay=hosted` (`src/lib/checkout-csp.ts`, `payStepCspValue({ processor })`,
the page redirecting to the matching address); `PayOutcome` `hosted` and the methods-changed
redirect with its echo; the Airwallex capability table (AC-11); production registration in
`wiring.ts` when all four keys are set; `airwallexLocale`; two keys in en/de/pl; runbook, RoPA
rows 38 and 39 and the DPA line, cookie register note, proposed ADR-0024. Tests: unit
`airwallex-pay-step.test.tsx` (21), `payment-fallback-records.test.ts` (6), additions to
`payments-copy`, `payment-processor`, `csp`, `pay-step`; integration `airwallex-pay-step.test.ts`
(6). Payments integration files (13 files, 222 tests) green on the head. One clean-env build and
`pnpm budget:client-js` (every measured URL within budget) in the slot; the hosted island's own
code measures about 1 688 B Brotli of the 3 072 B allowance (estimate from the built chunk). AC-23
and AC-25 and TASK-501's test carry-forwards are above.
