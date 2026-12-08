# TASK-117 — Gates: T-01 over all six types × four locales; card tile→link proof (unpublished id → zero product `<a>`; published → links with a DOM diff limited to the element); Phase 0 `noindex,follow` everywhere and no listing URL in any sitemap; one canonical + one hreflang cluster per page byte-equivalent to the sitemap set, `seo:validate` (hreflang) over the built set; JS-off render of grid/toolbar/pagination/prices/dates, first-load script ≤131 072 B br with no route regressing >5 KB; Lighthouse on the extended URL set (perf/a11y/bp ≥0.95, LCP <2 000 ms, CLS <0.05); axe zero serious/critical on six types × populated/empty × four locales + `/ar-XB`; visual baselines both platforms at 0.1 %

Row: `TASKS.md` → TASK-117. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-117`; keep it current by editing this file, not the row.

## Binding

Spec 008 §9 AC-12, AC-13, AC-16, AC-23, AC-25, AC-26 (and AC-1 through T-01); §10 T-01, T-12, T-13,
T-16, T-23, T-25, T-26, T-27; §2 L89 ("per indexable locale" for the Lighthouse set); §14 A7
(trailing slash redirects), A-orchestrator-2026-11-04a (AC-16 as amended: a rule-2 hub prints no
cluster; the empty hub), spec 004 §14 A-founder-2026-10-19e (motion 6 on a linking card). Test what
ships now (TASK-539/543/547, PR 641, 659/661/671 moved the code since the row was written).

## Read

- `specs/008-country-shop-category-occasion-pages.md` §0, §9, §10, §14 A7, A-orchestrator-2026-11-04a
- `docs/codebase-map.md`
- `tests/fixtures/shop/listing-urls.json`, `tests/e2e/shop-reachability.spec.ts`,
  `scripts/seo/generate-sitemap-fixtures.ts`, `scripts/client-js-budget.ts`, `lighthouserc.json`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From `/review 98` (2026-10-02; carried 2026-10-03), HOLE 2 ACCEPTABLE:** the occasions-index case
  "renders … in collator order" checks the data order, not the rendered order. Make it read the
  rendered link order from the page, and prove it red by swapping two rendered links. **Done
  (TASK-117):** red with the chips rendered reversed.
- **Left by TASK-117 (2026-12-09), for CI or a later task:**
  1. Visual baselines: `occasions-index-{desktop,mobile}`, `category-hub-empty-{desktop,mobile}`
     (`tests/visual/listing-gates.spec.ts`) and `ar-XB-shop` (`tests/visual/pseudo-rtl.spec.ts`)
     have no PNG on either platform; the `visual` and `pseudo-rtl` jobs fail on them until
     `darwin/` is taken locally and `linux/` from the `visual:baselines` label (artifact storage
     is full).
  2. The new e2e and a11y files have never run (no slot, then no Actions). First CI run may need
     selector fixes: the `/xx` unknown-locale shape, the trailing-slash 308 on every type, the
     shop root's pagination link, the tulips hub being empty in `de`/`pl`.
  3. AC-23's budget half: `/en/occasions`, `/en-gb/occasions`, `/en/poland/occasions/mothers-day`
     belong in `DEFAULT_URLS` of `scripts/client-js-budget.ts` with measured baseline bytes.
  4. AC-25: Lighthouse on `/en/occasions` (added to the set) is unmeasured.
  5. AC-12 reads "no markup change other than the element"; since spec 004 §14
     A-founder-2026-10-19e a linking card also carries motion 6's shadow frame, name line and
     heading class. The DOM-diff test allows exactly those three; a spec 008 §14 pointer is owed.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-12-09 02:25 e2e gate over the whole existence set and the tile-to-link DOM diff (a8b79dd7e).
- 2026-12-09 02:33 listing clusters for `seo:validate`, axe and visual matrices, `/en/occasions`
  joins Lighthouse and the budget list (a3726a315).
- 2026-12-09 02:45 the `/review 98` carry-forward: the occasions index's order is read from the
  rendered links.
- 2026-12-09 03:00 Actions refuses every job (billing); coordinator: local checks only, no build.
  The budget-list addition is backed out (needs measured baselines); rebased on main.

## Result

PR [#693](https://github.com/itsahmeds/flowers-overseas/pull/693). Tests only, no application code.
e2e `tests/e2e/listing-gates.spec.ts`: T-01 over all 1 032 listing URLs (4 locales x 6 types) plus
derived 404 shapes (below-floor and unobserved pairs, unknown slug and locale, cross-locale prefix,
uppercase, trailing slash); T-13 robots on every page, no listing URL in any served sitemap,
`robots.txt` byte for byte; T-16 one self canonical and a reciprocal cluster on every page; T-12
served cards are links answering 200; T-23 JavaScript-off render per type per locale. Unit
`tests/unit/listing-card-link-flip.test.tsx` (7 cases, tile vs link DOM diff, red when one allowed
difference is not undone). `seo:validate` reads `tests/fixtures/seo/hreflang/listing-clusters.json`
(78 listing rows; red when one page is dropped). a11y `tests/a11y/listing-gates.spec.ts`: 24
populated cells, 6 `/ar-XB`, 5 empty hubs, keyboard reach of sort and pagination. Visual cases for
the occasions index, the empty hub and the `/ar-XB` shop root (no baselines). Lighthouse set gains
`/en/occasions`. No build ran: the slot was held by another agent, then Actions stopped; everything
browser-side is CI's (Carry-forwards, "Left by TASK-117").
