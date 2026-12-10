# TASK-632 — Countries in their grammatical case in German and Polish

Row: `TASKS.md` → TASK-632. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-632`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### I18N-3: countries in their grammatical case (spec 003 -10c AC-56)
- "w Polsce", "in Polen": new per-country, per-locale message keys and the picker/calendar code that uses them; removes the "Kraj dostawy: {country}" and leading "{country}:" constructions.
- Found by: TASK-625 fixer (PR 835).

Start after TASK-627 and TASK-628 merge (shared product page and listing files).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: messages de/pl/en and meta, the date picker and listing country labels, their tests, `docs/tasks/TASK-632.md`, the TASK-632 row.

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

- 2026-12-10: re-proved on main: `pl` `delivery.picker.preview` read "Kraj dostawy: {country}. ...", the three reasons "(kraj dostawy: {country})", `unavailable` and `allBooked` opened a sentence with "{country}:", and `de` rendered "für Niederlande" / "in Niederlande" (no article). Real.
- 2026-12-10: `destinations.{iso}.in` in en/de/pl (7 each), `inKey` in `countries.ts` (validated like `nameKey`) and the DB overlay, `ProductView.country.inKey`; picker, chips, plan page, checkout notes, basket gone line and product head read `{inCountry}`. PR 861 draft.
- 2026-12-10: kept `delivery.corridorLink` and `product.related.label` on their approved English (the boards draw them); `pl` drafts take "({country})" there instead of a label. N3 moved to the founder's queue. Checkout and basket wiring tests added.

## Result

PR [#861](https://github.com/itsahmeds/flowers-overseas/pull/861). Every destination now has a
per-locale case key `destinations.{iso}.in` ("in Poland" / "in Polen" / "w Polsce", "in the
Netherlands" / "in den Niederlanden" / "w Holandii"), registered as `inKey` in `src/config/countries.ts`
beside `nameKey` (same superRefine rule) and carried through the database overlay and
`ProductView.country`. The picker's state lines (`preview`, `unavailable`, `allBooked`) and the
three closed-day reasons read `{inCountry}` on the product page, the plan page, checkout step 1's
notes, checkout's and the basket's date-gone lines; `product.seo.title`/`description` too. `pl`
`product.eyebrow` and `product.unavailable.back` lose their "kraj dostawy:" label (nominative).
No `pl`/`de` value under `delivery.*`/`product.*` is a "kraj…: {country}" or "{country}:" line.
Tests: unit `tests/unit/i18n-country-case.test.tsx` (11: the case keys per locale, the scan and its
red fixtures, the pl/de product pages for PL rendered from `productView()`, pl DE and de NL
`unavailable`, pl/de all-booked); a case each in `step-one-date-total` (en/pl notes),
`basket-view`, `countries-config` (wrong `inKey` refused); updated `peak-picker`,
`pdp-buy-controls`, `pdp-artboard-parity`, `neutral-ordering-copy` (N3), `i18n-messages-schema`,
e2e `product-page` and `pdp-card-carried` strings. en unreviewed share 0.8 % -> 2.6 % (22/840).
New or changed English, not approved (in `AWAITING_FOUNDER_REVIEW`): the seven
`destinations.*.in`, `delivery.picker.{preview,unavailable,allBooked}`,
`delivery.reason.{notDeliveryDay,publicHoliday,sundayClosed}`, `product.seo.{title,description}`.
Only N3 (`delivery.picker.unavailable`) reads differently in English for Poland: "Delivery dates
in Germany open when ordering does." (was "for Germany"); the sheet and both product wireframes
carry the new word. No local build or browser run.

Carry-forwards:
- Visual: `product-{desktop,mobile}-picker-unavailable` move by that one word; left to TASK-640's
  combined refresh (its "picker row" item), as are the `pl` checkout/basket e2e shots whose
  closed-day notes now read "w Polsce".
- Outside AC-56's `delivery.*`/`product.*` scan, 39 `pl` values still carry "kraj…: {country}" or
  open with "{country}:": `shop.*` (16: the country shop, category and occasion headings, lines and
  SEO titles), `corridor.*` (12), `checkout.date.gone`, `checkout.recipient.phoneNonLocal`,
  `categoryHub.destinationLink`, `occasionHub.destinationLink`, `destinationsHub.noGuide`,
  `occasionsIndex.datedCaption`, `blog.post.nextCorridor`, `plan.openSoon`, `reviews.block.country`,
  `emails.plan.moved.holiday`, `waitlist.consent`. Most of their English says "for/to {country}",
  which needs a second and third case form (`to`, `for`: "nach Polen", "do Polski", "für die
  Niederlande"), and turning them to `{inCountry}` re-opens about 16 approved English SEO and
  heading strings: with this PR's 15 that would take `en`'s unreviewed share from 2.6 % to about
  4.5 %, past check 16's 4 % warning and close to the 5 % `noindex` gate. The same gap leaves `de`
  and `en` "für/for/nach {country}" without the Netherlands' article (`product.eyebrow`,
  `product.related.label`, `product.unavailable.{back,line}`, `delivery.corridorLink`). A follow-up
  row, once the founder has approved this batch.
