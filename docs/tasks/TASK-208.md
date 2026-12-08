# TASK-208 — Spec 010 gates: the checkout e2e with JS on and off in `en-gb` and `pl`, axe in four locales, visual baselines per step desktop and mobile, the client-JS budget, the PII scan of URLs, logs and Sentry, and the Cloudflare bypass check on staging

Row: `TASKS.md` → TASK-208. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-208`; keep it current by editing this file, not the row.

## Binding

- `specs/010-checkout.md` §12 task 8: the one gates task of spec 010, so the page tasks do not each run Lighthouse, axe and visual. Owns **AC-31, AC-34, AC-37, AC-38 (budget half), AC-39 (baseline half)**; tests **T-31, T-34, T-37, T-38 (budget half), T-39**.
- **Suites:** the checkout e2e with JS on and off in `en-gb` and `pl`; axe on each step, its error state and the confirmation in four locales; a keyboard-only demo order; computed 16 px inputs and 44 px targets; 200 % zoom at 390 px with no horizontal scroll; visual baselines for each step, its error state, the confirmation and the closed state, desktop and mobile, `en-gb` and `pl`; `pnpm budget:client-js` for the checkout route (islands at most 4 096 B Brotli, within the 131 072 B first load) and no request to `js.stripe.com`.
- **PII (AC-34):** across the journey in two locales no URL, captured log line or scrubbed Sentry event carries the token, an email, a name, a phone, an address line, a postcode, the card message or the signature; `step` is the only query parameter.
- **Cloudflare (AC-31):** on staging the three checkout paths answer `cf-cache-status` `BYPASS` or `DYNAMIC`, and a cached PDP answers `HIT` with no `Set-Cookie`.
- CI gains the checkout e2e, a11y, visual and budget suites as required checks. Take the build slot only for the new baselines, and say so in `## Result`.
- **The 5-second p95 (spec 010 §12 task 8; `/review 191` nit 5):** re-record it here from the real place-order submit on staging, 20 runs, in the PR. AC-25 stays TASK-202's, measured from `place()`.
- **Class:** not review-only (`CLAUDE.md` DoD §4): CI gates and the PII scan. `/review` and `/break` both run.

## Read

- `specs/010-checkout.md`: `## 0. Index`; §5.4; §8; §10; §11 (CI); §9 AC-31, AC-34, AC-37, AC-38, AC-39; §12 task 8.
- `specs/040-hosting-railway-cloudflare.md` §5.4 (the cache rules); the baselines follow `docs/design/wireframes/checkout-{desktop,mobile}.dc.html` and `docs/design/wireframes/confirmation-{desktop,mobile}.dc.html` (PR 189; `docs/design/audits/2026-10-05-round-2.md`), as completed by the spec 010 design pass.
- `docs/codebase-map.md` (the e2e, visual and a11y layers under `tests/`).

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/plan-tasks` (2026-10-05, after PR 189 merged):** the merged round-2 `checkout-*`, `confirmation-*` and `product-*` boards (`docs/design/audits/2026-10-05-round-2.md`) draw the round-2 layout (segmented steps, the form as a white letter, the recap) and a demo guard band reading "This is a demonstration. No order is placed and no card is charged.", but carry none of spec 010 Appendix A's state strings: no "Use sample details", inline privacy notice, demo calendar heading, price-changed, date-gone, daily-cap, closed or expired state, "Place demo order", demo confirmation or "no longer available"; the product board's preview state draws the "Ordering is not open yet" status pill, not "Try a demo order" (checked by a text search of the merged files). Those states need a spec 010 design pass (`/design 010`, spec 010 §12's artboard list) merged before this task is dispatched (`CLAUDE.md`: no page is built from a description alone). The guard band's wording differs from Appendix A's banner and goes to the founder with that pass.
- **From `/plan-tasks` (2026-10-22):** spec 010 §14 A3.5 left AC-50 with no owner; it is this task's: the `checkout.coverage_refused` log line, the capture-logger journey and the Sentry fixture hold no postcode, town or date; no checkout URL carries the postcode; no PDP, shop route or module they render imports `canServe` or the coverage seam.
- **From `/plan-tasks` (b) (2026-10-22):** spec 010 §14 A-founder-2026-10-22 adds the basket to every suite: the rewritten AC-34's scan half (two-line, two-locale journey), AC-71's Lighthouse half, AC-72's staging half (`cf-cache-status` on `/basket` after the founder's Cloudflare rule), AC-79 (axe matrix, keyboard-only basket run, baselines). Waits for TASK-349.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-10-24: orchestrator ruling: the checkout e2e runs in CI's `e2e` job against a Postgres 16 service (migrate, `db:seed --insert-only`, `checkout.open` on for PL by a CI-only SQL step), serving the same build a second time on port 3100. `tests/e2e/checkout-journey.spec.ts`: product page to confirmation in `en-gb` and `pl`, JS on and off, both e2e projects (12 cases), axe (wcag2a/aa, 21a/aa) on each step and the confirmation on desktop with JS on, the URL scan for personal values and query keys, the gone state, Enter continues. Run locally against `next dev` with a local PG: 12 passed; Enter case red with the default button removed. Not done: visual baselines per step, the four-locale axe matrix (de, ar-XB), `budget:client-js` for the checkout route, the log and Sentry PII scan, the Cloudflare staging check, the 20-run p95, and the basket additions (TASK-349).

- 2026-12-09: the rest of the suites, on branch `task/TASK-208-checkout-gates-dec` (PR in the row).
  `tests/e2e/checkout-gates.spec.ts` (axe in `en`, `en-gb`, `de`, `pl` on each step, its error state
  and the confirmation, both projects; keyboard-only demo order; 16 px inputs and 44 px targets;
  200 % zoom at 390 px; per-step first-load budget; no Stripe request; baselines per step, error,
  confirmation and closed state, desktop and 390 px, `en-gb` and `pl`), `tests/e2e/basket-gates.spec.ts`
  (AC-79: axe matrix on the basket and a two-line order, keyboard-only basket run with focus after
  Remove and one live region, Remove and Basket-link targets, baselines),
  `tests/e2e/checkout-edge.spec.ts` (AC-31, AC-72 staging half; skips without `STAGING_URL`),
  `tests/integration/checkout-pii.test.ts` (logger spy and Sentry `beforeSend` fixture over a
  two-line journey in `pl` and `en-gb`), `tests/unit/checkout-coverage-imports.test.ts` (AC-50 import
  scan), the server-log scan in `checkout-journey.spec.ts`. All green locally against a DB-backed
  `next start` on 3100 (scratch PG16, build slot held for the build and the Playwright runs).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

**2026-12-09 (this branch):** the suites above; local proof only, because GitHub Actions refused
every job from 2026-12-08 21:39 UTC (billing). Local, against a DB-backed `next start` (scratch PG16,
build slot held for `next build` and Playwright): 45 e2e passed, 7 skipped (staging and keyboard
cases on mobile); 4 integration and 3 unit passed. Per-step first load of the checkout: 128 737 B
Brotli (budget 131 072), confirmation 124 164 B. No workflow file changed: the new suites live in
`tests/e2e/` and run in the existing `e2e` shards, which already serve the DB-backed origin and write
the 3100 server log the journey now scans.

Findings (bugs in merged work, not fixed here; each wants a task row):
- **AC-37 reflow fails:** at 195 px (200 % of 390) every step is wider than the screen, 15 px on
  step 1 up to 76 px on the confirmation (the step form keeps `px-[34px]` and its rows' minimum
  widths). The case is `test.fail` with the numbers; it turns red the day the layout is fixed.
- **Untranslated copy:** `messages/pl.json` and `messages/de.json` line 497 (`…included`, the
  basket summary note) still read "Each price includes VAT and delivery to its address."
- **AC-34 query rule:** the start route's closed state uses `?closed=` and `&product=` on
  `/{locale}/checkout` (TASK-531), outside the `{step, line}` set; not personal, but the AC's letter.

Carry-forwards:
- **Linux baselines (AC-39, AC-79):** 26 per platform; none committed (darwin ones are not the gate).
  The first CI run of the `e2e` shards writes them as `-actual.png` in `test-results/` of the
  failure artifact; look at each, copy them to `tests/e2e/__screenshots__/e2e-{desktop,mobile}/linux/`,
  re-run. The `visual:baselines` workflow cannot make them: its build has no database.
- **CI** has not run any of this (Actions down).
- **Staging (AC-31, AC-72 staging half):** run `checkout-edge.spec.ts` with `STAGING_URL` when staging
  is unstuck; the PDP `HIT` half needs `EDGE_HIT_URL` at the cutover.
- **The 20-run p95** from the real place submit on staging: not recorded (staging stuck).
- **AC-39 `test`/`live` step 3 at 390 px with no bar** and **AC-71's Lighthouse half**: not here;
  TASK-265 (spec 013 gates) owns step 3's pay baselines.
- **AC-50 log line:** `checkout.coverage_refused` is not emitted anywhere (checkout does not call
  `canServe` yet, AC-48/49); the logger and Sentry scans carry the postcode, town and date markers.
  The import scan notes the orders barrel reaches the shop pages through `modules/analytics/record.ts`
  (a pass-through, no call).

Earlier: partial, on PR 400 (https://github.com/itsahmeds/flowers-overseas/pull/400): the CI e2e job with a Postgres-backed origin and `checkout-journey.spec.ts` (AC-34 URL half, T-29, T-33, T-68 single delivery, axe in `en-gb` and `pl`). Adds about a minute (service, migrate, seed) plus about two (the spec) to the `e2e` job only. Left for this task: visual baselines (AC-39), the four-locale axe matrix and keyboard-only run (AC-37), `budget:client-js` (AC-38), the log and Sentry scan (AC-34, AC-50), the Cloudflare staging check (AC-31), the p95, and the basket additions after TASK-349.
