# TASK-362 — Spec 020a buyer-cancel wording and records: "You cancelled this order" for an admin cancel with `buyer_cancel` on the confirmation, the tracking page and B5 (request 3 on specs 013, 016, 018), `docs/runbooks/admin.md` four sections, the `admin_order_action` RoPA record, the codebase map

Row: `TASKS.md` → TASK-362. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-362`; keep it current by editing this file, not the row.

## Binding

Planned 2026-10-22 by `/plan-tasks` (b) (work order `wo-1022-common.md`). Size S. Merges after: TASK-358, TASK-263, TASK-333, TASK-339.
- Spec 020a §2.6, §2.7, §12 request 3 and task 6, §13 Q1 (approved default). Owns AC-29 and AC-33. The wording selector lives where each owner put it: spec 013's confirmation (TASK-263), spec 016's B5 (TASK-333), spec 018's tracking (TASK-339).
- **Class:** self-review (no checker agents; founder 2026-10-22). You are the reviewer and the breaker: put `## Self-review` in the PR (every AC with file:line and its test; the mutation and red run for each AC assertion; the awkward cases below with each result; carry-forwards) before `gh pr ready`.
- **Awkward cases you run yourself:** admin cancels with `buyer_cancel`, `no_partner` and `other` in `en-gb` and `pl`, on the confirmation, tracking and B5; a buyer's own cancel (unchanged); `relayMatches` over every render.
- **Founder rulings bind every buyer line** (specs 013, 016, 018 §14): every payment is captured at placement; no buyer surface, email, PDF or copy key says or implies partners, a florist accepting, offers, re-routing or a held card (`RELAY_PATTERNS`, `RELAY_EXEMPT`, `relayMatches` in `src/config/honesty.ts`: use them, keep no list of your own); no refund or failure wording after payment except the cancellation and refund messages; no em dash in any copy.
- Order status only through spec 010's `orderService.transition` / `appendEvent` (ADR-0009); money as integer minor units with a currency; Zod at every boundary; no PII, token or address in logs, URLs, Sentry or analytics.
- Integration tests run on a throwaway local PG16 (`@embedded-postgres/darwin-arm64`, your own scratch subfolder, stopped by PID); never `.env.local`'s `DATABASE_URL*`. Vitest with `--maxWorkers=2`, only the files your diff touches; read `uptime` first.

## Read

- `specs/020a-admin-order-actions.md` §2.6, §2.7, §12, §13 Q1, AC-29, AC-33
- `docs/tasks/TASK-263.md`, `TASK-333.md`, `TASK-339.md`
- `docs/codebase-map.md` (where everything lives); `.claude/state/wo-1022-common.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

_None yet._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-10-24, backend implementer (feature PR 398) to the orchestrator: the wording selectors live in TASK-263 (confirmation), TASK-333 (B5) and TASK-339 (tracking), none built, and the admin cancel path needs TASK-258. Not started. `open`.
- 2026-12-09, answered by the build: TASK-258, 261, 263, 327 to 333 and 339 are merged, and the selector already sits in one place, `cancelledByOf` (`src/modules/orders/tracking-view.ts`), read by the confirmation (`src/modules/payments/confirmation.ts`), the tracking view and B5 (`buyer-facts.ts`). Closed.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: no source change needed (request 3 is live in `cancelledByOf`); T-30 added to `tests/integration/admin-order-buyer-renders.test.ts` (confirmation, tracking, B5; three admin reasons and the buyer's own cancel; en-gb and pl), green, two mutations red. Pushed `e2d70ef42`, draft PR 703.
- 2026-12-09: runbook four sections + common rules, RoPA row 56, `tests/unit/admin-order-actions-records.test.ts` (T-34), map regenerated. Gates: typecheck 0, lint 0, format:check 0, i18n:check 0, check:no-db 0, codebase:map --check 0; T-30 suite 4/4, T-34 7/7. PR 703 ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 703. AC-29: no source change; spec 020a §12 request 3 was already built into `cancelledByOf` (`src/modules/orders/tracking-view.ts:129`), which the confirmation (`src/modules/payments/confirmation.ts:145`), the tracking view and B5 (`buyer-facts.ts:525`, `buyer.ts:907`) all read. Proof is T-30 in `tests/integration/admin-order-buyer-renders.test.ts:507`, one integration case that renders the real confirmation page (`paymentConfirmationRenderer` over `getPaymentConfirmations`), the tracking page and B5 after an admin cancel with `buyer_cancel`, `no_partner` and `other`, plus the buyer's own cancel, in en-gb and pl. Each surface is checked for its one sentence, checked against the other, and run through `relayMatches`. Two mutations of `cancelledByOf` turned it red. AC-33: `docs/runbooks/admin.md` has a common-rules section and the four sections, and `docs/compliance/ropa.md` has row 56 with 3 years, matching migration 0031's `retention_policy`. T-34 is `tests/unit/admin-order-actions-records.test.ts` (7 cases; renaming a heading and changing the retention both turned it red). The codebase map was regenerated. No new copy keys, no migration, no build (docs and tests only).

Carry-forward (not this task's scope): main's `db/migrations/0069_account_link_switch.sql` (TASK-555) ends in `SET LOCAL ROLE app_owner` with no `RESET ROLE`, so a fresh `db:migrate` fails at `schema_migrations` ("permission denied"). That fails every integration suite on a clean database, including main's CI. I ran mine locally with `app_owner` given default privileges in the scratch cluster's `template1` only. The fix is one line, owned by TASK-555 or a new bug row.
