# TASK-118 — Docs and artboards close: `docs/runbooks/shop-pages.md` (indexed), `docs/architecture.md` §2/§3 rows, codebase map, `pnpm i18n:check`, RoPA "no new processing" note, glossary, the spec 005 §14 and spec 006 §14 amendment records, `docs/design` README / both `canvas.json` / benchmark rows confirmed against the shipped pages, spec 008 §14 records

Row: `TASKS.md` → TASK-118. Spec `specs/008-country-shop-category-occasion-pages.md` §12 task 14,
the last build task of spec 008. Branch `task/TASK-118-listing-docs-close`.

## Binding

- **AC-27** (§9 L297): the §12 artboards exist, are in both `canvas.json` files and the
  `docs/design/README.md` table, pass `tests/unit/design-docs.test.ts`; the six component drawings
  are on `system/components.dc.html` and exported by `src/modules/ui`; the shipped pages match
  their block order, states and copy. Test **T-28** (§10 L331).
- **AC-28** (§9 L298): `docs/runbooks/shop-pages.md` exists and is indexed; `docs/architecture.md`
  §2/§3 list the routes and module surfaces; `codebase:map --check`, `i18n:check`,
  `specs:index --check` green; the RoPA "no new processing" note; the two §5.1 amendment requests
  recorded in spec 005 §14 and spec 006 §14. Test **T-29** (§10 L332).
- §2 "Docs" names the runbook's content: how a category becomes a page, how a country's shop goes
  live, how to read an existence-rule failure, what the CI step-summary counts mean. §7: the
  category, occasion and tier vocabulary goes into `content/i18n/glossary.{locale}.md`. §8: a
  manual VoiceOver pass on the country shop root is recorded in the runbook. §11: a `/seo-audit`
  run over the listing set is a phase-gate item recorded in the runbook.
- Work order 2026-12-08 (`wo-1208`): document what main does today where it moved on since
  September (spec 043, spec 004 §14 A-founder-2026-10-24a, PRs 635/637/638); fence: the runbook
  and its index, architecture rows, the RoPA note, the glossary, the spec 005/006 §14 records
  only, the two tests, this brief, the row, the codebase map. No artboard edits.

## Read

- `specs/008-country-shop-category-occasion-pages.md` `## 0. Index`, §2, §5.1, §8, §9 AC-6/27/28,
  §10 T-28/T-29, §12
- `docs/design/README.md` page-type table and the "where the sheet and the code differ" rows
- `src/modules/catalog/listing.ts`, `src/modules/catalog/ui/*Page.tsx`, `seed/check.ts`

## Carry-forwards

- **From `/review 89` (2026-09-21), parked in TASK-110/111 for this runbook:** the APFS casing
  warning (never curl a mis-cased URL against a local `pnpm start` you are measuring). Written
  into `docs/runbooks/shop-pages.md` §7 and pinned by T-29.

## Escalations

_None recorded._

## Progress

- 2026-12-08: T-28 parity test (`tests/unit/listing-artboard-parity.test.tsx`), pushed, draft PR 651.
- 2026-12-08: runbook, index, architecture §2/§3, RoPA note, glossary en/de/pl, spec 005 §14 A8 and
  spec 006 §14 A12 records, T-29 (`tests/unit/shop-pages-docs.test.ts`), pushed.
- 2026-12-08: benchmark-row check added to T-28; codebase map regenerated; gates run.

## Result

PR [#651](https://github.com/itsahmeds/flowers-overseas/pull/651). Two unit files, docs only, no
application code:

- **T-28** `tests/unit/listing-artboard-parity.test.tsx` (61 cases): the twelve listing artboards
  exist, both canvases place them, the README's plan/05 rows 6, 7, 8, 10, 13, 14 name each pair;
  one filled benchmark row per listing and hub pair; the six components are on the `ui` barrel and
  the copy each renders (sort form, pagination, count line, from-price, inclusive wording, example
  label; the empty state on `country-shop-desktop`) is drawn in the catalogue's words; and the six
  page types, rendered from the real view model and `messages/en.json`, show a list of message
  keys in the same order as both of their artboards, plus shared copy word for word. The colour
  and banned-word half of AC-27 is `tests/unit/design-docs.test.ts`, run green.
- **T-29** `tests/unit/shop-pages-docs.test.ts` (13 cases): runbook indexed and sectioned; its
  floor (6) and page size (24) are the code's; its step-summary table explains exactly the eight
  columns `existenceSummaryMarkdown()` prints; architecture §2/§3 name files that exist; the RoPA
  note; the two amendment records name functions and `seed:check` rule ids that exist; the
  glossary names real keys and quotes the shipped `de`/`pl` words.
- Mutations watched red: a board's "How we sort" renamed (1 red), `shop.cta.chooseCountry`
  changed in `en.json` (4 boards red), the runbook index row removed, a step-summary column
  renamed, the RoPA note's last sentence changed (3 red). All restored, all green.
- No build: the parity test renders the page components directly, so nothing needed the slot.

**What changed since the September row (main moved on), and is documented as main does it now:**
the card in a country renders "from {price}" (spec 008 AC-6 as amended by spec 004 §14
A-founder-2026-10-24a); hubs show core products, no money and the chooser; 24 per page; the v2
component sheet. **Row items not applied:** "spec 008 §14 records" (the fence allows the spec
005/006 records only) and any artboard redraw (no artboard edits in this fence).

**Carry-forwards (parity differences found; for a design task):**
1. Country listing state line: the boards draw "Prices include VAT and delivery", the page renders
   `nav.utility.pricesInclude` "Prices include delivery and VAT".
2. The card price on the six country boards and the sheet's "Product card" group is drawn without
   "from"; the code renders `catalog.price.from` (the README's 2026-10-24 difference row covers it
   in general; the drawings are not redrawn).
3. `ListingEmpty` is no longer on `system/components.dc.html` (dropped with the v2 sheet); it is
   drawn only on `country-shop-desktop`.
4. `shop.toolbar.disclosureWithMargin` (spec 045 margin preference) is drawn nowhere.
5. The VoiceOver pass on the country shop root (spec 008 §8) is owed, marked "Not yet run" in the
   runbook §6; the `/seo-audit` run is owed after the indexing flip.
