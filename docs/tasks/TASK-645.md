# TASK-645 — Integration migrate round trips fit their walk on the CI runner

Row: `TASKS.md` → TASK-645. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-645`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### INT-3: `referrals-credit-cap` "refuses over a stored 9 000 ... then migrate, rollback, migrate" times out at 5 s on the CI runner
- Run 48658066370 (TASK-640 head, docs only): past its 5000 ms limit; passed on 48651012368 from the same base. Same slow-runner class as INT-2 (TASK-641): a migrate-rollback-migrate walk on Vitest's default. Give it a budget that fits its walk, keeping what it proves; sweep the integration logs for any other migrate round trip on the default limit.
- Found by: TASK-640.

Tests only; a real fault becomes a finding, not a quiet fix.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/integration/*.test.ts, `docs/tasks/TASK-645.md`, the TASK-645 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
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

- 2026-12-11: re-proved on CI logs: run 48658066370 `referrals-credit-cap` "refuses over a stored 9 000 ... migrate, rollback, migrate" failed at 5002 ms; 1148 to 1676 ms on the six other runs read (48651012368, 48667773229, 48668365118, 48669790604, 48676483953, 48677522775). Swept the 7 logs plus a TypeScript AST scan of `tests/integration/*.test.ts` for cases that run the real migration runner with no timeout option: 14 cases in 12 files, all given `{ timeout: MIGRATE_WALK_TIMEOUT_MS }` (120 s) with the reason above the constant. Next: CI on the head.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #877, tests only. The finding is real: `referrals-credit-cap` "refuses over a stored 9 000 and changes nothing, then migrate, rollback, migrate" failed at 5002 ms on run 48658066370 and took 1148 to 1676 ms on the six other runs read, so the time is the queue for the runner lock behind another file's migrate, not the walk. The sweep (seven runs' integration logs plus an AST scan of `tests/integration/*.test.ts` for cases that run the real migration runner with no timeout option) found 14 such cases in 12 files; the slowest green one is `routing-notifications-migration` T-49 at 3283 ms, then `buyer-providers-migration` AC-71 at 3069 ms. Each now carries `{ timeout: MIGRATE_WALK_TIMEOUT_MS }`, 120 s, the runner's own limit for one child process (`support/scratch-db.ts`), with the reason documented above the constant; this follows TASK-641 (PR #863) and the existing `MIGRATION_ROUND_TRIP_MS = 120_000` in `checkout-draft-lines-migration` and `purchase-migration`. No assertion changed (`git diff -w` shows only the option, the constant and Prettier's re-wrap). Red before: run 48658066370. Green after: the CI integration job on the PR head, run id in the PR description. Nothing handed on; no local integration run (no database on this machine, by the work order).
