# TASK-550 — Three tests that disagree with their specs: `catalog-cms` T-19 follows spec 003 A-orchestrator-2026-12-08a's en money format; `seed-copy` follows spec 003 A-founder-2026-10-31a clause 2's delegated wording; `admin-scans` AC-7 accepts delegated approvals through the shared helper

Row: `TASKS.md` → TASK-550. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-550`; keep it current by editing this file, not the row.

## Binding

TASK-549 stopped four checks as wrong against their specs (`docs/tasks/TASK-549.md` Escalations). Orchestrator ruling under the founder's 2026-10-31 delegation for three of them: the spec wins, so change the test, never the code. (1) `catalog-cms` T-19 asserts the en money text spec 003 A-orchestrator-2026-12-08a sets (currency code or sign first, as `formatMoney` renders it). (2) `seed-copy` asserts the delegated approval wording spec 003 A-founder-2026-10-31a clause 2 sets. (3) `admin-scans` AC-7 accepts delegated approvals through `unreviewedOrDelegated` in `tests/unit/support/approval.ts`, as its sibling tests do. Each changed assertion still checks one exact value, and fails with its subject removed. Out of scope: `admin-scans` AC-6 (whether staff cookies appear on the public cookie page; founder and lawyer). Work order `.claude/state/wo-1208.md`.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
