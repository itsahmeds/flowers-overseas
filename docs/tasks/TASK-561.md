# TASK-561 — Category and occasion listings take curation positions from only the first N places of the country's name order, so most cards fall back to SKU order: give every card its true curation position

Row: `TASKS.md` → TASK-561. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-561`; keep it current by editing this file, not the row.

## Binding

Category and occasion listings must place each product at its real curation position in the country's order, not only the first N. Fix the position lookup so every card gets its curation position; the order stays band, photo, curation, SKU (spec 045 A-orchestrator-2026-12-09f). Update the order fixtures on purpose and add a case with more products than N that is red on today's main. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-09: `inDefaultOrder` ranks against the whole `curatedProducts()` list; two TASK-561 cases in `tests/unit/margin-listing-order.test.tsx`, red on main. 
- 2026-12-09: three listing schema fixtures regenerated; plants page last two cards now Olive Sapling, Peace Lily (unit + e2e). Gates green; PR 714 ready.

## Result

PR #714. `inDefaultOrder` (`src/modules/catalog/listing.ts`) now ranks a country page's products
against the country's whole `curatedProducts()` order, not its first `products.length` places, so
every category and occasion card holds its real curation position; "Our order" stays band,
photograph, curation, SKU, and the shop root (already the whole list) and the price-sorted fixture
do not move. Tests: unit, two new cases in `tests/unit/margin-listing-order.test.tsx` (Poland
roses and Mother's Day: country larger than the page, more than one card beyond place N, cards
equal photograph-first whole-country curation), red on `main` at 77d4139. Fixtures updated on
purpose: `tests/fixtures/seo/schema/listing-country-category.json`, `…-category-page-2.json`,
`…-country-occasion.json` (regenerated with `WRITE_SCHEMA_FIXTURES=1`); the plants page's last
two cards are now Olive Sapling, Peace Lily in `tests/unit/catalog-photo-first.test.tsx` and
`tests/e2e/photographs-first.spec.ts`. No build run (order only, no markup change).

Carry-forward: the Linux visual baselines of the country category and occasion pages
(`country-category-desktop`, `country-occasion-desktop`, `laptop-country-category`, and any other
that shows these grids) show the old card order; the `visual:baselines` label is on the PR, and
its artifact must be committed before `visual` passes.
