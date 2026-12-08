# TASK-541 — Product page sideways scroll before photos load

Row: `TASKS.md` → TASK-541. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-541`; keep it current by editing this file, not the row.

## Binding

The product page at 390 px scrolls sideways until the gallery photos load: the photos' alt text widens the gallery (found by TASK-539). Specs: `specs/004-design-system-layout.md`, spec 042 gallery; bug in merged work. Visible to every phone buyer before images load; fix the cause, never overflow-x hidden on a wrapper. See `docs/tasks/TASK-539.md` Result. Work order `.claude/state/wo-1208.md`.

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
