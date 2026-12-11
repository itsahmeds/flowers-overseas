# TASK-656 — Search index build timing test fits the shared runner without hiding a slowdown

Row: `TASKS.md` → TASK-656. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-656`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SEARCH-1: `tests/integration/search-timing.test.ts` "builds the index in at most 300 ms" measured 308.4 ms once on CI
- TASK-653 run 48706708002; main passed. A wall-clock budget on a shared runner. Watch for a second occurrence before a row; if it recurs, the fix is to measure what the budget is for (plan/01 says) with a margin decided in the spec, never a silent loosening.

Update to SEARCH-1: second occurrence, 312 ms on TASK-649 run 48709592718 (after 308.4 ms on 48706708002). Now a row.

Twice over 300 ms on CI (308, 312). Find what the 300 ms protects in spec 045 and measure that; never a silent loosening.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/integration/search-timing.test.ts, and spec 045's timing note only through a spec amendment the orchestrator approves, `docs/tasks/TASK-656.md`, the TASK-656 row.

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

- 2026-12-11: re-proved on CI logs: twelve recent runs, build medians 146 to 312 ms on the same code; both red runs had a build under 300 ms. Fix in ad9d11ffa (fastest of seven builds, same-document-count check). Mutation bb2ddfd1c (200 ms busy wait in `buildIndex`) pushed to PR 887 to get a red CI run; revert next.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
