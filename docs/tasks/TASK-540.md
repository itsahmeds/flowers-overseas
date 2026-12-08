# TASK-540 — Peak-day fee as its own line

Row: `TASKS.md` → TASK-540. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-540`; keep it current by editing this file, not the row.

## Binding

Peak-day fee as its own line: a peak order shows the date surcharge as a separate line (today it sits inside the product line at `src/modules/checkout/place.ts:388`) with currency conversion, per-line discount and referral shares still exact (TASK-497 AC-8); plus AC-20's render test of step 1's full-date refusal with the next-date scan running `canServe`, and AC-27's calendar fixture so the e2e scan can show a full and a peak date. Specs: the capacity spec TASK-497 owns (see `docs/tasks/TASK-497.md`) and `specs/010-checkout.md`; money and orders. Carried from PR 644 (TASK-497); price shown = price charged, integer minor units, the line total equals the old product line plus surcharge to the minor unit. Detail in `docs/tasks/TASK-497.md` carry-forwards (PR 644). Work order `.claude/state/wo-1208.md`.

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
