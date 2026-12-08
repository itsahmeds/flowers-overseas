# TASK-133 — Docs and artboards close: `docs/runbooks/delivery-calendar.md` (indexed), `docs/architecture.md` §2/§3 rows, codebase map, `pnpm i18n:check`, RoPA "no new processing" note, the three amendment records (spec 005 §14 `kind: "product"`, spec 006 §14 seed rows, spec 007 §14 island exception), artboard/canvas/README/benchmark parity with the shipped page (no countdown, no relative label), spec 009 §14 records; `check:no-db` over every added file; build + test with `DATABASE_URL` unset

Row: `TASKS.md` → TASK-133. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-133`; keep it current by editing this file, not the row.

## Binding

- **AC-28** (§9 L298): the §12 artboards exist, are in both `canvas.json` files and the
  `docs/design/README.md` table, pass `tests/unit/design-docs.test.ts`, carry no countdown and no
  relative day label, and the shipped page matches their block order, states and copy; the
  component drawings are on `system/components.dc.html` and exported by `src/modules/ui`. Test
  **T-29** (§10 L333).
- **AC-29** (§9 L299): `docs/runbooks/delivery-calendar.md` exists and is indexed;
  `docs/architecture.md` §2/§3 list the route and module surfaces; `codebase:map --check`,
  `i18n:check`, `specs:index` green; the RoPA "no new processing" note; the three §5.1 amendment
  requests recorded in specs 005, 006 and 007 §14; `check:no-db` covers the added files. Test
  **T-30** (§10 L334). **T-31** (§10 L335, AC-10, AC-21): dates with weekday and month name in
  four locales, Polish stem plurals, week start, `Intl` only in `format.ts`, `<bdi>` pairs.
- Work order 2026-12-08 (`wo-1208`, DOC2): document what main does now (PRs 625, 637, 638, 644
  and the open TASK-540/541 changed the product page); amendment records only in specs; artboard
  drifts listed here for a designer, no edit under `docs/design/`.

## Read

- `specs/009-product-page-date-picker.md` `## 0. Index`, §5.1, §7, §8, §9 AC-28/29, §10
  T-29..T-31, §12, §14 A4, A-founder-2026-10-14d, A-founder-2026-10-24a
- `tests/unit/listing-artboard-parity.test.tsx`, `tests/unit/shop-pages-docs.test.ts` (the model)
- `src/modules/geo/delivery/`, `src/modules/ui/product/ProductPage.tsx`, `src/lib/cache.ts`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From `/review 135` round 1 (2026-10-03), HOLE 6 ACCEPTABLE, carried here:** the product
  page's section order (`src/modules/ui/product/ProductPage.tsx`, on PR 135's branch until it
  merges, lines 140, 179 and 201: price
  summary after the tiers, the "Six more" heading condition) has no test; moving the summary above
  the tiers passed every unit case the breaker ran. AC-28's artboard check must catch it.
- **From `/review 135` round 2 (2026-10-03), HOLE 10 ACCEPTABLE, carried here:** the next task that
  touches `tests/e2e/chrome-honesty.spec.ts` or adds a `data-fo-cutoff` mark closes it: plant a
  marked cutoff line in `header` and one in `body` on `/dev/components` and assert the sweep still
  reports both (red under a widened lift), and add a static guard that `data-fo-cutoff` appears
  only under `src/modules/ui/product/`. Also from round 2: a promise nested inside a marked node is
  lifted with it — check that every `[data-fo-cutoff]` node's text is exactly its catalogue line.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-12-08: runbook, index row, architecture §2/§3, RoPA note, spec 006 §14 A13 and the three
  test files written and green; pushed as `9bd3e7c7a`; draft PR 656 opened, brief Result and row filled, rebased and marked ready.

## Result

PR [#656](https://github.com/itsahmeds/flowers-overseas/pull/656). Docs: `docs/runbooks/delivery-calendar.md`
(new, indexed in `docs/runbooks/README.md`), `docs/architecture.md` §2 (the product route files)
and §3 ("The product page (spec 009)"), the spec 009 note in `docs/compliance/ropa.md`, spec 006
§14 **A13** (the one missing amendment record; spec 005 §14 A6 and spec 007 §14 A-009-Q5 were
already on main and are now asserted). Tests, unit layer only: `tests/unit/pdp-artboard-parity.test.tsx`
(T-29, 16 cases: placement, six component drawings on the sheet and the barrel, block order of
the rendered page against both boards, which closes `/review 135` HOLE 6), `tests/unit/pdp-docs.test.ts`
(T-30, 14 cases: the runbook's states, reasons, horizon 366, cache windows 3600/300, Poland's
operations block and seed:check rule ids are the code's; architecture paths exist; RoPA note;
the three records), `tests/unit/pdp-i18n.test.tsx` (T-31, 52 cases: the chip date per locale,
`<bdi>` fee and price, Polish one/few/many forms, no `Intl` construction in 31 spec 009 files).
No build run locally: docs and unit tests only; `pnpm build` with `DATABASE_URL` unset is CI's.

**Brief items that no longer apply on main.**

- "No countdown" (AC-10, AC-28): spec 004 §14 A-founder-2026-10-24a item 10 added "Order within
  {duration} for delivery tomorrow", served hidden and judged after paint, `live` only. The
  runbook §6 documents it; T-29 does not assert its absence.
- "Delivery-facts summary" drawing and `DeliveryFacts` reuse: the block left the page
  (A-founder-2026-10-14d). T-29 asserts it is on no barrel.
- "Week starts Monday" (T-31): the dates are a scroller from the first date of the window, no
  weekday columns (TASK-197). Not asserted; runbook §8 says why.
- "`Intl` constructed only in `format.ts`": repo-wide it is `src/modules/i18n` (format.ts,
  money-format.ts, time-format.ts, collate.ts) plus `src/config/locales.ts` and `modules/search`.
  T-31 asserts it over spec 009's own files.
- Andrzejki and Wigilia `fixed` rows (amendment request 2): not in `occasion-country.json`
  (spec 009 §14 A4 moved them); A13 records that.

**Artboard drifts, for a designer** (the boards lead the code on none of these; the page is right):

1. `wireframes/product-*`: the preview sentence reads "We are not taking orders yet"; shipped
   `delivery.picker.preview` is "Ordering opens soon" (spec 007 §14 A-founder-2026-10-14, move 2).
   Same on `system/components.dc.html` ("Dates are values" group).
2. `wireframes/product-*` and the sheet's summary: the status line "Ordering is not open yet";
   shipped `product.demo.heading` is "Ordering opens soon".
3. `system/components.dc.html` live cutoff line: "Order by 14:00 in Warsaw — the recipient's
   time" with an em dash; shipped `delivery.picker.live` uses a comma. The benchmarks README row
   quotes the em-dash form too.
4. `wireframes/product-*`: the card counter draws "0 / 400"; the page renders "0 / 200".
5. `wireframes/product-*` and the sheet's add-on group: "Printed card Included" (capital I) and
   "Contains food. Please check for allergies before you order."; the page prints "Printed card
   included" and no allergen line.
6. `wireframes/product-*`: the summary is headed "The price" and has no "You pay" row; the page
   prints "You pay {total}" under the rows (the sheet draws "You pay").
7. `wireframes/product-mobile`: no "What the price does not include: a vase." sentence, and "What
   we promise" drawn after the add-ons; the page has the sentence and the promise before the card.
8. `system/components.dc.html` "Photo" group: the placeholder carries the caption "Photography to
   supply · this bouquet as our florist will make it"; the shipped gallery placeholder is wordless
   (spec 043 AC-14).
9. `docs/design/benchmarks/README.md` spec 009 row: says the countdown is dropped; it returned
   after paint (spec 004 §14 A-founder-2026-10-24a item 10).

**Carry-forwards.** HOLE 10 (`/review 135` round 2) stays open: this task neither touches
`tests/e2e/chrome-honesty.spec.ts` nor adds a `data-fo-cutoff` mark. The spec 009 §7 glossary
entries (delivery, cutoff and holiday vocabulary in `content/i18n/glossary.*.md`) were outside
this task's fence and are not written. The manual VoiceOver pass and the `/seo-audit` run are
recorded as owed in the runbook §7.
