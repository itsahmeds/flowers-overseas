# TASK-552 — Checkout step 1 preselects the earliest deliverable date when none comes from the product page (founder 2026-12-08), still editable, with its surcharge shown, so spec 004 AC-108's phone purchase takes 7 taps

Row: `TASKS.md` → TASK-552. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-552`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-08: "preselect the earliest date" (`docs/decisions/2026-12-08-preselect-earliest-date.md`). Spec 004 AC-108 already says one activation of the product page's primary action "loads checkout step 1 with a date selected" and a phone purchase completes in at most 7 activations; today step 1 opens with none chosen, so it takes 8. When step 1 opens with no date carried from the product page (spec 010 AC-19 keeps a carried date), select the earliest date the line can be delivered, from the same next-date scan step 1 already uses (cutoff in the destination's time zone, capacity, closed days, demo vs live per AC-19), showing its surcharge if it has one; the buyer can change it. Server-rendered: the selected date must be in the HTML with JS off. Breaker cases to try yourself: a cutoff boundary minute, a DST night, a full first date, a peak first date. Prove T-114's 7-activation count if the e2e can run; otherwise a unit test on the preselection plus the count left for CI. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-08: `stepOneDate` in `src/modules/checkout/dates.ts` (the shared `firstSelectable` scan),
  step 1's view uses it, unit tests and T-114's marks off; PR open, CI to run the build and e2e.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

Step 1 opens with the first selectable chip of the calendar it already draws (the same
`checkoutDeliveryWindow` scan, through one `firstSelectable` that `nextDeliveryDate` and
`lineDateStatus` now share) when no date comes from the product page; a carried date still wins,
a carried date that is gone selects nothing (spec 024 AC-20), and a refused post's date wins over
both. The radio is `checked` in the server HTML. Unit: 13 cases in
`tests/unit/checkout-preselect-date.test.tsx` (cutoff minute, DST night, full first date, peak
first date with its `+€25.00` chip, carried, gone, echo, demo); with the preselection removed 7
go red. E2e: T-114's three `test.fail()` marks removed and the date press replaced by an
assertion of exactly one checked date; not run locally (battery, no browser), CI's e2e job is
the proof of the 7 and 6 counts. No build run locally (battery). No new copy key. Carry-forward:
before the buyer continues, the summary panel's total does not yet include a preselected peak
date's fee (the chip shows it; the total takes it after step 1 is saved), the same as for a
date the buyer presses today.
