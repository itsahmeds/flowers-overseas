# TASK-566 — Page script over budget again: Lighthouse counts 133 613 to 134 771 B of script transfer on hub and corridor pages against `CLIENT_JS_BUDGET_BYTES` 131 072 B (found by TASK-095); find what the December merges added to the shared client bundle and trim it back under the budget without raising it

Row: `TASKS.md` → TASK-566. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-566`; keep it current by editing this file, not the row.

## Binding

Bring the hub and corridor pages' script transfer back under 131 072 B as Lighthouse measures it, without raising any budget. Start from TASK-376's brief and PR (the same job last time) and diff the client bundle between a November main and today's (the December merges: account links, checkout, express, search, sign-in). Move client code off the shared path, lazy-load what is not needed on first paint, or drop dead code; no feature removed. Make `budget:client-js` and the Lighthouse number agree, or document the header gap in the budget test. Measure inside the build slot, reporting the load average beside each number. Work order `.claude/state/wo-1208.md`.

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
