# TASK-578 — Overnight QA journeys (founder, 2026-12-10: "run some tests... act like a user... internal user... owner... florist... test everything"): add `.github/workflows/qa-sweep.yml` (workflow_dispatch and a `qa:sweep` PR label) that migrates and seeds a Postgres service, builds and starts the app, and runs the whole e2e and a11y suites plus new persona journeys under `tests/e2e/qa/` (buyer order to confirmation in two locales, staff orders desk via captured sign-in mail, florist portal accept and deliver, owner go-live flip), without the `test-unit` gate, uploading the HTML report

Row: `TASKS.md` → TASK-578. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-578`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10, overnight: "run some tests. Act like a user, going through the website, test everything... Then act like a internal user, then act like the owner, have different user roles... a florist... test each and every feature". Recorded as delegated scope (blanket approval 2026-10-31).

1. `.github/workflows/qa-sweep.yml`, triggered by `workflow_dispatch` and by the `qa:sweep` label on a PR. Reuse ci.yml's Postgres service, migrate and `db:seed` steps and its preview build/start action; do not depend on `test-unit` or `pages-check`. Never touch `ci.yml`'s gate logic. MAILER=capture so sign-in links come from `GET /api/internal/mail-capture`. Payments in the existing test or demo mode only; no real keys, no outside services.
2. Run the existing `tests/e2e` and `tests/a11y` suites (desktop and mobile projects) and the new journeys; `continue-on-error` per suite so one red does not hide the rest; upload the Playwright HTML report, traces and screenshots as artifacts; write a job summary listing every failed test with its file.
3. New persona journeys in `tests/e2e/qa/`, each citing its owning spec AC in the test title: (a) buyer, en and de: home to product to date to card message to checkout to a paid test order to the confirmation and tracking page; (b) buyer edge cases: past or unavailable date, card message with emoji and RTL text at the length limit, currency switch mid-checkout, back button after payment, double submit; (c) staff: sign in by captured link, open the orders desk, find the order from (a), view it, try an illegal transition and see it refused; (d) florist: sign in to the vendor portal, see only their own orders, accept, mark delivered; another florist cannot open that order (expect 403 or 404); (e) owner: flip a corridor or partner live in admin and see the shop change without a deploy; (f) anonymous: every admin and vendor URL redirects to sign-in, every API mutation without a session is refused.
4. A journey that fails because the app is wrong stays red and is listed in `## Result` with the failing assertion; do not weaken an assertion to go green. A journey that cannot run in CI (needs a real provider) is skipped with the reason in the test.
5. Dispatch the workflow on your branch, read the result, and report every failure in `## Result` as a finding: title, test, assertion, suspected file. The orchestrator turns them into rows.
Work order `.claude/state/wo-1208.md`. Only touch: `.github/workflows/qa-sweep.yml`, `tests/e2e/qa/**`, `tests/support/**` (new helpers only), `docs/runbooks/qa-sweep.md`, `docs/tasks/TASK-578.md`, the TASK-578 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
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

- 2026-12-10: workflow, six journey files, `tests/support/qa-sweep.ts` and the runbook pushed on
  PR 758 (draft). Dispatch is refused until the file is on `main` (HTTP 404), so the sweep runs on
  the `qa:sweep` label. Next: read run 1, fix test-side failures, up to four runs.
- 2026-12-10: runs 1 to 3 read; test-side errors fixed after runs 1 and 2; run 3 leaves two app
  findings in the journeys plus the existing-suite reds below. Done; `in_review`.

## Result

PR 758 adds `.github/workflows/qa-sweep.yml` (the `qa:sweep` label or, once on `main`,
`workflow_dispatch`), six persona journey files under `tests/e2e/qa/` (15 tests), the helper
`tests/support/qa-sweep.ts` and `docs/runbooks/qa-sweep.md`. `ci.yml` is untouched. Three runs:
48413882883, 48429768804, 48437008365 (run 4 not needed: the existing suites gave the same
failures in all three; the journeys' last reds are app findings). Nothing was built or run in a
browser locally; local gates were `typecheck`, `eslint` and `prettier --check` on the touched
files, `i18n:check`, `check:no-db` and `codebase:map --check`, each exit 0.

Run 48437008365 (head `747c6d9`), tests per suite (passed / failed / flaky / skipped):

| Suite | Passed | Failed | Flaky | Skipped |
|---|---|---|---|---|
| e2e (3 shards, desktop + mobile) | 3388 | 298 | 1 | 1191 |
| a11y | 374 | 6 | 0 | 0 |
| visual | 145 | 0 | 0 | 0 |
| journeys (`tests/e2e/qa`) | 11 | 3 | 0 | 1 |

The failed counts above count each retry-exhausted project result. Below, each test is listed
once, with the projects it failed in. The existing-suite failures are the same set in all three
runs, except `locale-not-found.spec.ts`, which reached the branch with the rebase before run 2.
Not triaged: a red can be an app defect or a test left behind by a later design change. The
suspected file is a pointer, not a diagnosis.

### Findings from the persona journeys (app-side; the tests stay red)

1. **Step 1 saves a past delivery date.** `tests/e2e/qa/buyer-edges.spec.ts:71` "a past delivery
   date posted for step 1 is refused (spec 010 AC-19)". Assertion: "the step after a past date",
   expected `recipient`, received `card`. Suspected: `src/modules/checkout/steps.ts` (the recipient
   step, about L553-581) checks `planDateRefusal` for plans only. No `dateRefusalReason` or
   `lineDateStatus` check runs on the posted `deliveryDate`, so yesterday is saved on the line.
2. **Mail sent from a server action never reaches the e2e mail capture.**
   `tests/e2e/qa/buyer.spec.ts:72` "en: home to shop to product to a demo order, its confirmation
   and its tracking page (spec 010 AC-29, spec 018 AC-8, AC-3)", and the same test in `de`.
   Assertion: "a new mail to qa.buyer.a-en…@example.com matching /en/track/…" timed out after
   20 s. The origin's log says `tracking.lookup` `outcome: sent`. Suspected:
   `src/modules/notifications/mailer.ts`. The capturing mailer keeps `captured` as module state.
   The tracking lookup sends from a server action, and `/api/internal/mail-capture` reads from a
   route handler, so each Next layer may hold its own copy. Sign-in mail sent from route handlers
   (`/admin/api/auth/request`, `/vendor/api/auth/request`) is read back fine. Effect: the e2e suite
   cannot read tracking-link mail, and the tracking page was not reached from a lookup.
3. **Declared skip:** `tests/e2e/qa/florist.spec.ts:94` "a florist marks the order delivered with
   its photo (spec 011 AC-29)". The photo goes to R2, and the job has placeholder keys and no
   outside service.

What passed: anonymous (every one of 59 admin pages and 6 florist pages redirects to sign-in,
every admin, florist and internal mutation route refuses a POST with no session); staff (`ops`
signs in by the captured link, finds the buyer's order on `/admin/orders`, the demo order offers
no action, `/admin/flags` and `/admin/users` answer 403); florist (test order, accept, out for
delivery, the other shop's florist sees nothing in their list and gets 404 on the order); owner
(closes PL's `checkout.open` on `/admin/flags`, a buyer's "Try a demo order" lands on `closed`,
reopens it, the press lands on `recipient`, no deploy); buyer edges (200 graphemes of Arabic,
Hebrew and ZWJ emoji kept whole on the review and 201 refused; `fo_currency` set to GBP and USD
mid-checkout changes neither the review nor its total, and the confirmation states that total;
back after placing plus placing again makes no second order; a double click on Place makes
exactly one order, counted in the database).

Test-side corrections between runs (not findings): wait for the sample post before reading the
dates; reach the product by a bounded link walk (the `de` home links no Poland page directly,
and the `en` home links the corridor page); pick the visible one of the two flag switches the
flags page draws; wait for each screen after a soft navigation; read the total from
`[data-fo-total]`, because a single-delivery demo confirmation has no
`[data-fo-purchase-total]`. One test was also redesigned. The product page draws its demo button
without the database (spec 010 §5.4), so the owner's flip shows on the click, not on the page.
That journey therefore closes and reopens PL instead of opening DE.

### a11y failures (run 48437008365)

- `tests/a11y/country-category.spec.ts` (1). Suspected: the listing route (page=2 answers 404)
  - L67 /en-gb/poland/flowers/roses?page=2 at 1440 has no serious or critical violations [a11y]: Error: /en-gb/poland/flowers/roses?page=2 / expect(received).toBe(expected) // Object.is equality / Expected: 200
- `tests/a11y/header.spec.ts` (1). Suspected: src/modules/ui/layout/SiteHeader.tsx (tab order)
  - L71 the header's keyboard order follows the document order and stops at nothing inert [a11y]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
- `tests/a11y/spec-018.spec.ts` (2). Suspected: src/app/[locale]/(checkout)/_views/PostPurchaseBlock.tsx (cancel dialog, account nudge)
  - L130 cancel: the line by Tab and Enter, then the dialog's confirm [a11y]: Error: expect(locator).toBeFocused() failed / Locator: locator('[data-fo-cancel-dialog]').locator('button').last() / Expected: focused
  - L149 account nudge: the button by Tab, Enter posts only the action [a11y]: Error: expect(received).toBeGreaterThan(expected) / Expected: > 0 / Received:   0

### e2e failures (run 48437008365), by file

- `tests/e2e/basket-gates.spec.ts` (1). Suspected: no linux baseline committed: tests/e2e/__screenshots__/e2e-*/linux/
  - L229 the empty basket, two lines, and the second line's step 1 and step 2 (T-79) [desktop,mobile]: Error: A snapshot doesn't exist at /home/runner/work/flowers-overseas/flowers-overseas/tests/e2e/__screenshots__/e2e-desktop/linux/basket-en-gb-empty.png, writing actual.
- `tests/e2e/checkout-gates.spec.ts` (1). Suspected: no linux baseline committed: tests/e2e/__screenshots__/e2e-*/linux/
  - L378 each step, its error state, the confirmation and the closed state (T-39) [desktop,mobile]: Error: A snapshot doesn't exist at /home/runner/work/flowers-overseas/flowers-overseas/tests/e2e/__screenshots__/e2e-desktop/linux/checkout-en-gb-recipient-error.png, writing actual.
- `tests/e2e/consent-banner.spec.ts` (1). Suspected: src/config/cookies.ts, src/modules/ui/consent/
  - L310 lists every register entry with its purpose and lifetime [desktop,mobile]: Error: expect(locator).toBeAttached() failed / Locator: locator('[data-fo-consent-panel]').getByText('730 days').first() / Expected: attached
- `tests/e2e/country-category.spec.ts` (4). Suspected: src/modules/ui/shop/ListingGrid.tsx, src/modules/ui/shop/Pagination.tsx
  - L139 one h1, the sibling row, one grid and no control that cannot act [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-product-card]') / Expected: 12
  - L175 every link on the page is to a URL that exists (AC-5's link half) [desktop,mobile]: Error: expect(received).toContain(expected) // indexOf / Expected value: "/en/poland/flowers/roses?page=2" / Received array: []
  - L207 nominates exactly one LCP image — the first card's photograph — and preloads that one (AC-24) [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-product-card] img') / Expected: 12
  - L256 renders with JavaScript disabled (AC-23) [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-product-card]') / Expected: 12
- `tests/e2e/country-chooser.spec.ts` (10). Suspected: src/modules/ui/shop/CountryPicker.tsx, src/modules/ui/layout/SendingToSelector.tsx
  - L92 /en/choose-country is its own noindex, uncached page with no dialog [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 14
  - L92 /en/choose-country/flowers/roses is its own noindex, uncached page with no dialog [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 14
  - L92 /en/choose-country/occasions/birthday is its own noindex, uncached page with no dialog [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 14
  - L92 /en/choose-country/price/low is its own noindex, uncached page with no dialog [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 14
  - L92 /en/choose-country/product/vistula-red is its own noindex, uncached page with no dialog [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 14
  - L92 /en/choose-country/search is its own noindex, uncached page with no dialog [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 14
  - L117 with a remembered country it answers 200, never 3xx, Continue first [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "Continue to France" / Received: "France"
  - L158 Poland by name, code and path form from /en/choose-country/search [desktop,mobile]: Error: /api/choose/en/search?to=fr&to=Polska / expect(received).toBe(expected) // Object.is equality / Expected: "/en/poland/flowers"
  - L259 document.cookie gains fo_dest only after the choice [desktop,mobile]: Error: expect(locator).toBeVisible() failed / Locator: getByText('We will remember this country on this device. Change it any time under Sending to.') / Expected: visible
  - L300 a typed name goes the same way [desktop,mobile]: Error: locator.fill: Error: strict mode violation: getByLabel('Search all countries') resolved to 3 elements: / 1) <input name="to" id="sel-to" type="search" autocomplete="off" list="fo-selector-count
- `tests/e2e/country-shop.spec.ts` (3). Suspected: src/modules/ui/shop/ListingGrid.tsx
  - L108 opens with the priced grid, before any prose block [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-product-card]') / Expected: 12
  - L130 nominates exactly one LCP image — the first card's photograph — and preloads that one (AC-24) [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-product-card] img') / Expected: 12
  - L187 renders with JavaScript disabled (AC-23) [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-product-card]') / Expected: 12
- `tests/e2e/dev-components.spec.ts` (1). Suspected: src/app/(dev)/dev/components/
  - L136 renders no form control and no price (spec §3, §8) [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 0 / Received: 4
- `tests/e2e/florist-surface.spec.ts` (2). Suspected: src/proxy.ts (the /demo/vendor-inbox 404), src/app/vendor/
  - L74 spec 026a AC-2: the Phase 0 paths answer 404 with no redirect [desktop,mobile]: Error: /demo/vendor-inbox/ / expect(received).toBe(expected) // Object.is equality / Expected: 404
  - L269 no sitemap lists a /vendor URL [desktop,mobile]: Error: expect(received).toBeGreaterThan(expected) / Expected: > 0 / Received:   0
- `tests/e2e/footer.spec.ts` (1). Suspected: src/modules/ui/layout/SiteFooter.tsx, src/modules/ui/layout/footerView.ts
  - L117 prints the company's colophon with the country in the locale's language (spec 041 T-38) [desktop,mobile]: Error: expect(received).not.toContain(expected) // indexOf / Expected substring: not "82801" / Received string:        "<html lang=\"en\" dir=\"ltr\" class=\"fJbE6W_variable rdM-RW_variable hCggTW_var
- `tests/e2e/frame-laptop-band.spec.ts` (11). Suspected: the hub and listing layouts: src/modules/ui/home/DestinationsGrid.tsx, src/modules/ui/shop/
  - L486 /en-gb/flowers/roses at 1280 × 800: H1 in view at clause 9's size, photographs capped [desktop]: Error: H1 46 px, clause 9 --text-display-fluid = 64.0 px / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 0.5
  - L486 /en-gb/flowers/roses at 1512 × 945: H1 in view at clause 9's size, photographs capped [desktop]: Error: H1 46 px, clause 9 --text-display-fluid = 70.0 px / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 0.5
  - L486 /en-gb/occasions/birthday at 1280 × 800: H1 in view at clause 9's size, photographs capped [desktop]: Error: H1 46 px, clause 9 --text-display-fluid = 64.0 px / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 0.5
  - L486 /en-gb/occasions/birthday at 1512 × 945: H1 in view at clause 9's size, photographs capped [desktop]: Error: H1 46 px, clause 9 --text-display-fluid = 70.0 px / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 0.5
  - L541 /en-gb/flowers/roses at 1280 × 800: the primary action in view [desktop]: Error: main a[data-fo-hub-destination]:visible, main a[data-fo-hub-chip]:visible / expect(locator).toBeAttached() failed / Locator: locator('main a[data-fo-hub-destination]:visible, main a[data-fo-hub
  - L541 /en-gb/flowers/roses at 1512 × 945: the primary action in view [desktop]: Error: main a[data-fo-hub-destination]:visible, main a[data-fo-hub-chip]:visible / expect(locator).toBeAttached() failed / Locator: locator('main a[data-fo-hub-destination]:visible, main a[data-fo-hub
  - L541 /en-gb/occasions/birthday at 1280 × 800: the primary action in view [desktop]: Error: main a[data-fo-hub-destination]:visible, main a[data-fo-hub-chip]:visible / expect(locator).toBeAttached() failed / Locator: locator('main a[data-fo-hub-destination]:visible, main a[data-fo-hub
  - L541 /en-gb/occasions/birthday at 1512 × 945: the primary action in view [desktop]: Error: main a[data-fo-hub-destination]:visible, main a[data-fo-hub-chip]:visible / expect(locator).toBeAttached() failed / Locator: locator('main a[data-fo-hub-destination]:visible, main a[data-fo-hub
  - L541 /en-gb/poland/occasions/mothers-day at 1280 × 800: the primary action in view [desktop]: Error: main [data-fo-price] {"left":56,"top":799.984375,"right":327,"bottom":825.171875,"width":271,"height":25.1875} / expect(received).toBe(expected) // Object.is equality / Expected: true
  - L676 /en-gb/flowers/roses: the primary action at least 44 px tall [desktop]: Error: main a[data-fo-hub-destination]:visible, main a[data-fo-hub-chip]:visible / expect(locator).toBeAttached() failed / Locator: locator('main a[data-fo-hub-destination]:visible, main a[data-fo-hub
  - L676 /en-gb/occasions/birthday: the primary action at least 44 px tall [desktop]: Error: main a[data-fo-hub-destination]:visible, main a[data-fo-hub-chip]:visible / expect(locator).toBeAttached() failed / Locator: locator('main a[data-fo-hub-destination]:visible, main a[data-fo-hub
- `tests/e2e/head-dash-scan.spec.ts` (1). Suspected: messages/*.json (dashes in head text), src/modules/seo
  - L370 read every prerendered document, the product sample, the 404s and the page-2 listings [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  -  1 / + Received  + 54
- `tests/e2e/header-in-context.spec.ts` (1). Suspected: src/modules/ui/layout/SiteHeader.tsx
  - L350 over the crawl set and every in-context page of en and en-gb [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  -  1 / + Received  + 16
- `tests/e2e/header.spec.ts` (10). Suspected: src/modules/ui/layout/SiteHeader.tsx, src/modules/ui/layout/HeaderSearch.tsx
  - L144 /de renders the header at its artboard's reserved height [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 114 / Received: 113
  - L144 /en renders the header at its artboard's reserved height [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 114 / Received: 113
  - L144 /en-gb renders the header at its artboard's reserved height [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 114 / Received: 113
  - L144 /pl renders the header at its artboard's reserved height [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 114 / Received: 113
  - L373 draws no search band and no form control at all (§14 A20) [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-utility] form, [data-fo-header] form, [data-fo-utility] input, [data-fo-header] input, [data-fo-utility] select, [data
  - L535 /ar-XB at 1280 px: the first link keeps 32 px from the logo [desktop,mobile]: Error: expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 32 / Received:    -174.6875
  - L535 /de at 1280 px: the first link keeps 32 px from the logo [desktop,mobile]: Error: expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 32 / Received:    -174.6875
  - L535 /en-gb at 1280 px: the first link keeps 32 px from the logo [desktop,mobile]: Error: expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 32 / Received:    -174.6875
  - L535 /en-gb at 1440 px: the first link keeps 32 px from the logo [desktop,mobile]: Error: expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 32 / Received:    -174.6875
  - L696 draws no dead menu glyph: the one Menu is a disclosure that opens a real panel (§14 A20, A24 clause 3) [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-header] button') / Expected: 0
- `tests/e2e/home-round2.spec.ts` (1). Suspected: src/modules/ui/home/HomeSelection.tsx
  - L53 at 1440: each heading's `em` is Fraunces 300 italic in poppy [desktop]: Error: #selection-heading / expect(locator).toHaveText(expected) failed / Locator:  locator('#selection-heading').locator('em')
- `tests/e2e/home-v3-products.spec.ts` (2). Suspected: src/modules/ui/home/HomeCardGrid.tsx
  - L144 /en at 1440 × 900 [desktop,mobile]: Error: first card's photograph top 768.25 / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 740
  - L144 /en-gb at 1440 × 900 [desktop,mobile]: Error: first card's photograph top 768.25 / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 740
- `tests/e2e/home.spec.ts` (7). Suspected: src/modules/ui/home/ (picker links, layout shift)
  - L90 /de names all seven destinations with a state, and links the published ones [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-home-picker] a[href]') / Expected: 0
  - L90 /en names all seven destinations with a state, and links the published ones [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-home-picker] a[href]') / Expected: 0
  - L90 /en-gb names all seven destinations with a state, and links the published ones [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-home-picker] a[href]') / Expected: 0
  - L90 /pl names all seven destinations with a state, and links the published ones [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-home-picker] a[href]') / Expected: 0
  - L277 /pl at 1280 px: the headings' italic phrases shifts by at most 0.001 [desktop]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 0.001 / Received:    0.12813275134563445
  - L277 /pl at 1280 px: the hero copy shifts by at most 0.001 [desktop]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 0.001 / Received:    0.12813275134563445
  - L277 /pl at 1280 px: the picker shifts by at most 0.001 [desktop]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 0.001 / Received:    0.12813275134563445
- `tests/e2e/honesty.spec.ts` (1). Suspected: messages/de.json (header chrome copy)
  - L51 /de carries no review, rating, star, testimonial, count or partner name [desktop]: Error: Zum Inhalt springen Frische-Versprechen Hilfe & WhatsApp +1 (213) 592-5150 / English English (UK) EUR Sträuße, Anlässe, Länder und Hilfe durchsuchen Suchen Blumen Anlässe Sympathy Pflanzen & Ge
- `tests/e2e/hub-first-screens.spec.ts` (28). Suspected: the hub pages: src/modules/ui/home/DestinationsGrid.tsx and the occasion hub views
  - L124 /en-gb/flowers/roses at 1440: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L124 /en-gb/flowers/roses at 390: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L124 /en-gb/occasions/birthday at 1440: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L124 /en-gb/occasions/birthday at 390: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L124 /en-gb/occasions/mothers-day at 1440: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L124 /en-gb/occasions/mothers-day at 390: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L124 /en-gb/occasions/sympathy at 1440: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L124 /en-gb/occasions/sympathy at 390: the H1 first, the no-money sentence and a way to a price in view [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "H1" / Received: undefined
  - L182 Mother's Day: the first-screen dates repeat the table, in its order and its words [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 0
  - L199 roses: every R4 destination link in the first viewport [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 0
  - L239 /en-gb/flowers/roses at 1440 [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: true / Received: false
  - L239 /en-gb/occasions/birthday at 1440 [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: true / Received: false
  - L239 /en-gb/occasions/mothers-day at 1440 [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: true / Received: false
  - L239 /en-gb/occasions/sympathy at 1440 [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: true / Received: false
  - L288 the lead figure's photograph is never requested on a phone (A24 clause 5) [desktop]: Error: expect(received).not.toBe(expected) // Object.is equality / Expected: not ""
  - L324 /en-gb/flowers/roses at 1280 × 800: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 4
  - L324 /en-gb/flowers/roses at 1440 × 900: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 4
  - L324 /en-gb/flowers/roses at 390 × 844: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L324 /en-gb/occasions/birthday at 1280 × 800: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 5
  - L324 /en-gb/occasions/birthday at 1440 × 900: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 5
  - L324 /en-gb/occasions/birthday at 390 × 844: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L324 /en-gb/occasions/mothers-day at 1280 × 800: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 5
  - L324 /en-gb/occasions/mothers-day at 1440 × 900: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 5
  - L324 /en-gb/occasions/mothers-day at 390 × 844: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L324 /en-gb/occasions/sympathy at 1280 × 800: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L324 /en-gb/occasions/sympathy at 1440 × 900: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L324 /en-gb/occasions/sympathy at 390 × 844: no gap over 120 px, no ornament [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L324 /en-gb/send-flowers-to at 390 × 844: no gap over 120 px, no ornament [desktop]: Error: the widest empty band / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 120
- `tests/e2e/hubs.spec.ts` (11). Suspected: the occasion and destination hub views (main buttons, product counts)
  - L119 /en-gb/flowers/roses prints no currency and says why [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('main button') / Expected: 0
  - L119 /en-gb/occasions/mothers-day prints no currency and says why [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('main button') / Expected: 0
  - L119 /en/flowers/roses prints no currency and says why [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('main button') / Expected: 0
  - L119 /en/occasions/mothers-day prints no currency and says why [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('main button') / Expected: 0
  - L142 the category hub puts the destinations before the products [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 0
  - L172 an evergreen occasion has no date table at all (§14 A1) [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-hub-dates]') / Expected: 0
  - L183 every link out of a hub points at a page the existence rule claims [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 7 / Received length: 0
  - L233 /en/occasions/fathers-day renders at least six cards with JavaScript off [desktop,mobile]: Error: /en/occasions/fathers-day / expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 6
  - L233 /en/occasions/grandparents-day renders at least six cards with JavaScript off [desktop,mobile]: Error: /en/occasions/grandparents-day / expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 6
  - L233 /en/occasions/sant-jordi renders at least six cards with JavaScript off [desktop,mobile]: Error: /en/occasions/sant-jordi / expect(received).toBeGreaterThanOrEqual(expected) / Expected: >= 6
  - L248 the Poland row and card hold both days; Spain and Italy one [desktop,mobile]: Test timeout of 30000ms exceeded.
- `tests/e2e/info-pages-crawl.spec.ts` (2). Suspected: src/modules/content, src/app/[locale]/info-page-route.tsx
  - L161 /en-gb/help renders exactly §6's in-body links, each to its en-gb page [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 0 / + Received  + 1
  - L161 /en/help renders exactly §6's in-body links, each to its en page [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 0 / + Received  + 1
- `tests/e2e/info-pages.spec.ts` (4). Suspected: src/modules/content, src/app/[locale]/info-page-route.tsx
  - L256 /de/rechtliches/cookies is 200, lang de, noindex, in no hreflang cluster, with the untranslated line [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 7
  - L256 /pl/informacje-prawne/cookies is 200, lang pl, noindex, in no hreflang cluster, with the untranslated line [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 7
  - L317 /en-gb/legal/cookies is 200 with one h1 and lang en-GB, a draft line and no form [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 7
  - L317 /en/legal/cookies is 200 with one h1 and lang en, a draft line and no form [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 7
- `tests/e2e/links.spec.ts` (4). Suspected: a link to a non-200 URL (see the report)
  - L255 /de: the header, footer and trending row draw only live links [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 0 / + Received  + 1
  - L255 /en-gb: the header, footer and trending row draw only live links [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 0 / + Received  + 1
  - L255 /en: the header, footer and trending row draw only live links [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 0 / + Received  + 1
  - L255 /pl: the header, footer and trending row draw only live links [desktop,mobile]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 0 / + Received  + 1
- `tests/e2e/listing-depth4-params.spec.ts` (4). Suspected: src/modules/ui/shop/Pagination.tsx and the listing route (page=2 answers 404)
  - L59 /de/polen/blumen/rosen: page 2 continues page 1, and the two pages hold every product once [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 404
  - L59 /en-gb/poland/flowers/roses: page 2 continues page 1, and the two pages hold every product once [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 404
  - L81 `?page=2` is self-canonical, titled `· Page 2`, and carries the bare page's robots [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "http://localhost:3000/en-gb/poland/flowers/roses?page=2" / Received: undefined
  - L103 the pager is real links that work with JavaScript off [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('main nav[data-fo-pagination]') / Expected: 1
- `tests/e2e/listing-first-screen.spec.ts` (20). Suspected: src/modules/ui/shop/ListingGrid.tsx, ProductCard.tsx
  - L298 /en-gb/poland/occasions/mothers-day at 1280 × 800 [desktop]: Error: FO-PT-008 price bottom / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 800.5
  - L298 /en-gb/poland/occasions/mothers-day at 390 × 844 [desktop]: Error: first photograph top / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 340
  - L298 /en/poland/occasions/mothers-day at 1280 × 800 [desktop]: Error: FO-PT-008 price bottom / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 800.5
  - L298 /en/poland/occasions/mothers-day at 390 × 844 [desktop]: Error: first photograph top / expect(received).toBeLessThanOrEqual(expected) / Expected: <= 340
  - L476 /en-gb/germany/flowers at 1440 [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 0 / Received length: 73
  - L476 /en-gb/germany/flowers/anniversary-flowers at 1440 [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 0 / Received length: 40
  - L476 /en-gb/germany/occasions/mothers-day at 1440 [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 0 / Received length: 23
  - L476 /en/poland/flowers at 1440 [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 0 / Received length: 73
  - L476 /en/poland/flowers/birthday-flowers at 1440 [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 0 / Received length: 73
  - L476 /en/poland/occasions/mothers-day at 1440 [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 0 / Received length: 23
  - L671 /en-gb/poland/flowers: How we sort is closed, holds the sentence once, opens by keyboard in flow [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 1 / Received: 0
  - L671 /en-gb/poland/occasions/mothers-day: How we sort is closed, holds the sentence once, opens by keyboard in flow [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 1 / Received: 0
  - L1101 /de/anlaesse/geburtstag at 1440 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
  - L1101 /de/anlaesse/geburtstag at 390 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
  - L1101 /en-gb/occasions/birthday at 1440 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
  - L1101 /en-gb/occasions/birthday at 390 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
  - L1101 /en/occasions/birthday at 1440 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
  - L1101 /en/occasions/birthday at 390 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
  - L1101 /pl/okazje/urodziny at 1440 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
  - L1101 /pl/okazje/urodziny at 390 [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 1
- `tests/e2e/listing-gates.spec.ts` (5). Suspected: the occasion listing view (no table caption)
  - L317 every listing page is noindex,follow with one self canonical and a reciprocal cluster [desktop]: Error: expect(received).toBeGreaterThan(expected) / Expected: > 0 / Received:   0
  - L463 /de: one page of each type, server HTML only [desktop]: Error: /de/anlaesse/geburtstag / expect(locator).toBeVisible() failed / Locator: locator('main').locator('table caption').first()
  - L463 /en-gb: one page of each type, server HTML only [desktop]: Error: /en-gb/occasions/birthday / expect(locator).toBeVisible() failed / Locator: locator('main').locator('table caption').first()
  - L463 /en: one page of each type, server HTML only [desktop]: Error: /en/occasions/birthday / expect(locator).toBeVisible() failed / Locator: locator('main').locator('table caption').first()
  - L463 /pl: one page of each type, server HTML only [desktop]: Error: /pl/okazje/urodziny / expect(locator).toBeVisible() failed / Locator: locator('main').locator('table caption').first()
- `tests/e2e/listing-params.spec.ts` (3). Suspected: src/modules/ui/shop/ListingGrid.tsx and the listing route
  - L79 ?page=2 renders the next twelve, self-canonical, with a `· Page N` title [desktop,mobile]: Error: expect(received).toHaveLength(expected) / Expected length: 12 / Received length: 24
  - L127 the control is a labelled nav of real links, and it works with JavaScript off [desktop,mobile]: Error: expect(locator).toHaveCount(expected) failed / Locator:  locator('[data-fo-product-card]') / Expected: 12
  - L338 `?page=2` is page 2, `?page=99` is a 404 and `?page=1` redirects to the bare URL [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 200 / Received: 404
- `tests/e2e/locale-not-found.spec.ts` (2). Suspected: the not-found document for a foreign-locale slug (html lang): src/app/[locale]/not-found.tsx
  - L33 /de/kwiaty-dla-firm: 404, lang de, one h1 and the way home [desktop,mobile]: Error: expect(locator).toHaveAttribute(expected) failed / Locator:  locator('html') / Expected: "de"
  - L33 /en/kwiaty-dla-firm: 404, lang en, one h1 and the way home [desktop,mobile]: Error: expect(locator).toHaveAttribute(expected) failed / Locator:  locator('html') / Expected: "en"
- `tests/e2e/mega-menu.spec.ts` (6). Suspected: src/modules/ui/layout/MegaMenu.tsx, mega-model.ts
  - L57 /en-gb: six closed fo-mega panels in the server HTML, no Send pill [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 6 / Received length: 8
  - L57 /en/france/flowers: six closed fo-mega panels in the server HTML, no Send pill [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 6 / Received length: 8
  - L57 /en/occasions: six closed fo-mega panels in the server HTML, no Send pill [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 6 / Received length: 8
  - L57 /en/poland/flowers: six closed fo-mega panels in the server HTML, no Send pill [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 6 / Received length: 8
  - L57 /en: six closed fo-mega panels in the server HTML, no Send pill [desktop]: Error: expect(received).toHaveLength(expected) / Expected length: 6 / Received length: 8
  - L220 /en at 1440: no panel image on load; Flowers fetches exactly its own, ≤ 384 px and 25,600 B [desktop]: Error: expect(received).toBe(expected) // Object.is equality / Expected: "" / Received: "https://media.flowersoverseas.com/media/fo-bq-034-hero/384.avif"
- `tests/e2e/pdp-reachability.spec.ts` (4). Suspected: src/modules/ui/product/ProductPage.tsx (a link into an unpublished URL)
  - L163 /de: every product page is ≤4 clicks from the locale home [desktop]: Error: unpublished targets on /de product pages / expect(received).toEqual(expected) // deep equality / - Expected  -   1
  - L163 /en-gb: every product page is ≤4 clicks from the locale home [desktop]: Error: unpublished targets on /en-gb product pages / expect(received).toEqual(expected) // deep equality / - Expected  -   1
  - L163 /en: every product page is ≤4 clicks from the locale home [desktop]: Error: unpublished targets on /en product pages / expect(received).toEqual(expected) // deep equality / - Expected  -   1
  - L163 /pl: every product page is ≤4 clicks from the locale home [desktop]: Error: unpublished targets on /pl product pages / expect(received).toEqual(expected) // deep equality / - Expected  -   1
- `tests/e2e/phone-chrome.spec.ts` (23). Suspected: src/modules/ui/layout/SiteHeader.tsx (phone header height)
  - L89 /en-gb at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/flowers/roses at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/flowers/roses at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/occasions at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/occasions at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/occasions/birthday at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/occasions/birthday at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/flowers at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/flowers at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/flowers/roses at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/flowers/roses at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/occasions/mothers-day at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/occasions/mothers-day at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/product/anthurium at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/poland/product/anthurium at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/send-flowers-to at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/send-flowers-to at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/send-flowers-to/poland at 360 × 640: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L89 /en-gb/send-flowers-to/poland at 390 × 844: 65 px, the logo and Menu only, no strip [desktop,mobile]: Error: expect(received).toBeLessThanOrEqual(expected) / Expected: <= 1 / Received:    57
  - L138 at 360 px, with JavaScript off, Menu reveals the six accordions, the languages, the currency and the help line, each ≥ 44 px [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 58 / Received: 59
  - L138 at 390 px, with JavaScript off, Menu reveals the six accordions, the languages, the currency and the help line, each ≥ 44 px [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 58 / Received: 59
  - L247 at 1440 × 900 the strip and the full header render as before, and the Menu is not drawn [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 77 / Received: 113
- `tests/e2e/photo-morph.spec.ts` (1). Suspected: src/modules/ui/motion, src/modules/ui/home/
  - L402 a product in two home rails morphs from either card, once each [desktop]: Error: a linked trending card / expect(received).not.toBeNull() / Received: null
- `tests/e2e/schema.spec.ts` (1). Suspected: src/modules/seo (JSON-LD)
  - L514 /en-gb/poland/flowers/roses?page=2: the ItemList is this page's slice in this page's order [desktop]: Error: expect(received).toStrictEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
- `tests/e2e/search-everywhere.spec.ts` (5). Suspected: src/modules/ui/layout/HeaderSearch.tsx
  - L58 1280 px: visible, no search details, nothing overflows [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 114 / Received: 113
  - L58 1440 px: visible, no search details, nothing overflows [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 114 / Received: 113
  - L58 768 px: visible, no search details, nothing overflows [desktop,mobile]: Error: expect(received).toBe(expected) // Object.is equality / Expected: 114 / Received: 113
  - L160 ros: a listbox of at most 6, kind words, no price; keys per APG; POST with the words in the body [desktop,mobile]: Test timeout of 30000ms exceeded.
  - L200 Enter on the active option and a click on an option each follow its href [desktop,mobile]: Error: expect(locator).toBeVisible() failed / Locator: locator('#header-search-lb a[role=option]').first() / Expected: visible
- `tests/e2e/text-fit.spec.ts` (9). Suspected: src/modules/ui/primitives (text fit), tests/support/text-fit.ts
  - L164 categoryHub in de at 768 px: /de/blumen/rosen [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 categoryHub in en at 768 px: /en/flowers/roses [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 categoryHub in en-gb at 768 px: /en-gb/flowers/roses [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 categoryHub in pl at 768 px: /pl/kwiaty/roze [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 occasionHub in de at 768 px: /de/anlaesse/geburtstag [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 occasionsIndex in de at 768 px: /de/anlaesse [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 occasionsIndex in en at 768 px: /en/occasions [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 occasionsIndex in en-gb at 768 px: /en-gb/occasions [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
  - L164 occasionsIndex in pl at 768 px: /pl/okazje [desktop]: Error: expect(received).toEqual(expected) // deep equality / - Expected  - 1 / + Received  + 3
- `tests/e2e/tracking.spec.ts` (2). Suspected: src/app/[locale]/(track)/track/[token]/not-found.tsx (robots meta)
  - L23 one 404 body for every bad link in en-gb [desktop,mobile]: Error: expect(locator).toHaveAttribute(expected) failed / Locator: locator('meta[name="robots"]') / Expected pattern: /noindex,\s*nofollow/u
  - L23 one 404 body for every bad link in pl [desktop,mobile]: Error: expect(locator).toHaveAttribute(expected) failed / Locator: locator('meta[name="robots"]') / Expected pattern: /noindex,\s*nofollow/u
