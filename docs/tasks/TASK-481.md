# TASK-481 — Monthly flowers core: migration `NNNN_subscriptions` + guarded down, `subscriptionService` and its transitions, `planSchedule`, `isStandardDate`, `holidayCoverageUntil`, `planPriceProjection`, the payment subject and reconcile, the `subscription.materialise` job, plan refunds, the plan `purchase` event, retention, and the spec 005/009/010/013/016 seams §12 lists

Row: `TASKS.md` → TASK-481. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-481`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 049 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- The migration is written `NNNN_subscriptions` in the spec; give it the next number after the last merged migration when the task starts, with its `.down.sql`; database work only on a throwaway local Postgres 16.
- **ACs owned:** AC-5, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-16, AC-17, AC-18, AC-19, AC-25, AC-26, AC-27, AC-28.
- **Scope (§12 tasks 1 and 2, one agent: they share the service).** Migration, `subscriptionService` and `subscription_transition`, `planSchedule` (pure, `modules/geo`), `isStandardDate`, `holidayCoverageUntil`, `planPriceProjection` (`modules/catalog`), then the payment subject and reconcile, `subscription.materialise`, refunds and the plan `purchase` event.
- **Prepaid only:** one PaymentIntent for `subscription.total_minor`, automatic capture, `metadata.subject = 'subscription'`, never `setup_future_usage` or `off_session` (§13 Q1; founder 2026-10-14 "charge at once, never hold cards").
- **Each delivery is an order** through `orderService.place()` with `funding = 'subscription'` and `transition('order.captured', 'system:subscription.materialise', ...)`; idempotent (`subscription_delivery.order_id UNIQUE`, `FOR UPDATE SKIP LOCKED`); inserting a `payment` for a plan order raises `PAYMENT_FOR_PLAN_ORDER`. Lead 7 days, earliest first date 2 days, 14-day gap rule (§13 Q9, Q10, Q16).
- **Refunds** through spec 013's refund service and `cancelOrder`; refunded total never above captured; a delivery refunded at most once.
- **Requested amendments approved with the spec (§12):** spec 005 (`planPriceProjection`), 009 (`isStandardDate`, `planSchedule`, `holidayCoverageUntil`), 010 (draft `kind`, `funding` on `place`, `order.captured` v2), 013 (`PaymentSubject`, `payment.subscription_id`, reconcile, refunds against the plan payment), 016 (B1 skipped for plan orders). Write their seams here.
- **Migration** after spec 013's payments A7 migration; the down raises `SUBSCRIPTION_ROLLBACK_LIVE` with a `live` plan present. Flags `subscriptions.open` (per country, off) and `subscriptions.materialise` (global, on).
- Built after the first live paid order; the production flag waits for the accountant's and lawyer's sign-off (§12). Stripe calls run on `FakePaymentProvider` and MSW until the founder's Stripe account exists.

## Read

- `specs/049-gift-subscriptions.md`: `## 0. Index` first, then §2 "What is sold" to "Cancelling"; §5.1, §5.2; §8; §9 AC-5, AC-9 to AC-19, AC-25 to AC-28; §12; §13
- `docs/codebase-map.md`: where everything lives
- `docs/design/flows/monthly-flowers.dc.html`
- `src/modules/payments/` (`lifecycle.ts`, `refunds.ts`, `webhooks.ts`), `src/modules/orders/` (place, transition, outbox), spec 009's delivery window in `src/modules/geo`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the finisher (2026-12-01), left open on purpose:**
  - **S1, S2, S3 are not queued yet (AC-11, AC-16, AC-17 "queues ... once").** The triggers exist and are written once each (`subscription.paid`, `delivery.rescheduled`, `subscription.cancelled` in `subscription_event`), but the `outbox` row needs an `order_event` (`outbox.event_id`), so the plan emails need their own queue. They belong with the templates in TASK-483 (AC-23); B1 is already skipped for plan-funded orders here (`src/modules/notifications/pipeline.ts:388`).
  - **AC-15 is proved to the hand-off only:** the materialised order's `order.captured` writes the same `routing` outbox delivery a paid order's does (`tests/integration/subscriptions.test.ts:541`). A run through the real dispatcher with spec 016's router fakes (T-15) is not written.
  - **The web process must load `@/modules/subscriptions`** before it reconciles a plan payment (the pay step's return route, TASK-482): the plan handler registers on import (`onPlanPaymentCaptured`). The worker loads it in `src/jobs/handlers.ts`. Without it reconcile alerts `payment.unmatched_plan` and waits, and the webhook later settles it.
  - **A dispute on a plan's payment** is recorded and alerted but moves no order (`src/modules/payments/disputes.ts`); the founder handles it by hand until a spec says what a plan chargeback does to its deliveries.
  - **Admin partial refunds** (`refund()`) find no payment for a plan-funded order (the join is on the purchase); a plan delivery is refunded through `cancelDelivery` only. TASK-483's admin actions use that.
  - **Not this task's, seen while running neighbouring suites on a scratch PG16:** `payments-a7.test.ts` expects 9 status-preserving events and the code has 11; `payments-lifecycle.test.ts` "with no routing handler ... outbox.dead" sees two dead deliveries (the stand-in `invoices` handler is dead too). Neither file nor its subject is touched here; not checked against `main` separately. `retention-sweep.test.ts` also lacked TASK-395's three waitlist rows: added with this task's two.
  - **`docs/runbooks/monthly-flowers.md`** (spec 049 §12 "Docs") is not written: it describes the flip, moving a date and the admin cancel, which land with TASK-482 and TASK-483.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-01, AC-25 (the plan's one `purchase`), to the orchestrator: open.** The "none for any plan-funded order" half is built (`src/modules/analytics/outbox/handler.ts:279`). The "one per plan at `subscription.paid`" half cannot be recorded without a schema change spec 049 §5.1 does not list: `analytics_dispatch.order_id` is `NOT NULL` with a foreign key to `"order"` and `event_id` references `order_event`, and the plan has no GA4 context (client id, consent, transaction id) until TASK-482's checkout stores one for a subscription draft. Question: may TASK-482 (or a small follow-up) add `analytics_dispatch.subscription_id` and a plan analytics context, with a spec 049 amendment?

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-11-28 19:20: `src/config/plans.ts`, `planSchedule` / `isStandardDate` / `holidayCoverageUntil` in `src/modules/geo/delivery/plan-schedule.ts` (calendar's `closedReasonFor` split out of `reasonFor`), unit test green. Next: migration 0052.
- 2026-11-28 (first builder, stopped): migration 0052, `planPriceProjection`, plan payment subject, reconcile and refunds; service, materialise, cancel and lifecycle left uncommitted.
- 2026-12-01 03:00: finisher. Committed the builder's module (dropped its local 0051 placeholder), merged `origin/main`. Added the three jobs, the two flags and admin texts, retention, the B1 and GA4 skips, the unpaid plan's intent cancel; fixed the admin refund's payment parse (`subscription_id` was not selected) and plan disputes.
- 2026-12-01 03:30: integration suite (16 cases) green on a scratch PG16; round-trip and retention census and the db:check snapshot updated; RoPA row 32. A local, uncommitted `0051_placeholder` is needed for `db:check` until TASK-396's 0051 merges.

## Result

PR 566. Migration `0052_subscriptions` (+ guarded down, RLS on the four tables, `db/rls.ts`, Drizzle mirror, db:check snapshot), the `subscriptions` module (service and plan machine, placement, materialisation with the destination-zone lead and the date re-check, cancel and refunds, lifecycle), `planSchedule` / `isStandardDate` / `holidayCoverageUntil` in `modules/geo`, `planPriceProjection` in `modules/catalog`, spec 013's plan payment subject, reconcile, refunds and the unpaid plan's intent cancel, `order.captured` v2 and `funding` on `place`, the three jobs on the minute tick, the two flags with their admin texts, the two retention handlers, B1 and the GA4 `purchase` skipped for plan-funded orders, and RoPA row 32. Tests: unit `plan-schedule` (AC-5), `plan-price`, `subscriptions-payment` (AC-10 intent and grep gate, AC-28), plus the job, flag and payments barrel lists; integration `tests/integration/subscriptions.test.ts`, 16 cases on a scratch PG16 (AC-9, AC-11 to AC-14, AC-16 to AC-19, AC-26, AC-27, expire and complete), and the round-trip and retention census updated. Open: AC-25's plan `purchase` (escalated), S1 to S3 queueing and the T-15 dispatcher run (carry-forwards, TASK-483). Founder steps: none for this PR; the plan product's Stripe account and keys are the ones spec 013 already waits for. The production flag `subscriptions.open` stays off until the accountant's prepaid-plan VAT sign-off and the lawyer's plan sections of the terms (spec 049 §12).
