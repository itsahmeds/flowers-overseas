# Runbook: the delivery calendar (the product page's date picker)

Spec 009 and its amendments, with spec 024 (peak days and capacity) and spec 004 §14
A-founder-2026-10-24a (the delivery countdown). This file is about **which dates a product page
offers, and why every other date is closed**. The catalogue side (bouquets, prices, countries,
publishing) is `docs/runbooks/catalogue.md`; peak-day operations are `docs/runbooks/peak-day.md`.

| What | Where |
|---|---|
| The calendar (pure arithmetic, no database) | `src/modules/geo/delivery/` (`calendar.ts`, `state.ts`, `zone.ts`, `holidays.ts`) |
| The page's view model | `productView()` in `src/modules/catalog/product.ts` |
| The picker and its chips | `DeliveryDatePicker` and `DateChip` in `src/modules/ui/product/` |
| The one island | `src/modules/ui/product/DateAndTierEnhancer.ts` (no network, no timer) |
| Committed holidays | `seed/data/holidays.json` (and the `country_holiday` table where the database serves the catalogue) |
| Committed operations block | `operations` on a country in `src/config/countries.ts` (and the country row in admin) |

## 1. The three picker states

`pickerState()` in `src/modules/geo/delivery/state.ts` is the only place the state is decided. It
reads two facts and nothing else:

| State | When | What the page shows |
|---|---|---|
| `unavailable` | the destination has no `operations` block | no dates at all, the sentence `delivery.picker.unavailable` and a link to the country guide |
| `preview` | an `operations` block, and nobody is taking our orders there (`hasActivePartners` is false) | the whole grid, **every date closed**, the sentence `delivery.picker.preview` ("Ordering opens soon"), no cutoff time |
| `live` | an `operations` block, and a florist is taking orders | selectable dates, the earliest one chosen, the cutoff line `delivery.picker.live` |

Today Poland has an `operations` block (Europe/Warsaw, 14:00, Monday to Saturday, no Sunday) and
`hasActivePartners` answers `false` everywhere (`src/modules/geo/partners.ts`), so Poland is
`preview` and the other destinations are `unavailable`. `pnpm seed:check` prints the table
"delivery picker state per destination" to the CI step summary, so this is one glance, not an
audit.

## 2. Turning a country's calendar on

A data change, never a code change (spec 009 AC-8):

1. Author the destination's public holidays for every year the picker can reach (§3), then run
   `pnpm seed:check`.
2. Give the country an `operations` block: `ianaZone` (the **recipient's** zone),
   `sameDayCutoffLocal` (`HH:MM` in that zone), `deliveryDays` (ISO weekdays, 1 = Monday) and
   `sundayDelivery` (`none`, `peak` or `always`). The country's picker becomes `preview`.
3. When a florist there takes our orders, the active-partners provider answers `true` and the
   picker becomes `live`. Nothing else changes: no template, no route, no message.

There is no default cutoff. A country with no block says it has no dates; it never borrows
Poland's 14:00.

## 3. Public holidays and the coverage runway

A holiday closes its date with the reason `delivery.reason.publicHoliday`. The calendar looks up
to **366** days ahead (`NEXT_AVAILABLE_HORIZON_DAYS`) for the next date it can offer, so a country
whose picker renders a calendar needs holiday rows for every calendar year that horizon reaches.

- `pnpm seed:check` family 10 (**calendar**) refuses: `holiday-coverage` (a year inside the
  horizon with no rows), `holiday-name-key` (a row with no `nameKey`), `undatable-rule` (an
  occasion rule the evaluator cannot date) and `closed-on-holiday` (spec 024).
- It also prints the **holiday-coverage runway**: per destination, the days left before
  `holiday-coverage` turns red, with a warning inside 60 days. Author the next year's rows when
  the warning appears, not when the gate is red.
- Each year's dates are checked against the country's own statute and an official calendar
  before they are committed (`plan/13` D6). Movable dates hang off Easter; say which computus you
  used in the file's note, as Poland's rows do.

## 4. Cutoffs, zones and the clock change

Every answer is computed in the **destination's** zone: which day it is there, and whether the
florist's cutoff has passed there. The server's own zone never matters (spec 009 AC-5), and a day
is never skipped or repeated on a clock-change night (AC-6). The cutoff is printed as an absolute
time with the city named ("Order by 14:00 in Warsaw, the recipient's time, not yours"), through
`formatTimeInZone`, never as "in 3 hours".

A date the buyer can no longer have says why, in words beside the date and in its accessible
name: `delivery.reason.beforeEarliest`, `delivery.reason.pastCutoff`,
`delivery.reason.publicHoliday`, `delivery.reason.sundayClosed`,
`delivery.reason.notDeliveryDay`, `delivery.reason.fullyBooked`. In `preview` every date shares
one reason, `delivery.reason.notOrderable`, printed once under the row.

## 5. Peak days, fees and fully booked dates

Spec 024 adds three facts per date, all data (`docs/runbooks/peak-day.md`):

- a **peak fee**: printed on the chip before the date is chosen, and folded into the one total
  when it is chosen. No fee is ever added at a later step;
- an earlier **order-by** on a peak day, printed under the row as an absolute date and time
  (`delivery.peak.orderBy`);
- **fully booked**, where the destination's florists have no capacity left, with the reason
  `delivery.reason.fullyBooked`. If every date shown is full, the sentence
  `delivery.picker.allBooked` names the next date we can deliver.

## 6. What a cached page may say about time

Product pages are cached: `revalidate` **3600** s while the destination is not `live`, **300** s
when it is (`productCachePolicy()` in `src/lib/cache.ts`), and a live destination's pages carry the
`delivery:{iso2}` tag, purged when a date changes state and at each cutoff. So the server HTML
holds **absolute** dates and times only. The one relative line, "Order within {duration} for
delivery tomorrow" (`delivery.countdown.tomorrow`, spec 004 §14 A-founder-2026-10-24a), is
served hidden and decided after paint against the visitor's clock by
`src/modules/ui/shop/countdown.ts`, from the slots `nextDeliverySlots()` writes into
`data-fo-slots`. It shows only for a `live` destination with a delivery tomorrow, and never after
its cutoff.

## 7. Owed before a country goes live

- A manual VoiceOver pass on the picker in that country's `live` state: tier, date, the next
  dates, the submit, and the announced total. Record it here with the date.
- A `/seo-audit` run over that country's product pages after the indexing flip.
- The founder's read of the country's holiday rows against its official calendar (`plan/13` D6).

## 8. Pitfalls

- **Never test a cutoff against your laptop's clock.** The calendar reads the destination's zone;
  pass an explicit instant (the unit suites do) rather than waiting for 14:00 Warsaw.
- **A missing holiday year is silent on the page.** The date simply opens. The runway warning in
  `pnpm seed:check` is the only early signal; read it.
- **`preview` is not `live` with the inputs disabled.** A `preview` page prints no cutoff time and
  no "earliest date"; do not add one to make the drawing look fuller.
- **The week does not start on a fixed column.** The date row is a scroller that starts at the
  first date of the window, at every width, so there is no Monday column to align to.

## 9. Related

- `specs/009-product-page-date-picker.md` (§2, §5.2, §13 Q2 to Q5, §14)
- `specs/024-peak-capacity-surcharges.md`
- `docs/runbooks/peak-day.md`, `docs/runbooks/seed-catalogue.md`, `docs/runbooks/catalogue.md`
- `docs/architecture.md` §3, "The product page (spec 009)"
