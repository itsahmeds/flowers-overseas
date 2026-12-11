# TASK-676 — Restore the 2000 ms lab LCP budget before indexing

Row: `TASKS.md` → TASK-676. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-676`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### LCP-EXC: product pages and the en-gb home miss the 2000 ms lab LCP budget; launch is held on it
- TASK-650 (PR 879, run 48852358372 on e0be8081): product pages 2077-2100 ms and the en-gb home 2002 ms against the 2000 ms target (plan/01 §7, spec 004 AC-24) under Lighthouse simulate. A launch exception at 2150 ms was proposed by the orchestrator and refused by the permission system ("Undermining Oversight"); the budget stays 2000 unless the founder changes it. Fix without touching the budget: add a ~720-750w productHero width (seed/schema/variants.ts `PHASE0_SLOT_WIDTHS.productHero`; every product photo re-derived; R2 upload needs someone with access), take about 5 KB more off product first paint (for example Fraunces 300 italic), and give the homes margin under 2000.

Blocks the production release while the budget stands. The R2 upload of the new width is a founder item (credentials); build everything else and say what is left.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `lighthouserc.json`, `tests/unit/lighthouse-budgets.test.ts`, `seed/schema/variants.ts`, the product page's font and gallery files, their tests, `docs/tasks/TASK-676.md`, the TASK-676 row.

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
