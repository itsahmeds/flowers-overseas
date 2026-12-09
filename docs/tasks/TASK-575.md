# TASK-575 — Order-integrity scan (spec 002 AC-36): the 25 test fixture lines TASK-544 listed that write orders, prices, contracts or events outside their legal path, rebuilt through the legal path file by file; `support/scratch-db.ts` `withoutTriggers` retired once no test uses it

Row: `TASKS.md` → TASK-575. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-575`; keep it current by editing this file, not the row.

## Binding

Rebuild each fixture line in TASK-544's Carry-forwards (order-integrity, 25 lines) through its legal path (orderService.transition, admin context writes, real payment rows, an injected clock instead of backdated UPDATEs), file by file on a scratch Postgres 16, until `tests/unit/order-integrity.test.ts` passes; then remove `withoutTriggers` from `tests/support/scratch-db.ts` if nothing uses it. Never weaken the scan or add exemptions. Product code changes only where a legal path is missing: escalate those. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, the task is already done (orchestrator, open):** TASK-546 (PR #667, merged
  2026-12-08 05:39) shipped this exact scope: all 25 lines of TASK-544's carry-forward rebuilt
  through legal paths (admin context, `reinserted()`, INSERT with the value, supersede,
  `walkOrderTo(..., occurredAt)`, real payment rows, reorder so no immutable row is deleted;
  `routing-no-partner` T-12 by ruling (b)), and `withoutTriggers` deleted from
  `tests/integration/support/scratch-db.ts`. Checked on `origin/main` 4a4de4058:
  `tests/unit/order-integrity.test.ts` 37/37 pass; `grep -rn "withoutTriggers\|replication_role"
  tests src scripts db` finds only the scan's own self-test line; no DISABLE, DROP or
  CREATE OR REPLACE TRIGGER under `tests/` outside rollback-text assertions. Nothing left to
  build; no code changed. Ask: close TASK-575 as a duplicate of TASK-546.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: worktree on `origin/main` 4a4de4058; scan already green (37/37), `withoutTriggers`
  already gone (TASK-546, PR #667). No fixture to rebuild; escalated as a duplicate, row `blocked`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

Nothing to ship: TASK-546 (PR #667, merged 2026-12-08) already rebuilt all 25 of 25 lines and
retired `withoutTriggers`. On `origin/main` 4a4de4058 `tests/unit/order-integrity.test.ts` passes
37/37 before any change of this task. This branch carries only the brief and the `TASKS.md` row
(`blocked`, duplicate). No scratch Postgres was started (no fixture changed), no build, no product
code. Carry-forwards: none.
