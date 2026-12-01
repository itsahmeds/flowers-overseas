# TASK-501 — Processor choice, binding and webhooks: migration `NNNN_payments_fallback` + down, `processorFor`, `providerFor(payment.provider)` everywhere, routed payment steps, `ProcessorChanged` and the placed-order switch, flags, the spec 013 §14 seams, `POST /api/webhooks/airwallex`, replay `--provider`, refunds and disputes, `payments.ledger_check`, the two alerts

Row: `TASKS.md` → TASK-501. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-501`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 014 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- The migration is written `NNNN_payments_fallback` in the spec; give it the next number after the last merged migration when the task starts, with its `.down.sql`; database work only on a throwaway local Postgres 16.
- **ACs owned:** AC-1, AC-2, AC-3, AC-4, AC-12 (route half), AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-27.
- **Scope (§12 tasks 2 and 3 in one PR; they share the payments seams).** Migration and down, `processorFor(destination, mode)` (only the two flags and the registered step, never a third argument, never IP), `providerFor(payment.provider)` on every later call, routed payment steps delegating to spec 013's Stripe steps, `ProcessorChanged` and the placed-order switch after the old intent is cancelled (§13 Q4), flag rows `payments.airwallex` (global, off) and `payments.fallback` (country, off); then `POST /api/webhooks/airwallex` into the shared `webhook_inbox`, `jobs:replay-webhooks --provider airwallex`, refunds and disputes through spec 013's services, `payments.ledger_check` daily for every provider, `payment.provider_unavailable` and the per-provider `webhook.silent_24h`.
- **Spec 013 §14 amendment (§13 Q10):** write the six seams as spec 013 §14 in this PR; every spec 013 AC holds unchanged with the fallback off.
- **No flag is ever flipped by code;** raising an alert changes no flag.
- Migration after spec 013's payments A7 migration and lifecycle task; the down refuses with a live Airwallex payment present (AC-27).

## Read

- `specs/014-payment-fallback.md`: `## 0. Index` first, then §2; §5.1, §5.2; §9 AC-1 to AC-4, AC-12 to AC-20, AC-27; §12; §13 Q4, Q10
- `docs/codebase-map.md`: where everything lives
- `src/modules/payments/` (`provider.ts`, `wiring.ts`, `pay-step.ts`, `webhooks.ts`, `refunds.ts`, `disputes.ts`, `monitor.ts`)
- `specs/013-payments-order-state-machine.md` §5.2 (reconcile table), AC-26, AC-40

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-02), for TASK-502 (step 3 variant):** (1) no Airwallex step is
  registered in production yet: `registerAirwallexPaymentSteps` (`airwallex/steps.ts`) is the seam,
  to be called from `wiring.ts` with `airwallexProviderFromEnv()` once the island exists; until
  then `processorFor` answers `stripe` everywhere, whatever the flags. (2) `runPay` maps
  `processor_changed` to `payments.error.methodsChanged` (key added in four catalogues) and
  `hosted` to the unavailable notice; the island must refresh step 3 on the first and redirect to
  the hosted page on the second (`PayOutcome` gains `hosted`). (3) `PayStep.tsx` renders the
  unavailable notice for an Airwallex preparation and the express area hides for it. (4)
  `methodsFor`'s processor dimension (AC-11): the Airwallex step uses the Stripe capability rows.
- **From the implementer (2026-12-02), deviation (AC-4):** the placed-order switch runs at the pay
  press (`startPayment` under the purchase, order and payment locks), not on the re-render: a page
  render (a GET, a prefetch) must not cancel a payment. Same rule otherwise: only after the old
  processor answers `canceled`.
- **From the implementer (2026-12-02), decision (no spec text):** a purchase pays one intent for
  up to five orders; it goes to Airwallex only when every destination in it answers `airwallex`
  (`processorForDestinations`), else Stripe.
- **Not yet proved here (carry to TASK-502's gates pass):** AC-13's three recorded out-of-order
  sequences, AC-14's full reconcile table and AC-17's dispute set C with Airwallex event names (the
  routing by `payment_intent.`, `payment_attempt.`, `refund.`, `payment_dispute.` is built and the
  success path is tested), AC-16's crash-recovery and AC-28 refusals with the Airwallex fake.
- **Ops (spec 019):** `alertComponents` has no `airwallex`; Airwallex alerts file under the
  `stripe` component (fingerprints carry the provider). Spec 030b balance fetches are not asked
  for Airwallex payments.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: migration `0065_payments_fallback` + down, `processor.ts` (`processorFor`,
  `providerFor`, `boundProvider`, `providerColumn` mapping `airwallex`), every lifecycle, plan,
  refund and webhook call bound to `payment.provider`, the placed-order switch in `startPayment`,
  the Airwallex route and replay `--provider`, flag registry rows. Next: routed steps and
  `ProcessorChanged`, ledger check, the two alerts, tests.
- 2026-12-02: routed steps, `ProcessorChanged`, the Airwallex step (not wired in production),
  `payments.ledger_check` (job, tick 03:00 UTC), per-processor silence, `provider_unavailable`,
  spec 013 §14 seams, tests (unit 16, integration 14 new), db-check snapshot. Finish: gates, build.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #611. Migration `0065_payments_fallback` + down (refuses with a live Airwallex row);
`processor.ts` (`processorFor`, `processorForDestinations`, `providerFor`, `boundProvider`,
`providerColumn` writing `airwallex`, the TASK-500 carry-forward); every lifecycle, plan, refund
and webhook call bound to `payment.provider`; the switch in `startPayment`; `routed-step.ts`;
`airwallex/steps.ts`; `ingestAirwallexWebhook` and `POST /api/webhooks/airwallex`; replay
`--provider`; `ledger.ts` (`payments.ledger_check`); per-processor `webhook.silent_24h`;
`availability.ts` (`payment.provider_unavailable`); two flags, two alerts with runbook rows; spec
013 §14 A-spec014. Tests: unit `payment-processor.test.ts` (16), integration
`payments-fallback.test.ts` (11) and `payments-fallback-migration.test.ts` (3); spec 013's
payments integration files and touched unit files green on the head except main's known reds
(`flags.test.ts` nine-flag list, `schema-orders-payments` 0007 mirror, `ops-registry` source
scan). One clean-env build in the slot (see the PR). Carry-forwards above go to TASK-502.
