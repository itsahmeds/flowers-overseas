# TASK-639 — Product photo morph: the remaining lost-transition path

Row: `TASKS.md` → TASK-639. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-639`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MORPH-1b: the photo morph is still lost sometimes after TASK-634 (PR 847)
- CI run 48573530600 (PR 854, base includes 847): `photo-morph.spec.ts:444` (T-8, "original", `revealed` false on the home rail card) and T-9 `:463` ("on run 1", morph did not happen) red on first try and retry. T-7 and the other T-8 cases pass. So the rAF deferral in `src/modules/ui/motion/morph.ts` `rest()` does not cover every path: find the remaining one (for example `pagereveal` arriving after the first rAF on a slow runner, the home rails' own opt-in, or a hydration order change from TASK-628's home spacing). Prove it with the trace from the failing run's artifacts (`gh run download`), fix in the motion module, keep AC-8.
- Found by: TASK-635 run, checked by the orchestrator.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/motion/`, its unit tests under `tests/unit/`, `docs/tasks/TASK-639.md`, the TASK-639 row.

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
