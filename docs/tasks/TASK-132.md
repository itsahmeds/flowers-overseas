# TASK-132 — Gates: one canonical per PDP (absolute, lowercase, no trailing slash, parameter-free, self-referencing, no cross-country/cross-locale) + hreflang cluster equal to the sitemap set with `x-default → /en`, no `en-150`, no alternate for an unslugged/unreviewed locale, `seo:validate` (hreflang) over the built set; Lighthouse on one PDP per locale (perf/a11y/bp ≥0.95, LCP <2 000 ms, CLS <0.05); axe zero serious/critical on three picker states × four locales + `/ar-XB` with keyboard traversal and the live-region assertion; visual baselines both platforms at 0.1 % (three states, no-photo, sticky summary, `/ar-XB`)

Row: `TASKS.md` → TASK-132. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-132`; keep it current by editing this file, not the row.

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
- **From `/review 135` round 1 (2026-10-03), HOLE 2 ACCEPTABLE, carried here:** the product
  page's canonical (`src/app/[locale]/[segment]/[child]/[grandchild]/page.tsx:253`, on PR 135's
  branch until it merges) has no test; the breaker's mutation passed every unit case it ran. AC-17's gate
  must go red when it changes. Hreflang on product pages (not emitted yet) is also this task's.

- **To TASK-434 / CI (2026-11-28, TASK-132):** the browser gates were written, not run locally
  (founder: expensive gates go to the later test pass). Owed: the Lighthouse run on the four new
  PDP URLs; the axe run over the added `unavailable` URLs (en-gb, de, pl, ar-XB), the live picker
  on `/dev/components` and the two keyboard tests; the e2e PDP block in `seo-canonical.spec.ts`;
  and the first `product-{desktop,mobile}-ar-XB.png` baselines on both platforms.
- **Live picker in four locales (2026-11-28, TASK-132):** no served build has a florist, so the
  `live` state cannot be audited per locale on a PDP. It is audited on `/dev/components` (the same
  `DeliveryDatePicker`, x-default locale) and asserted in the unit suite; the per-locale live audit
  waits for the first operational destination.
- **Red on main, not this diff:** `tests/unit/product-script-budget.test.ts` "mounts the product
  rules in `beforeFiles`" fails on `origin/main` (`next.config.ts` moved under it).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-11-28: `productHreflang()` shared by the PDP head and `products.xml`; unit tests; Lighthouse
  URL set; a11y and visual specs written; clean-env build 0, `seo:validate` 0.

## Result

PR #563. `productHreflang()` (`src/modules/catalog/product.ts`) is the one hreflang set of a PDP's
bare URL, built from `productClusterPaths()` (now private) by `alternatesFor()`; the product head
(`src/app/[locale]/product-route.tsx`) and the `products.xml` row both print it, so they cannot
disagree. Parameterised URLs announce none. The canonical stays `canonicalFor(view.path)` and is now
tested. Unit: `tests/unit/product-head-seo.test.ts`, 8 cases (canonical on one page per locale x
destination = 28 heads, the `?tier=`/`?date=` variants, Phase 0 no alternates, head = sitemap row
with the exact five-entry English set and `x-default -> /en`, no `de`/`pl`, no alternate for a
missing slug, `validate-hreflang` over every announced cluster). Written for CI and TASK-434: the
four PDPs in `tests/fixtures/seo/lighthouse-urls.json`, the a11y additions and keyboard tests in
`tests/a11y/product-page.spec.ts`, the PDP block in `tests/e2e/seo-canonical.spec.ts`, the `/ar-XB`
visual in `tests/visual/product.spec.ts`. Clean-env `pnpm build` 0 and `pnpm seo:validate` 0 in the
build slot (load 4 at start, 11 at end).
