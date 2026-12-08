# TASK-537 — Cookie register and cookie page up to date

Row: `TASKS.md` → TASK-537. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-537`; keep it current by editing this file, not the row.

## Binding

Cookie register and cookie page up to date: the register in `docs/compliance/` and the cookies page source list `fo_basket`, `fo_checkout`, `fo_currency`, the buyer sign-in cookies, staff sessions and Stripe's cookies with their real status, so the page stops showing basket and currency as "Planned" (TASK-535 E3). Specs: `specs/004-design-system-layout.md` consent clause; compliance. Compliance: the register must match what the site sets today; the lawyer reviews before launch. Work order `.claude/state/wo-1208.md`; the key and row list for TASK-538 is in `.claude/state/orch-state.md` (12-08 lines with 'Copy batch').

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
