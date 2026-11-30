# TASK-131 — Sitemap child `/sitemaps/{loc}/products.xml` (spec 007 contract; listed in the locale index only when non-empty — empty in Phase 0) and link publishing: `site-links.ts` publishes the `product` id, every spec 008 card becomes an `<a>` with no markup change other than the element, crawl of every PDP `<a href>` (zero non-200, zero unpublished, BFS ≤4), spec 004 AC-14 / 007 AC-17 / 008 AC-12 + AC-21 re-run

Row: `TASKS.md` → TASK-131. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-131`; keep it current by editing this file, not the row.

## Binding

What the spec binds this task to, in the spec's own words: the resolution notes that override
defaults, the AC ids owned, the rulings from earlier reviews that apply here, the gates that must
be green. One paragraph or a short list — no restatement of the spec.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From `/review 135` round 1 (2026-10-03), HOLE 7 ACCEPTABLE, carried here:** the country shop
  root's product cards can stay unlinked (`productLinks: false` in
  `src/app/[locale]/[segment]/[child]/page.tsx:424` on PR 135's branch passed every unit test; the only card-link e2e is
  on the depth-4 listing). This task's crawl must cover the shop roots' card links.
  **Closed by TASK-131:** `tests/e2e/pdp-reachability.spec.ts` requires every PDP within four
  clicks of each locale home; a PDP linked only from a shop root's cards is reached at depth 3.
- **From TASK-131 (2026-11-28), to TASK-132:** the PDP `<head>` still emits no hreflang. When
  AC-17 adds it, build it with `productClusterPaths(page, deployment)` (the call the
  `products.xml` row makes), so the head cluster and the sitemap set are one function's output.
- **From TASK-131 (2026-11-28), T-32's sitemap half:** the row does not call `productView()`
  (it would price a 21-day grid for every one of ~2 352 PDPs on each sitemap fetch). It reads the
  same terms through `existingPageTerms()`, which `productView()` now also calls, and the same
  `ProductPageRecord.path`. A "fake provider changes page, JSON-LD and row together" test is not
  written; the shared helper is what holds them together.
- **From TASK-131 (2026-11-28), to TASK-117:** the card tile-to-link DOM-diff proof (visual) stays
  TASK-117's. TASK-131 proves the flag half in units: withdrawn, the two builders that took
  `productLinks: true` emit no `href`; `ProductCard` already renders `<article>` without one.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-11-28: `products.xml` child (`src/modules/seo/sitemap/products.ts`) registered in the sitemap tree; the PDP verdict terms gathered by one helper shared with `productView()`; unit test `tests/unit/seo-sitemap-products.test.ts`; sitemap fixtures refreshed (catalogue date moved on main) and two stale integration counts fixed.
- 2026-11-28: mega menu featured card and remembered-country prices read `isPublished(PRODUCT_LINK_ID)` instead of `true`; unit test `tests/unit/product-link-publishing.test.ts`.
- 2026-11-28: e2e crawl `tests/e2e/pdp-reachability.spec.ts`; shared crawl helpers moved to `tests/support/link-crawl.ts`.

## Result

PR [#559](https://github.com/itsahmeds/flowers-overseas/pull/559). `products.xml` is the fifth
child in `SITEMAP_CHILD_BUILDERS` (`src/modules/seo/sitemap/products.ts`): PDP existence set, the
bare URL's verdict, an hreflang set restricted to indexable locales, `<lastmod>` from copy
sign-off / retail rows / FX snapshot; empty in Phase 0, so absent from the locale index and a 404.
The mega menu's featured card and the remembered-country prices document now read
`isPublished(PRODUCT_LINK_ID)` (they passed `true`). Tests: unit `seo-sitemap-products` (10),
`product-link-publishing` (5); e2e `pdp-reachability` (4 locales, green locally against a
clean-env `next start` in 1.6 min; `shop-reachability` after the helper move also green locally).
Fixed on the way: sitemap fixtures refreshed (the catalogue date moved on main) and two stale
counts in `tests/integration/sitemap.test.ts` (the florists' static page).
