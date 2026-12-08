# TASK-497 — Capacity at the date picker and placement: `assertDateHasCapacity` in `place` under a lock, step 1's full-date refusal with the next date, the peak chip delta, "Order by" and "Fully booked" states, `fromPrice` with `unavoidableSurcharge`, `Offer` price and availability, `delivery:{iso2}` purges, the pressure-word check

Row: `TASKS.md` → TASK-497. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-497`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 024 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-8, AC-9, AC-10, AC-11, AC-13, AC-14, AC-15, AC-18, AC-19, AC-20, AC-24, AC-27, AC-28, AC-34.
- **One agent for `src/modules/geo/delivery` and spec 009's view model** (§12, shared resolver).
- **Board first:** the designer adds the peak chip (with its fee), the "Order by {date}, {time} {city} time" chip and the "Fully booked" chip, and checkout step 1's full-date refusal, to the date picker and checkout boards in `docs/design/` before the UI half is built.
- **Placement is atomic:** `assertDateHasCapacity` inside spec 010's `place` under a transaction lock before any payment intent; refused placement shows `checkout.coverage.noCapacity` and the next open date that passes capacity and `canServe`, never preselected.
- **Price shown = price charged:** the chip prints the delta of two projected totals before selection; summary, tier option, `Offer.price`, signed quote and charged total are one integer; a superseded peak row fails `verifyQuote` and asks for re-confirmation. `fromPrice` with `unavoidableSurcharge` never understates the headline (§8, UK CMA).
- **Earlier cutoffs** at the destination's local wall-clock instant (DST-safe); no countdown, no relative day label (spec 009 §13 Q4).
- **Honesty:** no remaining counts, "only N left", countdowns or any `PRESSURE_PATTERNS` match on buyer pages; capacity numbers appear nowhere public, only a date's state. Purges only on state changes and cutoff instants, never per order; robots, canonical, hreflang and sitemap unchanged by a purge.

## Read

- `specs/024-peak-capacity-surcharges.md`: `## 0. Index` first, then §2 "Capacity" (placement and picker), "Peak surcharges and price", "Earlier cutoffs"; §5.2, §5.3; §6; §8; §9 AC-8 to AC-11, AC-13 to AC-15, AC-18 to AC-20, AC-24, AC-27, AC-28, AC-34
- `docs/codebase-map.md`: where everything lives
- `src/modules/geo/` delivery resolver, the product page date picker and `src/modules/checkout/` placement
- `specs/009-product-page-date-picker.md` §13 (design Q3, Q4)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer (2026-12-01), left for a finisher on this task:**
  - AC-8, AC-9, AC-15: the plumbing is in (peak surcharge in the chip delta, the totals table, the signed quote and the charged total through spec 005's `dateSurcharges`; step 1 re-reads the calendar with the peak order-by at placement, so a passed order-by is `date_gone` before anything is written), but the integration tests T-08, T-09 and T-15 through `placeBasket` are not written.
  - AC-10: `fromPrice` takes `unavoidableSurcharge` and `fromPriceProjection` reads it per destination and instant; the shop-card render test with a peak-only window (T-10 second half) is not written.
  - AC-20: the race is proven at `place` (T-20); the step 1 refusal render (`checkout.coverage.noCapacity`, `checkout.coverage.nextDate`, no date selected) has no render test, and the 7-day next-date scan does not run `canServe` (spec 016's per-postcode check is not wired into checkout step 1 today).
  - AC-24: placement that fills a date and florist capacity edits within 21 days purge `delivery:{iso2}` once; release (TASK-499's `capacity.watch`) and the scheduled cutoff purge (TASK-499's `delivery.cutoff_purge`) are TASK-499's jobs. `invalidate` spies (T-24) are not written for the capacity commands.
  - AC-27: `PRESSURE_PATTERNS` and the message-file scan are in; the e2e crawl of rendered buyer pages (T-27) is not written. The existing `delivery.countdown.tomorrow` ("Order within ...") was approved under spec 004 and is not a pattern here.
  - AC-34: no fingerprint test (T-34) yet; a purge changes no robots, canonical, hreflang or sitemap input by construction (capacity is not read by any of them).
  - A plan-funded (spec 049) delivery takes no capacity check in `place`: it was paid when the plan was bought; spec 049's materialiser should decide what a full date means for a plan.

- **From the finisher (2026-12-08, PR 644):**
  - AC-8, defect left open: checkout writes the date surcharge inside the product line (`src/modules/checkout/place.ts:388` pushes one `product` line at `entry.amount`, which already includes the fee), so a peak order has **no** `surcharge` order line, while AC-8 asks for exactly one and spec 010 AC-16 lists "date surcharge where present" as its own line. The integer identity holds (T-08 green); splitting the line touches converted (FX) amounts, discount and referral shares per line and routing, so it is not a small fix. Needs a task: split at the chip's own delta (dated minus undated projection in the basket currency), so the two lines sum to the quote exactly.
  - AC-20: the step 1 refusal render (`checkout.coverage.noCapacity`, the next date, not preselected) still has no render test, and the 7-day next-date scan still does not run `canServe`.
  - AC-27: the picker's peak, order-by, full and all-booked states are scanned rendered (unit); the e2e crawl scans the 22 buyer documents (relay-scan) but a built server has no calendar fixture, so the crawl does not see a full or peak chip; checkout, confirmation, tracking and emails are not in the crawl.

- **From TASK-540 (2026-12-08, PR 650):**
  - AC-8: done. A peak order has exactly one `surcharge` line at the chip's delta; the bouquet line
    is the undated price; every order total unchanged (T-08 extended, a discount case in
    `checkout-discounts.test.ts`).
  - AC-20: the step 1 refusal render is tested (`peak-checkout.test.ts` "AC-20"). Still open and
    escalated in `docs/tasks/TASK-540.md`: the next-date scan does not run `canServe`; spec 010's
    coverage seam (A3.2, AC-48, AC-49) does not exist.
  - AC-27: checkout with a full and with a peak date, and B1 of a peak order, are rendered and
    scanned. Still open and escalated: a built-server calendar and capacity fixture for the e2e
    crawl.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: grid with calendar rows, capacity and peak order-by (DST-safe, first occurrence closes); `assertDateHasCapacity` in `place` under an advisory lock; checkout step 1 facts and the full-date refusal; PDP chips, all-booked notice, disabled Continue; `Offer` price and availability; `fromPrice` unavoidable surcharge; `delivery:{iso2}` tag and purges; `PRESSURE_PATTERNS`. Tests: unit `peak-picker.test.tsx`, integration `peak-placement.test.ts`. Next: the carry-forwards above.
- 2026-12-01: a `delivery.capacity` flag that cannot be read (in tests, `@/lib/flags` failing on env) refused every live/test placement as `unable`; now it leaves capacity unmodelled, logs `orders.capacity_flag_unread` at error and sends a Sentry warning. Tests: "no calendar rows: placement succeeds" and "an unreadable flag" (rethrow mutation red).

- 2026-12-08: carry-forward tests on PR 644, run on a scratch PG16: T-08, T-09, T-15, T-24 (placement and capacity edits), T-10 card, T-27 (render and crawl), T-34. T-09 found a defect, fixed: `resolveByPriceVersion` read `peak_day` tokens from `country_price` (empty since 0053), so every peak-date quote verified `expired`; it now resolves them against the active calendar row. The AC-8 surcharge line is left as a carry-forward (above).

## Copy awaiting approval

New buyer keys, unreviewed until an attestation row exists (en, de and pl drafts): `delivery.reason.fullyBooked`, `delivery.peak.orderBy`, `delivery.picker.allBooked`, `checkout.coverage.noCapacity`, `checkout.coverage.nextDate`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 644](https://github.com/itsahmeds/flowers-overseas/pull/644) (finisher, 2026-12-08): the owed tests, and one fix in `src/modules/catalog/pricing/resolve.ts` (`resolveByPriceVersion` resolves a `peak_day` token against the country calendar, so an unchanged peak quote verifies `ok` and a superseded or retired row `expired`). Tests: unit `tests/unit/peak-price-identity.test.tsx` (6: T-10 card x3, T-09 quote x3), `tests/unit/peak-picker.test.tsx` (+5: T-27 render in four locales and a planted count); integration `tests/integration/peak-checkout.test.ts` (6: T-08, T-09, T-15 x2, T-24 placement x2), `tests/integration/calendar-capacity-commands.test.ts` (+4: T-24 capacity edits), `tests/integration/peak-seo-fingerprint.test.ts` (1: T-34); e2e `tests/e2e/relay-scan.spec.ts` (pressure scan on 22 documents, +1 planted case; left for CI). Each AC-bearing assertion was reverted once locally and went red. No build: no page or app code changed. Left open: the AC-8 surcharge order line, the AC-20 step 1 render and `canServe`, and the AC-27 crawl's fixture and checkout pages (carry-forwards).

[PR 585](https://github.com/itsahmeds/flowers-overseas/pull/585), partial: the core of every owned AC is built (see the PR's AC list); the tests listed under carry-forwards are owed. Unit `tests/unit/peak-picker.test.tsx` (37 cases), integration `tests/integration/peak-placement.test.ts` (5 cases, scratch PG16). Clean-env build and `budget:client-js` in the build slot: see the PR.
