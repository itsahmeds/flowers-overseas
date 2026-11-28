# TASK-129 — The island `DateAndTierEnhancer`: ≤2 048 B Brotli, the only client island the PDP adds, no network access of any kind (route-level network assertion + static check), no inline script, `aria-live` total announcement; JS-on total equals the server total byte for byte over every tier × date of a fixture product; first-load ≤131 072 B br with no route regressing >5 KB; spec 007 §14 amendment recording the AC-24 island exception (§13 Q5)

Row: `TASKS.md` → TASK-129. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-129`; keep it current by editing this file, not the row.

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

- **From `/review 101` round 2 (2026-10-02, TASK-125, HOLE 11 ACCEPTABLE; done in PR 558, case H9 with `stems_11`, since `stems_12` no longer exists):** add
  `withTierPrice(view, "stems_12", 0)` to the planted cases in `catalog-product-view-live.test.ts`,
  and assert the one issue path `["tiers", 0, "price", "amountMinor"]`, so that the
  `ProductViewSchema` tier check (`<= 0`, `product.ts:772`) goes red when it is weakened to `< 0`.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-11-28: row in_progress; draft PR opened.
- 2026-11-28: island follows the date (`DateAndTierEnhancer.ts`), parity unit tests, e2e network log, spec 007 §14 amendment, free-tier carry-forward test; clean-env build and `budget:client-js` green in the slot.

## Result

PR [#558](https://github.com/itsahmeds/flowers-overseas/pull/558). The product page's one island
(`CardMessageField`) now runs `useDateAndTierEnhancer()` from the new
`src/modules/ui/product/DateAndTierEnhancer.ts`: on a size or date change it copies the server's
formatted strings into every `[data-fo-tier-slot]` (each size carries `data-fo-say-total-<date>` for
every selectable date, from the view model's totals table) and shows only the chosen date's
surcharge line (`PriceSummary` renders one line per selectable fee date, the others `hidden`). No
money is computed in the browser. A single-size product's text carries the same strings, so it
follows the date too. Island 1 269 B Brotli (cap 2 048); PDP first-load 123.3 KB br (cap 130 KB),
no route regressed (`budget:client-js`, clean-env build in the slot, load ~16). Tests: unit 3 new
cases in `tests/unit/product-page.test.tsx` (every tier x every selectable date of Amber Hour in
`en` and `pl`, through `showSelection()`, equal to the server render slot by slot; a single-size
product; writes only on change), the import-graph check now covers the new file and bans timers,
H9 in `catalog-product-view-live.test.ts`; e2e `tests/e2e/product-island.spec.ts` (each size's
JS-on total equals the JS-off `?tier=` render; the network log holds only document, styles, fonts,
images and scripts; URL and history unchanged), not run locally (`next start` needs runtime
secrets), so CI's. Spec 007 §14 A-009-Q5 records the island exception.

**Carry-forwards.**
- In `preview` and `unavailable` the buy form has no `GET` submit (the "Use this date" button
  renders only in `live`), so with JavaScript off a size change cannot be submitted from the page;
  the `?tier=` URL renders right and every size's price is printed beside its radio. Whether to add
  a submit there is a design call (`docs/design/`), not built here.
- Spec 009 §5.2 names `product/DateAndTierEnhancer.client.tsx`; it shipped as a plain module with a
  hook inside the existing island boundary, so the page keeps one client component and one chunk
  (spec 004 A21 clause 5).
- `tests/unit/product-script-budget.test.ts` "mounts the product rules in `beforeFiles`" is red on
  main before this branch (its regex predates the current `next.config.ts`); untouched.
