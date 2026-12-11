# TASK-655 — Job tick test counts every clock-gated job, at any hour

Row: `TASKS.md` → TASK-655. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-655`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### JOBS-1: `tests/unit/jobs-internal.test.ts:335` fails whenever CI runs it in the 03:00 UTC hour
- Main run 48705962084 and TASK-653's run 48706708002, both at 03:4x UTC: "expected 30 (29) times, got 31 (30)". The tick route enqueues `payments.ledger_check` only when `getUTCHours() === LEDGER_CHECK_HOUR_UTC` (3, TASK-501), and this real-clock test filters `partners.rating_refresh` (also hour 3), the feed check and the cutoff plan but not the ledger check. While it is red, build, container and lighthouse skip. Fix the test the same way (filter and assert its count from the clock), and sweep the route for any other clock-gated enqueue the count ignores; better, pin the clock with fake timers in a case per gate. Test-only. Found by: TASK-653 (PR 882).

Test-only. Red in the 03:00 UTC hour; while red, build and lighthouse skip.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/unit/jobs-internal.test.ts, `docs/tasks/TASK-655.md`, the TASK-655 row.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
