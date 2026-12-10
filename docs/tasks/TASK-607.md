# TASK-607 — Express pay refuses an order whose date has gone

Row: `TASKS.md` → TASK-607. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-607`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MONEY-4b: express pay charges an unpaid order with no date check
- Severity: P1
- Persona: buyer
- Where: `src/modules/checkout/express.ts` about L317
- Owning spec: 010
- What happens: same as MONEY-4 (fixed in PR 773 for `runPay`): the express pay path confirms the charge without checking that the delivery date is still open, so an order past its cutoff can be paid.
- Fix: reuse the date check PR 773 added in `src/modules/checkout/pay.ts` / `dates.ts` and the `checkout.error.dateGone` message; nothing is charged when the date is gone.
- Found by: TASK-581 fixer, carry-forward.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/checkout/express.ts`, `src/modules/checkout/dates.ts`, `tests/unit/checkout/**`, `docs/tasks/TASK-607.md`, the TASK-607 row.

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

- 2026-12-10: MONEY-4b re-proved on main 0eaf9f220 (8 of 9 new tests red: express confirmed after the cutoff). `placedDateRefusal` moved to `dates.ts`, express path checks it before `confirm`; gates green; PR opened.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

MONEY-4b was real on main 0eaf9f220: `runPayExpress`'s placed path (`purchaseId !== null`) went straight to `step.confirm` with no date check, so the wallet sheet could charge for a date past its cutoff. Fix: TASK-581's `placedDateRefusal` moved from `pay.ts` to `dates.ts` (one rule, now shared by "Pay" and express; `pay.ts` only changes its import and call, the one file outside "Only touch"); express checks it before `confirm`. A gone date confirms nothing: paid meanwhile answers `done`, attempts ended navigates to step 4, otherwise `refused` with `checkout.error.dateGone`, which the express panel already shows (`PayStep.tsx` passes every `MESSAGE_KEYS` entry to it, L684). No new copy, no schema change, no dependency, no build run locally. Tests: unit `tests/unit/checkout/express-retry-date.test.ts`, 9 cases (8 red before the fix): 13:59 confirms, 14:00 and 15:30 refused, yesterday refused, two orders with one gone refused, Warsaw cutoff on both sides of the October DST change, capacity not read, paid-meanwhile and attempts-ended outcomes; `pay-retry-date.test.ts` (9) still green. Carry-forwards: the purchase is still closed only by sweep (b), not at once (TASK-581's carry-forward stands); `tests/integration/express-checkout.test.ts` not run here (needs a database), its delivery date is three days after its clock so its repeat case is untouched by the check.
