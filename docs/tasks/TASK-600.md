# TASK-600 — Checkout step 1 refuses a past delivery date

Row: `TASKS.md` → TASK-600. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-600`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-1: checkout step 1 saves a past delivery date
- Severity: P1
- Persona: buyer
- Where: `src/modules/checkout/steps.ts` (recipient step, about L553-581)
- Owning spec: 010 AC-19
- What happens: posting yesterday's date for step 1 moves on to the card step; only plans are checked by `planDateRefusal`, no `dateRefusalReason`/`lineDateStatus` check runs on the posted `deliveryDate`.
- Proof: `tests/e2e/qa/buyer-edges.spec.ts:71` expected `recipient`, received `card`.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/checkout/**`, `tests/unit/checkout/**`, `tests/integration/checkout/**`, `docs/tasks/TASK-600.md`, the TASK-600 row.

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

- 2026-12-10: re-proved on main (only `planDateRefusal` ran on step 1's date); fix and unit test committed, PR #772 opened.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

Finding QA-1 is real: on main, `runRecipientStep` ran only `planDateRefusal`, which returns `null`
for every order basket, so any ISO date was saved. PR #772 adds `stepOneDateRefusal` in
`src/modules/checkout/steps.ts`: a plan keeps its first-date rule; an order basket asks the
existing `dateRefusalReason` with the same `checkoutFacts` the step 1 calendar draws, and a refused
date re-renders step 1 with the existing `checkout.error.dateInvalid`, writes nothing and logs
`checkout.date_refused {reason_key}`. Unit: `tests/unit/checkout/recipient-step-date.test.ts`, 5
cases (yesterday, today either side of the 14:00 Warsaw cutoff, beyond the horizon, the October
DST night and the next day's CET cutoff, an ordinary day moving on to the card step); 4 red on
main, 5 green with the fix. No new copy keys. `docs/codebase-map.md` regenerated (one count line).
Carry-forward: the e2e `tests/e2e/qa/buyer-edges.spec.ts:71` (outside this task's files) should
now pass in the QA sweep; the refusal shows the generic date error, not the calendar's own reason
(the chip reasons take `{time}`, `{city}`, `{country}` and step 1's calendar already marks the
day).
