# TASK-406 — Margin preference on: flag `ranking.margin_preference` (default on, its toggle invalidates every `catalog:{iso2}`), `defaultOrder(products, bands)` (band, photo, curation, SKU) in listings and `topProductsForPrebuild`, the two `WithMargin` disclosure keys on results and listings, the florist-copy word scan, no band in any browser view model

Row: `TASKS.md` → TASK-406. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-406`; keep it current by editing this file, not the row.

## Binding

**2026-12-09:** the open question that blocked this task is settled by the delegated ruling A-orchestrator-2026-12-09f (PR 698). Read that amendment first; where it and anything below disagree, the amendment wins.

- **Approval.** Spec 045 approved by the founder 2026-10-24 ("search ok, strong boost"), as amended by §14 A-orchestrator-2026-10-24 (design PR 404): no default search country, a search with no country goes through the chooser (spec 004 §14 A-founder-2026-10-24a, AC-73), "Did you mean" only on zero results, the header search is an icon opening a panel form. §13 Q14 and Q15 are open; their defaults bind until the founder answers. Build from the spec text on `main` once PR 404 has merged.
- **Self-review (founder 2026-10-22):** `## Self-review` in the PR with every owned AC at file:line and its test, the mutation that turned each AC assertion red, and, where the class keeps the breaker, the awkward cases. CI green on the head SHA. `pnpm gates:cheap` block pasted.
- **Countries are data** (founder 2026-10-24): no country literal, no `DEMO_DESTINATION_ISO2`, no `defaultSearchDestination` under `src/modules/search/` or the search routes. Never read IP, `cf-ipcountry`, `Accept-Language` or `fo_dest` to decide what to show (ADR-0006).
- **Feature PR.** TASK-405 and TASK-406 are one feature PR by one backend agent on branch `task/TASK-405-margin-preference`. Class (DoD §4): keeps the breaker (pricing order, migration, legal disclosure text).
- **Copy headroom is zero (spec 003 A17):** add only the keys spec 045 §7 lists for this PR, with `de` and `pl` drafts `reviewed: false`; the founder records the `en` texts with `record-approval` on the branch before merge; never set `reviewed: true` yourself; print `i18n:check`'s `en` and `en-gb` shares before and after. No em dash, no voice-ban word, no "popular", "bestseller", "recommended".
- AC-20 (T-20): with the flag on, listings order margin band, then approved photograph, then curation, then SKU; `ItemList` equals the cards; with every band 0 the order equals `main`'s byte for byte; price sorts unchanged; the flag off equals the all-zero order; the toggle invalidates every `catalog:{iso2}` once.
- AC-21 (T-21): one closed `[data-fo-ranking-disclosure]` `<details>` per page; `search.ranking.disclosureWithMargin` on results and `shop.toolbar.disclosureWithMargin` on listings and hubs with the flag on, the plain keys with it off. The founder's `record-approval` on the branch is part of the AC.
- AC-19, AC-22, AC-35, AC-36 as worded. AC-19's suggest-JSON clause is re-run in TASK-409 once the endpoint exists.
- **Spec drift to settle before building:** spec 008 AC-9 on `main` (A-founder-2026-10-24a) reads "approved photograph first, then margin band"; spec 045 ("strong boost", §2.5, §5.5) puts margin before the photograph. Spec 045 §5.5's pointer amendments (specs 005, 008, 012, 012b, 030b, 043, 004) are spec-writer work that lands before this task starts. TASK-390 builds the listing order with every band 0, where both readings agree.
- Florists are never offered placement: the AC-22 word scan covers florist copy in three locales and the outreach sources.

## Read

- `specs/045-site-search.md`: `## 0. Index` first, then only the sections named here
- `docs/codebase-map.md`
- spec 045 §2.5, §2.6, §5.5, §8 (ranking transparency), Appendix A, AC-19 to AC-22, AC-35, AC-36
- `specs/008-country-shop-category-occasion-pages.md` AC-9, `src/modules/catalog` listing order, spec 012's flag registry

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-02 (self-review, blocked on the escalation above): AC-20's listing half (`defaultOrder`
  with the band first in listings and `topProductsForPrebuild`, the three Poland listings' order
  and `ItemList` with fixture bands, the flag-off equality) and AC-21's listing and hub half
  (`shop.toolbar.disclosureWithMargin` in `<main>` with the flag on). The key and its `de`/`pl`
  drafts exist (`retained: true` in `messages/en.meta.json` until it renders).
- 2026-12-02 (self-review): AC-21's founder `record-approval` of the two `en` texts
  (`search.ranking.disclosureWithMargin`, `shop.toolbar.disclosureWithMargin`) on the branch before
  merge: founder's step, listed under "Copy awaiting approval" in PR #613.
- 2026-12-02 (self-review): AC-19's HTML scans of the three country listings and the suggest JSON,
  and AC-35/AC-36's e2e halves (JavaScript off) are CI's e2e; the unit halves are in
  `tests/unit/margin-preference.test.tsx` and `tests/unit/search-rank.test.ts` (TASK-402).
- 2026-12-02 (self-review): AC-22's "repository's florist outreach sources": no outreach source is
  tracked in the repository (the kits live outside git), so the scan covers the four florist
  namespaces in `en`, `de` and `pl` and the florist portal sources only.
- 2026-12-09 (self-review, PR #705): the two `en` texts (`search.ranking.disclosureWithMargin`,
  `shop.toolbar.disclosureWithMargin`) are still `reviewed: false`; amendment item 4 has the
  orchestrator record them with `record-approval` (`reviewedBy` "founder (delegated)") before merge.
- 2026-12-09 (self-review): `main`'s country category and occasion pages take curation positions
  from only the first `products.length` places of the country's collation (`inDefaultOrder`), so
  most of a category ties and falls back to SKU order, not spec 005's collation. Kept byte for byte
  (AC-20); fixing it is a new task row (it reorders cards, e.g. Peace Lily and Olive Sapling).
- 2026-12-09 (self-review): hubs draw no "How we sort" at all (no board draws one), so AC-21's hub
  clause holds as "no `WithMargin` value on a hub"; spec 043 AC-40's hub `<details>` is not built.
- 2026-12-09 (self-review): the product page's related row (`relatedFor`) reads
  `topProductsForPrebuild()`, now band first, then partitions photographs first; it carries no
  "How we sort". Every band is 0 until real florists price real bouquets.
- 2026-12-09: `tests/unit/catalog-barrel.test.ts` "exports exactly the documented surface" fails on
  `main` already (`dateSurchargeLabelKey` exported, not listed); not this task's.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-02 (implementer, to the orchestrator and the spec writer): spec 045 §5.5's pointer
  amendments are not on `main`. Spec 008 AC-9 still reads "approved photograph first, then margin
  band high first" while spec 045 §2.5 ("strong boost") puts the band first, and spec 043's
  "How we sort" criterion still names `shop.toolbar.disclosure` only. Which order do listings
  use, and may listings render `shop.toolbar.disclosureWithMargin`? `open`. Until it is answered
  the listings read **no** stored band (every listing band 0, `src/modules/catalog/listing.ts`
  `inOurOrder`), so their order is `main`'s byte for byte and `shop.toolbar.disclosure` stays the
  true sentence; search reads the stored bands and shows `search.ranking.disclosureWithMargin`.
  **Answered 2026-12-09** by spec 045 §14 A-orchestrator-2026-12-09f (PR 698): band first on
  country listings, `shop.toolbar.disclosureWithMargin` there with the flag on, hubs plain.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: flag `ranking.margin_preference` (global, on, `catalog_all` dirty kind: one
  `catalog:{iso2}` per country), the results page's flag-selected disclosure, the two `WithMargin`
  keys with `de`/`pl` drafts, AC-19/AC-21/AC-22 unit tests green. Listing half escalated.
- 2026-12-09: listing half built to A-orchestrator-2026-12-09f (PR #705): band first in "Our
  order" and `topProductsForPrebuild`, the three country listings' flag-selected sentence, tests.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #613 with TASK-405. Built: the flag (`src/config/feature-flags.ts`, `catalog_all` in
`src/lib/flags.ts`), `marginPreferenceOn()` and the flag-aware `rankBandsFor`, the results page's
"How we sort" choosing `search.ranking.disclosureWithMargin` or `search.ranking.disclosure`, the
two `WithMargin` keys (`en` per spec 045 §2.6, `de`/`pl` machine drafts), the florist-copy scan,
the strict-schema refusals. Unit: `tests/unit/margin-preference.test.tsx` (11). `i18n:check` `en`
unreviewed share 0.1117 before, 0.1136 after; `en-gb` 0.1128 before, 0.1147 after. Not built
(escalated, carry-forwards above): the listings' band-first order and listing disclosure, and the
founder's `record-approval`. Row stays `in_progress`.

PR #705 (2026-12-09), the listing half. `compareOurOrder` (`src/modules/catalog/our-order.ts`) now
compares band, photograph, curation, SKU; `listingView` reads `marginPreferenceOn()` once and, on
a country listing, the stored bands (`rankBandsFor`, moved to `src/modules/catalog/rank-bands.ts`),
and carries `marginInOrder` (a boolean, never a band) so `listingHowWeSort()`
(`src/modules/catalog/ui/listingHead.ts`) picks `shop.toolbar.disclosureWithMargin` or
`shop.toolbar.disclosure` on the shop root, country category and country occasion; hubs carry none.
`topProductsForPrebuild` moved to `listing.ts` and is the country's "Our order";
`curatedProducts()` (`read.ts`) is the bare collation, so price sorts never move with a band.
`shop.toolbar.disclosureWithMargin` lost `retained: true` (it renders now). Unit: new
`tests/unit/margin-listing-order.test.tsx` (18: AC-19, AC-20, AC-21 incl. hubs); updated
`listing-facets` (comparator band first), `catalog-read`, `catalog-listing`,
`catalog-product-routes`, `catalog-barrel`, `margin-preference`. No new copy key, no migration,
no build run (no new page or budget). Owed: the orchestrator's `record-approval` of the two `en`
texts, the e2e halves (carry-forwards above).
