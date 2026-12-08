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
  rendered link order from the page, and prove it red by swapping two rendered links.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-12-09 02:25 e2e gate over the whole existence set and the tile-to-link DOM diff (a8b79dd7e).
- 2026-12-09 02:33 listing clusters for `seo:validate`, axe and visual matrices, `/en/occasions`
  joins Lighthouse and the budget list (a3726a315).
- 2026-12-09 02:45 the `/review 98` carry-forward: the occasions index's order is read from the
  rendered links.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
