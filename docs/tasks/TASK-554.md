# TASK-554 — Checkout summary's date line names only a saved date: with the earliest date now preselected on step 1 (PR 683), the summary must name the selected date from the first render, server-side and with JS off, and follow the buyer's change (found by TASK-553)

Row: `TASKS.md` → TASK-554. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-554`; keep it current by editing this file, not the row.

## Binding

TASK-553 (PR 685) left one carry-forward: checkout's order summary names the delivery date only once step 1 is saved, though step 1 now preselects the earliest date (PR 683, founder 2026-12-08) and the totals already follow the selected date. Make the summary's date line name the selected date from the first server render (JS off too) and follow the buyer's change, through the same island PR 685 added (no second date or price calculation), formatted with `Intl` through the shared formatter in the destination's time zone. Cases: preselected date, a carried product-page date, a change to another date, a peak date, JS off. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-09: date line through the `DateTotals` island (`followDate`, `DateTotalsText`), view
  names the checked date; unit tests green, mutations red. Next: CI on PR 688.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 688](https://github.com/itsahmeds/flowers-overseas/pull/688). Step 1's summary date line names
the checked date (`checkedDate`: a refused post's, the carried date while selectable, else the
earliest) in the server HTML, JavaScript off too, and follows the radios through TASK-553's island:
the scope now holds the checked date beside its fee key (`followDate`, pure) and `DateTotalsText`
shows the server's text for it, each selectable date's text formatted once on the server by the
shared `formatDate` (`deliveryDate` format, the view's `ZONE`, as every date on the page). The
scope now wraps step 1 whenever a date is checked, so a calendar of one fee follows as well (it
wrapped only when fees differed). `OrderSummaryPanel`'s `details` is `ReactNode[]`, keyed by
position. Other steps still name the saved date. Tests: unit
`tests/unit/step-one-date-total.test.tsx` +8 (17 in all): `followDate`, `DateTotalsText`, and the
page's HTML for the preselected date, a peak preselected, a refused post's date, a carried date
then a change, a change on a one-fee calendar, a change to a peak date (date line and total).
A change is the island's own `followDate` applied to the server's checked date in a test wrapper
of the scope (no DOM environment in the unit layer). Mutations: date line back to the saved date,
6 of 6 page cases red; scope wrap back to fee-only, the one-fee case red. No copy key, migration
or dependency. No local build (CI's `build`, `budget:client-js`); island weight green in
`checkout-ui-islands.test.ts`.
