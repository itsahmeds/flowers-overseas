# TASK-336 — Spec 016 end to end (task 5): in a PR environment with the capturing mailer and the app clock pinned to 10:00 Warsaw on 2026-10-16, a `test` order to Warsaw times out at florist one, florist two opens it through the one-tap link, accepts, dispatches and delivers with a photo; the exact 12-event sequence, one capture at placement, florist emails in `pl`, zero manual DB edits

Row: `TASKS.md` → TASK-336. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-336`; keep it current by editing this file, not the row.

## Binding

Planned 2026-10-22 by `/plan-tasks` (work order `wo-1022-common.md`). Merges after: TASK-328, TASK-330, TASK-331, TASK-332, TASK-259, TASK-262, TASK-263.
- Spec 016 §12 task 5; §9 AC-34; §10 T-34.
- The sequence: `order.placed`, `order.captured`, `order.routed`, `assignment.offered`, `assignment.timed_out`, `assignment.offered`, `assignment.accepted`, `order.captured`, `order.in_production`, `order.out_for_delivery`, `order.delivered`, `order.photo_uploaded`; `demoRoute` spy uncalled; capture events by `system:payments`; one capture call at placement, none at acceptance; no buyer email (`test`).
- Mutation to show: pin the clock to 05:00 and the sequence loses `order.in_production` at acceptance.
- **Escalation, not invented here:** if the PR environment cannot use the fake provider for the pay step, stop and report; do not wait for Stripe keys silently.
- **ACs owned:** AC-34 (T-34).
- **Class:** self-review (no checker agents; founder 2026-10-22). You are the reviewer and the breaker: put `## Self-review` in the PR (every AC with file:line and its test; the mutation and red run for each AC assertion; the awkward cases below with each result; carry-forwards) before `gh pr ready`.
- **Awkward cases you run yourself (the breaker's list for this row):** clock pinned 05:00 vs 10:00; the one-tap link opened twice (second shows the expired page); the florist dispatching before 06:00 local on the delivery date (TASK-259's early dispatch). Mutate each AC's subject and watch its case go red before you claim it.
- **Founder rulings bind every line** (spec 016 and 018 §14): every payment is captured at placement; no buyer surface, email, PDF or copy key says or implies partners, a florist accepting, offers, re-routing or a held card (`RELAY_PATTERNS`, `RELAY_EXEMPT`, `relayMatches` in `src/config/honesty.ts`: use them, keep no list of your own); no refund or failure wording after payment except the cancellation and refund messages; no em dash in any copy.
- Order status only through spec 010's `orderService.transition` / `appendEvent` (ADR-0009); money as integer minor units with a currency; Zod at every boundary; no PII, token or address in logs, URLs, Sentry or analytics.
- Integration tests run on a throwaway local PG16 (`@embedded-postgres/darwin-arm64`, your own scratch subfolder, stopped by PID); never `.env.local`'s `DATABASE_URL*`. Vitest with `--maxWorkers=2`, only the files your diff touches; read `uptime` first.

## Read

- specs/016: §9 AC-34, §10 T-34, §12
- `docs/tasks/TASK-259.md`, `TASK-262.md`, `TASK-263.md`
- `docs/runbooks/visual-baselines.md`, the build-slot rules in `CLAUDE.md`
- `docs/codebase-map.md` (where everything lives); `.claude/state/wo-1022-common.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-09 (implementer, ruling (b)): the browser half of T-34 (a served app, the one-tap link
  in a real browser, Stripe test mode) moves to **TASK-266**. It needs Stripe test keys and a PR
  environment (TASK-256).
- 2026-12-09 (implementer): **the brief's mutation is unsound for a same-day order.** With the
  clock pinned to 05:00 the journey stays green. Spec 016 §5.2 rule 1 holds a night order's first
  offer until 07:30, so on a forward-moving clock every acceptance of a same-day order comes after
  the 06:00 production start. Two mutations on the same subject go red instead (see Result). T-34's
  mutation text in spec 016 §10 should be amended to one of them.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-09, to the orchestrator (founder decision if it changes T-34's layer), **open**. The
  brief's own stop clause fired: the local, database-backed `next start` the 2026-12-09 ruling
  names cannot use the fake provider for the pay step, and it has no harness clock. Evidence on
  `origin/main` (befdf18d1):
  1. **No fake pay step in a served app.** `ensureStripePaymentSteps()`
     (`src/modules/payments/wiring.ts:79`) registers the `test` step over `createStripeProvider`
     only, and only when both Stripe keys are set; `FakePaymentProvider`
     (`src/modules/payments/fake/index.ts`) is imported by tests alone, never by `src/app` or the
     jobs. The adapter's host is the constant `STRIPE_API_BASE = "https://api.stripe.com/v1"`
     (`src/modules/payments/stripe/version.ts:14`), so a placeholder `sk_test_` key sends the
     intent to Stripe and fails. A `test` order cannot be placed on the served app without Stripe
     test keys (TASK-256, founder action).
  2. **No app clock the harness can pin.** Every `now` seam defaults to `new Date()` (e.g.
     `src/modules/orders/routing/route.ts:122`, `src/modules/payments/production.ts:187`,
     `src/modules/orders/florist-actions/commands.ts:351`); no env key or internal route sets it,
     and pg-boss and SQL `now()` read the database clock. With the wall clock at 2026-12-09, the
     checkout refuses 2026-10-16 as a delivery date, the 10:00 vs 05:00 mutation cannot be shown,
     and offer one's timeout needs the clock to move 60 minutes inside the run.
  3. The capturing mailer is per-process memory (`src/modules/notifications/mailer.ts:10`); this is
     workable (the outbox and jobs run in the web process through `POST /api/internal/jobs/tick`),
     so it is not a blocker on its own.

  **Options.** (a) A new task (spec amendment to 013 §12 "Environments" and 016 AC-34) adds two
  test-only seams, each refused in `staging` and `production` by `env.schema.ts`: `PAYMENT_PROVIDER=fake`
  (the `test` step over a provider whose state survives across requests, a card path with no
  Stripe.js, and a secret-gated read of its call log for the capture spy), and a harness clock
  (`APP_CLOCK` plus a secret-gated route to set and advance it, threaded through every `now` the
  journey touches, the job scheduler included); TASK-336 then runs on them. (b) Re-layer T-34 now
  as an in-process journey (Vitest on a scratch PG16: `FakePaymentProvider` spy, injected clock at
  10:00 and 05:00, capturing mailer, `demoRoute` spy, the real outbox dispatcher and job handlers,
  florist two's one-tap token verified through the sign-in core), keeping the browser run for
  TASK-266 on Stripe test keys. (c) Wait for TASK-256's keys and a PR environment.
  **Answer (orchestrator, under the founder's delegation, 2026-12-09): option (b).** T-34's layer
  moves from e2e to integration by this ruling: the journey runs in process on a scratch PG16
  with the fake provider and an injected clock in the test only, and no test seam is added to the
  served app. The browser run is carried forward to TASK-266 (Stripe test keys).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: read the brief, spec 016 AC-34/T-34/§12, the e2e harness (`playwright.config.ts`,
  `ci.yml` e2e job, `serve.sh`, `tests/support/checkout-e2e.ts`) and the payment wiring; the
  stop clause fired (see Escalations). No code written; row `blocked`. Next: the option chosen.
- 2026-12-09: ruling (b). `tests/integration/order-to-florist-journey.test.ts` written and green
  on a scratch PG16 (two cases); mutations run; row `in_review`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 725. One integration file, `tests/integration/order-to-florist-journey.test.ts`, with two
cases on a scratch PG16 (embedded Postgres 16 in the agent's scratchpad, stopped by PID).
T-34's layer is integration by the 2026-12-09 ruling, and the browser run is carried forward to
TASK-266.

- **T-34 (AC-34).** The clock is pinned to 10:00 Warsaw on 2026-10-16, the delivery date, and
  only moves forward. Each routing job fires at its due instant.
  - The real services run end to end: `orderService.placePurchase`, spec 013's lifecycle on
    `FakePaymentProvider`, the outbox dispatcher with the production `routing` handler (behind
    spec 021's gate), `payments` and `notifications` handlers, and the routing jobs. The worker's
    florist templates are rendered.
  - Florist one times out. Florist two signs in through the one-tap link via the sign-in core, then
    accepts, dispatches, and delivers with a photo.
  - What it asserts:
    - the event log equals the 12-entry fixture by type and actor;
    - rows 14 and 16 share one transaction;
    - one `createIntent` was made, no `capture` ever, and no provider call from acceptance on;
    - the payment is `captured`;
    - `demoRoute` (a spy) and the demo effect were never called;
    - no buyer message was captured;
    - every florist email is `lang="pl"`;
    - florist one got V1, V2, V4 and florist two got V1, V3;
    - the link opened twice lands on the expired page;
    - no routing alert was raised.
- **Early dispatch (TASK-259).** Accepted the day before, dispatched at 05:30 on the day:
  `order.in_production` is written by `system:payments.production_start` in the transaction of
  `order.out_for_delivery`.
- **Mutations.** Pin at 05:00 (the brief's mutation): green, see Carry-forwards. Pin one day
  earlier (10:00 on 10-15): red, `ORDER_STATE_CHANGED` at dispatch because acceptance wrote no
  row 16. Forcing `due` false in `src/modules/payments/acceptance.ts` (row 16 never written at
  acceptance): red on the sequence, where `order.in_production` became
  `system:payments.production_start`. Both mutations were reverted.
- **Gates.** `typecheck` 0, `eslint` on the file 0, `format:check` 0, `i18n:check` 0,
  `check:no-db` 0, `codebase:map --check` 0 after regenerating. The file's own run: 2 passed.
  No build slot was taken; this layer needs no build.
