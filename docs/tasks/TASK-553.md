# TASK-553 — Checkout step 1's summary total leaves out the selected date's peak fee until step 1 is saved (found by TASK-552; more common now that the earliest date is preselected): the summary must show the total with the selected date's fee, server-rendered, and update when the buyer picks another date

Row: `TASKS.md` → TASK-553. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-553`; keep it current by editing this file, not the row.

## Binding

Price shown equals price charged, VAT and delivery included (CLAUDE.md non-negotiable). TASK-552 (PR 683) preselects the earliest date on checkout step 1; when that date is a peak date its chip shows the fee (e.g. `+€25.00`) but the order summary's total omits it until step 1 is saved; the same gap existed when a buyer tapped a peak date. Make the step 1 summary show the total including the selected date's fee: server-rendered for the preselected date (JS off too), and updated when the buyer picks another date, from the same quote PR 650's surcharge line uses (no second price calculation). Cases: peak preselected, normal preselected, switch peak to normal and back, JS off, currency conversion and rounding to the minor unit. Work order `.claude/state/wo-1208.md`; battery rule: no local build or e2e while the Mac is on battery.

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

- 2026-12-08: `screen.ts` prices step 1 once per date fee (`dateTotals`, the quote saving step 1
  signs, through the same code and reductions); the view draws the checked date's money and the
  `DateTotals` island follows the radios. Unit test green. Next: integration cases on scratch PG.
- 2026-12-08: integration cases green on a scratch PG16; found and fixed step 1's chips never
  showing a fee (the window is drawn without surcharge dates, so `calendarFor` skipped every day).
  Gates green. Next: CI.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 685](https://github.com/itsahmeds/flowers-overseas/pull/685). Step 1 prices the basket once per
date fee its calendar offers (`StepScreen.dateTotals`, `screen.ts` `dateVariants`): the line moved
to the date exactly as saving step 1 moves it (`deriveLineQuote`, the quote `pricedPatch` signs),
re-assessed, then the same code and friend/credit reductions; the saved date's fee is the saved
basket itself. The view draws the checked date's money (the preselected date, or a refused post's,
JavaScript off too), and the `DateTotals` island (in the 4 096 B islands budget, test green) shows
the server's view of the new fee when another date is checked; the panel's `aria-live` total
announces it. Found on the way: step 1's chips never showed a fee, because the checkout window is
drawn without spec 005's surcharge dates and `calendarFor` priced only days with one; it now prices
every selectable date with the same quote (14 at most). `assessBasket` split into its loop and a
pure `summariseBasket`. Tests: unit `tests/unit/step-one-date-total.test.tsx` (8: fee keys, the
radio a change names peak/normal/peak, the island's view per key, step 1 HTML for peak and normal
preselected, a refused post's peak date, one-fee calendar); integration
`tests/integration/peak-checkout.test.ts` (+3: peak preselected in GBP equals the total saving it
charges and the chip's fee on the undated total, also in the server HTML; peak, normal, peak again,
each variant equal to the saved total, from unsaved and from both saved dates; zero-fee peak row).
No copy key, no migration, no dependency. No build, Playwright or Lighthouse locally (Mac on
battery): CI's `build`, `budget:client-js`, `e2e`, `visual` are the proof. Carry-forward: the
panel's date line still names only a saved date (unchanged); step 1 now derives up to 14 quotes
plus one re-assessment per other fee, a cost the CI Lighthouse run measures.
