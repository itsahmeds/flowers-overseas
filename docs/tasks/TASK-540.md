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

- **2026-12-08, to the orchestrator: AC-20's "next date passes `canServe`".** Checkout has no
  coverage seam: spec 010 §14 A3.2's `src/modules/checkout/coverage.ts` (`registerCoverageCheck`,
  AC-48, AC-49) was never built, and spec 016's `createCanServe` has no `CoverageReader`
  implementation (spec 016 task 1b). Running the 7-day next-date scan through `canServe` needs
  both, which is spec 010 AC-48/AC-49 work, not a fee line. Needs a task for the seam and the
  reader; the scan then filters its candidates through it. `open`.
- **2026-12-08, to the orchestrator: AC-27's calendar fixture on a built server.** A built
  server reads the committed calendar (`seed/data/calendar-days.json`, 2027 rows, none inside a
  14-day window) and, in `preview`, reads no capacity at all (spec 024 AC-18), so no full or peak
  chip reaches a crawled page without (a) a test-only calendar and capacity source switched on by
  env in production code, and (b) a `live` destination in the e2e build. Both are decisions, not
  fixtures. Done instead (no new code path): the checkout page with a full peak date and with a
  peak date chosen, and the B1 email of a peak order, are rendered and scanned with
  `pressureMatches` and `relayMatches` (integration and unit). `open`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: `DraftLine` product carries `dateSurcharge` (the chip's delta, dated minus undated
  projection in the basket currency); `place` cuts the signed amount into a `product` and a
  `surcharge` order line, the line's reduction share split by largest remainder
  (`surcharge-line.ts`). Summary, confirmation recap and B1 email print the fee row. Tests green on
  a scratch PG16. AC-20 render done; `canServe` and the AC-27 built-server fixture escalated.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 650](https://github.com/itsahmeds/flowers-overseas/pull/650). A date with a fee now writes
exactly one `surcharge` order line (spec 024 AC-8, spec 010 AC-16): the summary keeps the signed
bouquet amount whole (fee inside), so discount, referral and credit shares, VAT by rate and every
order's total are the integers they were before; only `place` cuts the amount in two and splits
the line's share over the two by largest remainder (ties to the bouquet). The fee is the chip's
own delta (dated minus undated projection, same locale and clock), so a converted basket's two
lines sum to the quote exactly. Rendered as its own row on the checkout summary, the confirmation
recap (demo and paid) and B1; the invoice already names `surcharge` lines. No migration (the
`surcharge` kind exists since `0007`), no new copy key (`catalog.surcharge.peakDay` and
`.sunday`). Tests: unit `tests/unit/peak-fee-line.test.tsx` (15: split with zero, one-unit,
uneven and tied shares and a refused fee; `lineTotals` in GBP, one grosz in PLN, no-fee row; the
label key and its fallback; summary rows; recap line; B1 row and its honesty scan); integration
`tests/integration/peak-checkout.test.ts` (T-08 extended: the two order lines, the confirmation's
fee, the rendered review row, honesty scan; new AC-20: placement refused on a filled date, step 1
rendered with `checkout.coverage.noCapacity` and the next date, no date selected, honesty scan),
`tests/integration/checkout-discounts.test.ts` (+1: a 2501-grosz fee on two deliveries with a
10 % code, each order's total and share equal to the summary's allocation, the fee line carrying
its own share). Each AC-bearing assertion was reverted once and went red. Escalated: `canServe`
in the next-date scan and AC-27's built-server fixture (above). Carry-forward: a peak order now
has a `surcharge` line, so its payout is flagged `unpriced_lines` (spec 030a's rule for add-ons and
surcharges); the admin refund suggestion lists product and add-on lines only.
