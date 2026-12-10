# TASK-632 — Countries in their grammatical case in German and Polish

Row: `TASKS.md` → TASK-632. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-632`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### I18N-3: countries in their grammatical case (spec 003 -10c AC-56)
- "w Polsce", "in Polen": new per-country, per-locale message keys and the picker/calendar code that uses them; removes the "Kraj dostawy: {country}" and leading "{country}:" constructions.
- Found by: TASK-625 fixer (PR 835).

Start after TASK-627 and TASK-628 merge (shared product page and listing files).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: messages de/pl/en and meta, the date picker and listing country labels, their tests, `docs/tasks/TASK-632.md`, the TASK-632 row.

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
