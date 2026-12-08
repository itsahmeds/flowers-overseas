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

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: scratch PG16 baseline (19 files): all green except `catalog-cms` T-19 (ICU "PLN 229.00")
  and `seed-insert-only` AC-13 (attestation ledger), both red on main and untouched here.
- 2026-12-08: `business-enquiry`, `catalog-db-providers`, `catalogue-cms-schema`,
  `catalogue-import-apply` rebuilt (re-insert with `updated_at`, closed price row INSERT, admin
  context + signed agreement, seed plan raised instead of DB drift, supersede); green on PG16.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
