# TASK-546 — `order-integrity` (spec 002 AC-36) last 25 lines: rebuild each test fixture that writes orders or guarded rows directly through a legal path (`insertPlacedOrder`, admin context, `orderService.transition`), file by file on a scratch PG16, per TASK-544's carry-forward list

Row: `TASKS.md` → TASK-546. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-546`; keep it current by editing this file, not the row.

## Binding

`order-integrity` (spec 002 AC-36) still flags 25 lines after TASK-544 (PR 663). `docs/tasks/TASK-544.md` carry-forwards list each file and line with the legal path to use. Rebuild each fixture through that path, file by file, running each integration file on a scratch PG16 before and after. Tests only; production code changes need the orchestrator first. Order status changes only via `orderService.transition`. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, `routing-no-partner:392` needs an event clock (orchestrator, open):** T-12 moves
  the router's `order.no_partner_available` event to a wall-clock instant (DST nights, 11:00 and
  14:00 Warsaw), and `readExhaustion` reads `max(occurred_at)`. `order_event` is append-only and
  `writeEvent` stamps the database's `now()`, so no test-only write can move it. Choose:
  (a) production: `transitionWith`/`writeEvent` take an optional `occurredAt` from the routing deps
  clock (`deps.now()`), so `routeOrder` writes the exhaustion at the injected instant; or (b) test
  only: T-12 exhausts through the fixture `applyTransition(..., occurredAt)` instead of
  `routeOrder` (T-11 still proves the router's exhaustion), dropping the two `routeOrder →
  exhausted` setup assertions inside T-12. **Answer: orchestrator, 2026-12-08: (b).** Done: T-12
  exhausts through `applyTransition(..., occurredAt)`; the router check in `exhaustedOrder` went
  with the two, since it fed the moved event. T-13's router exhaustion is unchanged.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: scratch PG16 baseline (19 files): all green except `catalog-cms` T-19 (ICU "PLN 229.00")
  and `seed-insert-only` AC-13 (attestation ledger), both red on main and untouched here.
- 2026-12-08: `business-enquiry`, `catalog-db-providers`, `catalogue-cms-schema`,
  `catalogue-import-apply` rebuilt (re-insert with `updated_at`, closed price row INSERT, admin
  context + signed agreement, seed plan raised instead of DB drift, supersede); green on PG16.
- 2026-12-08: `finance-balance-030b`, `florist-access`, `occasion-reminders`, both
  `partners-contract*-030b`, `payouts-admin-read`, `risk-prepay` rebuilt; green on PG16.
- 2026-12-08: every `withoutTriggers` caller moved (`admin-coverage`, `country-go-live`, `catalog-cms`,
  `capacity-jobs`, `catalogue-import`, `seed-insert-only`, `catalogue-*`); helper deleted. Scan 25 to 1.
- 2026-12-08: ruling (b) applied to `routing-no-partner` T-12; scan 1 to 0, unit `order-integrity` green.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #667, tests only (no `src/`, no migration, no build needed). `order-integrity` AC-36 scan: 25
lines to 0 (`routing-no-partner` by ruling (b), above). Legal paths: admin context
(`asAdminFixture`) for status flips; `reinserted()` (delete and insert, every guard on) for
`updated_at`/`uploaded_at`; INSERT with the value (`offboarded_at`, `first_active_at`, closed price
rows, `insertPlacedOrder({ localeCode })`); supersede for live prices; the attestation switch for
approved photos (`approvedProductPhoto`); `walkOrderTo(..., occurredAt)` for delivered orders; real
payment/order rows for a refund; reordering so an immutable row is never deleted. `withoutTriggers`
is deleted. One fixture change of shape: `admin-coverage`'s florist covering PL and DE (a state
`partner_coverage_country_check` refuses) is two florists, one per country, with the same mappings.
Scratch PG16, 18 touched integration files: 247 pass, 2 fail, both red on main before the change
(`catalog-cms` T-19 ICU "PLN 229.00", `seed-insert-only` AC-13 attestation ledger). Gates: typecheck
0, lint 0, format:check 0, i18n:check 0, check:no-db 0, codebase:map --check 0.
