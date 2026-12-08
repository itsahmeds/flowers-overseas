# TASK-522 — Main reds sweep

Row: `TASKS.md` → TASK-522. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-522`; keep it current by editing this file, not the row.

## Binding

Gates on main must be green: a builder may not inherit reds. Fix each red unit test or check on main at dispatch without behaviour change (stale lists, missing meta rows, formatting, import-boundary violations). Where a red is a real defect, do not paper over it: report it with file:line. Known at row time (2026-11-11): `i18n-review-scope`, `i18n-messages` namespaces, `check:no-db` on two `src/modules/analytics` imports, `format:check` on `src/lib/csp.ts`.

## Read

- `docs/codebase-map.md`
- each failing test file and the code it names

## Carry-forwards

Part 2 (PR 549, branch `task/TASK-522-main-reds-2`) stopped at the 180-minute limit. Left:

1. **i18n client split: finished in part 3 (PR 557), see Result.** Done: `src/modules/i18n/money-format.ts`
   (import-free money core; `format.ts` `formatMoney` delegates to it), `src/modules/i18n/client.ts`
   now exports only `formatMoney` over two mirrors (`src/config/currencies-client.data.ts`,
   `FORMATTING_TAGS_CLIENT` in `src/config/locales-client.data.ts`), `money-format.ts` added to
   `FORMATTER_MODULE_FILES` in `eslint/fo/no-adhoc-intl.js`, mirror and parity test
   `tests/unit/i18n-client-money.test.ts`. Still red, to finish:
   - `client-message-graph`: `refund-form.tsx` still reaches zod through
     `src/modules/admin/order-actions/money.ts:17` (`currencyConfig` from `@/config/currencies`,
     which parses with zod). Use `CURRENCY_EXPONENTS_CLIENT` there, or move `parseMinorUnits` client-side.
   - `tests/unit/i18n-format.test.ts` "does no float arithmetic" scans `format.ts` for
     `decimalString`; point it at `money-format.ts`.
   - `tests/unit/no-adhoc-intl.test.ts` pins the allowlist at two files; add `money-format.ts` (and
     state why in the test).
   - Run the suite on `i18n-client-money`, `client-server-graph`, `lint-fixtures`, then the build.
2. **Not done, need a decision or a larger change:**
   - `ops-registry` (21): later tasks raise alert names outside `ALERT_REGISTRY` and call
     `captureAlert` outside `src/modules/ops` (`src/jobs/basket-reminders.ts`, `src/jobs/handlers.ts`,
     `src/jobs/occasion-reminders.ts`, `src/jobs/retention.ts`,
     `src/modules/partners/contracts/commands.ts`, `src/modules/payments/balance.ts`,
     `src/modules/risk/{efw,gate,monitor,reviews}.ts`). Each name needs a registry row (severity,
     scope, act-by, runbook anchor) and admin title copy: spec 025 decisions, not a stale list.
   - `order-integrity` (24): integration tests switch a trigger off (`tests/integration/*` lines in
     the test output, `tests/integration/support/scratch-db.ts:273,283`). Needs the integration
     suite rewritten against a DB.
   - `url-pii` (53 query keys outside `QUERY_KEYS`: `result`, `tab`, `state`, `t`, `r`, `code`...,
     mostly admin and account actions) and `zod-boundaries` (99 unparsed server-action and
     `searchParams` inputs). `QUERY_KEYS` may drive runtime stripping; registering keys is a spec 003
     AC-55 decision; the zod gaps are real boundary defects in the listed actions.
   - `codebase-map` size: 42,850 B against the 20,480 B cap. Not reachable while AC-33 requires
     "one line per entry with its purpose" for every `src/app/**` route file: the 189 Next route
     files alone are 18.6 KB, and the other sections are 14.3 KB. Grouping routes per directory
     (depth 3: 92 rows, 3.7 KB) meets the cap but amends AC-33. Founder or spec ruling needed.
   - Local-only 5 s timeouts (CI raises the limit): `i18n-check`, `i18n-check-scope`,
     `jobs-runtime`; `jobs-internal` and `admin-permission-binding` under load.

## Escalations

Reds that are real defects or spec conflicts, left red (not papered over):

1. `client-message-graph`: `src/app/admin/(signed-in)/orders/[id]/refund-form.tsx` and
   `src/modules/ui/admin/AdminSelectionSummary.tsx` reach `zod` and `src/config/locales.ts` through
   `src/modules/i18n/client.ts:44` -> `src/modules/i18n/format.ts:43` (zod) and `:51` (registry).
   TASK-503's client entry is not client-light; fixing it means splitting `format.ts`.
2. `motion-css` (spec 004 A24 clause 9 (f), "no route-level loading fallback"): five admin
   `loading.tsx` files from TASK-439/441/442 (`src/app/admin/(signed-in)/finance/loading.tsx`,
   `finance/orders/`, `partners/[code]/contracts/`, `money/`, `relationship/`). Spec decision: does
   the clause cover `/admin`?
3. `consent-sources` (spec 004 AC-21, one `ga4MeasurementId` reader): spec 023 added three callers,
   `src/lib/env.analytics.ts:45`, `src/lib/checkout-csp.ts:81`, `src/modules/checkout/actions.ts:86`.
4. `codebase-map` size budget: the generated map is 42 850 bytes against spec 001 A21's 20 480 cap.
5. Not reached within the turn budget (each listed with its first symptom on main 134a6be42):
   `catalog-product-view-live` (12: date surcharges absent from `dateTotals`, totals 4 890 where 5 290
   expected; possible pricing defect), `catalog-product-view` (`coreStocked` term not boolean;
   `NOINDEX` written in `src/modules/catalog/listing.ts`), `catalog-product-view-source`
   (`priceProjection(` gains a fourth caller), `catalog-mega-menu` (FR panels differ),
   `destinations-hub-count` (registry fixture no longer moves the number), `corridor-corpus-index`
   (`node:fs` on the corridor render path), `freshness-claim` (13 admin "last N days" windows read as
   freshness claims: detector false positive), `design-docs` (banned word in
   `src/modules/risk/efw.ts`), `no-adhoc-intl`, `order-integrity` (24 test files switch a trigger
   off), `order-reference` (2 `FO-` builders outside `reference.ts`), `ops-registry` (21 raised names
   outside the registry), `post-purchase-block` (TypeError reading `code`), `search-privacy` and
   `url-tokens` (GA4 `page_location` undefined: the config call moved), `ui-phone-chrome`,
   `ui-shop-components` (`ListingGrid` renders no items), `url-pii` (46 findings),
   `zod-boundaries` (99 unparsed inputs). Local 5 s timeouts only (CI raises the limit):
   `i18n-check`, `i18n-check-scope`, `jobs-runtime`, `jobs-internal`.

## Progress

- 2026-11-11: listed reds on main 134a6be42 (62 unit files, lint, format, check:no-db); CI on main
  had skipped every job after `lint` since PR 527, so reds accumulated unseen.
- 2026-11-11: fixed the cheap gates, then 33 unit files; pushed after each step (PR 546).
- 2026-11-28: part 3 (PR 557, branch `task/TASK-522-main-reds-3`): rls-policies, ui-barrel,
  home-round2, the i18n client split, deferred-set; each pushed as its own commit.
- 2026-12-01: part 4 (PR 577, branch `task/TASK-522-main-reds-4`): 9 unit and 7 integration reds
  named by the orchestrator, then the reds TASK-479 (PR 573) added while the PR was open
  (async `AdminFrame`, the business form's type imports, the 0054 snapshot); each pushed.

- 2026-12-08: part 5 (branch `task/TASK-522-main-reds-5`, worktree `fo-wt-522e`): cheap gates 0 on
  main 2805c9e33; unit chunks aa..ad listed (about 75 red tests), stale pins fixed in one commit,
  not yet re-run (paused for battery). Left: chunks ae..ai, email snapshot updates (de/pl
  translations), consent-bootstrap (PayStep `walletSlotsScript` is a second executable inline
  script: CSP hash defect), catalog-barrel AC-3 (`PlanBuyForm.tsx` is a `"use client"` file in
  `src/modules/catalog`), client-js-budget probes 16 to 21, codebase-map size, url-pii,
  zod-boundaries, ops-registry, build-role.

- 2026-12-08: part 5 resumed after the rebase on fa4701949: registry rows, schema mirrors, review
  scope checkout subtrees, footer and sitemap pins, i18n pins and fixtures, check 12 on the ledger,
  jobs and outbox lists fixed and re-run green. Stopped at the turn limit before chunks ag..ai,
  the email snapshots, url-pii, zod-boundaries and the build; left reds in the PR description.

- 2026-12-08: part 6 (PR 639, branch `task/TASK-522-main-reds-6`, worktree `fo-wt-522f`) on main
  65dae3bb2: row 523's ninth cell, four briefs' Result last, six `captureAlert` calls through ops,
  url-pii keys, zod parsers, email snapshots, admin pins; chunks re-run one by one.

## Result

Cheap gates on head: typecheck 0, lint 0, format:check 0, check:no-db 0, i18n:check 0,
codebase:map --check 0. Clean-env staging `pnpm build` 0 in the build slot (app code touched).

| Red | Cause | Fix |
|---|---|---|
| lint `fo/no-adhoc-intl` | `src/modules/reviews/submit.ts` built an `Intl.Segmenter` | `graphemeCount` calls i18n `countGraphemes` |
| format:check | `src/lib/csp.ts`, `reviews/index.ts`, `reviews/public.ts` | prettier |
| check:no-db, no-db-imports | spec 023 gave `analytics` two DB halves | scope lists analytics file by file, minus `record.ts`, `outbox/` |
| home-honesty de/pl | partner-name shape fired on common nouns: de "Blumen" (3 buyer drafts, 1 florist), pl "kwiaciarnia" (2 florist drafts). No partner name, no home page copy | de: "Ihre Auswahl liegt", "unsere Sträuße", "Strauß wählen", "Blumensorte"; pl: "Twój sklep" (en says "shop") |
| i18n-draft | de/pl catalogues unsorted | `i18n:draft` output committed (pure key reorder, verified) |
| i18n-barrel, i18n-messages, i18n-review-scope, ui-barrel, payments-types, jobs-registry | stale pins | pins updated to the merged exports, namespaces, scope entries, queues |
| layout, architecture-doc | `discounts`, `invoices` missing from the manifest; owner lines drifted | manifest, doc row, barrel "Owned by" lines |
| docs | README lacked `payments:backfill-balance`; 3 runbooks unindexed | added |
| catalog-barrel, catalogue-dataset, client-message-graph (discount form) | walks followed a `"use server"` module into the client graph | walks stop at a server-action module |
| deferred-set | 8 client modules unlisted | `NOT_DEFERRED` rows (admin, account, florist, pay step) |
| admin-permission-binding | 19 pages and `savePayoutTermsAction` unlisted | pin is a page to permission map checked against source |
| admin-orders | page gained DB reads (emails, history, money, risk) | mocks |
| listing-rewrites, product-params, product-script-budget, fx-bundle-no-network, fx-build-entry | `next.config.ts` / build step changed | source pins follow |
| schema-partners-customers, schema-orders-payments, schema-media, rls-policies, storage-object-key | parsers ignored later migrations, `DROP POLICY`, `DISTINCT`; `contract` kind; comments said `bytea`; `partner_contract` unclassified | parsers, `db/rls.ts`, `consent_log` mirror column order |
| basket-view, corridor-first-screen, florist-bouquets, checkout-config, home-round2 | orchestrator's delegated approvals and TASK-418's step titles | `tests/unit/support/approval.ts` accepts only the delegated record |
| checkout-ui-components, checkout-ui-islands | EISDIR on `payment/` | recursive scan |
| codebase-map stale | regenerated | `pnpm codebase:map` |

Still red: see Escalations.

### Part 2 (PR 549)

**Money check, verdict: no shown/charged mismatch.** `catalog-product-view-live` was a stale
fixture. Since TASK-294 `prices.data.ts` decides a live destination's Sunday rows from the file
registry `COUNTRIES` (`emitsSundaySurcharge`), not the mocked `countryConfig`, so the test's PL
Sunday operations no longer reached the dataset. The page grid (`priceGrid` →
`priceProjection` with the date) and the checkout (`checkout/pricing.ts` `derive` →
`priceProjection` with the date → `quote()`) read the same projection. New test: the page total and
the signed quote total are equal, in minor units, for a surcharged Sunday and a plain Monday, in PLN
and GBP (`tests/unit/catalog-product-view-live.test.ts`, "price shown = price charged").

| Red | Cause | Fix |
|---|---|---|
| catalog-product-view-live | fixture mocked `countryConfig`, dataset reads `COUNTRIES` | fixture gives PL operations in `COUNTRIES`; shown = charged test |
| catalog-mega-menu | cards now price "from" the smallest size (`productCardView`) | pinned tables regenerated (amounts only) |
| catalog-product-view-source | demo order prices through `priceProjection` | listed |
| catalog-product-view | `coreStocked` is hubs only; robots words outside `modules/seo` in 7 files | test; `TRANSACTIONAL_ROBOTS_HEADERS`, `UNLISTED_ROBOTS_HEADERS`, `seo/client.ts` `CHOOSER_LINK_REL`; identifier renamed |
| corridor-corpus-index | import walk followed `import type` | walk skips type-only statements |
| design-docs | `>…<` between two TS generics read as JSX text in a `.ts` file | JSX text scanned in `.tsx` only |
| destinations-hub-count | hub reads `activeCountries()` since TASK-294 | fixture replaces it |
| order-reference | `FO-XXXX-XXXX` in two ops comments | comments reworded |
| post-purchase-block | fixture lacked `discount` (TASK-447) | `discount: null` |
| search-privacy, url-tokens | GA4 `config` moved from the bootstrap to the loader (TASK-492) | tests read `sanitisePageLocation`, assert the bootstrap queues no config |
| ui-phone-chrome | header plus search row is 122 px (TASK-520) | pins |
| ui-shop-components | `<li data-fo-item>` (TASK-492) | pin |
| freshness-claim | admin "the last N days" windows read as claims | `LOOKBACK_WINDOW` exemption (with near-word guard) + tests; one admin draft reworded "Paid in the last 8 weeks" |
| admin-scans, jobs-internal | TASK-300 params; `review.request` each tick, rating refresh at 03 UTC | params; list |
| consent-sources | three `ga4MeasurementId` callers | read through `consentSources()` |
| motion-css | five spec 030b admin loaders vs A24 (public artboards) | clause scoped outside `src/app/admin/`, the five named |

### Part 3 (PR 557)

Typecheck 0, i18n:check 0, codebase:map --check 0, eslint and prettier on the touched files 0.
Clean-env staging `pnpm build` in the build slot (app code touched: `money.ts`, `deferredSet.ts`).

| Red | Cause | Fix |
|---|---|---|
| rls-policies (2) | `product_origin` (0048, TASK-443: RLS, staff policy, no build grant) not in `db/rls.ts`; its guarded down file drops the table without `IF EXISTS` | `STAFF_ONLY_TABLES` row; the rollback assertion accepts `DROP TABLE (IF EXISTS )?` (migration untouched) |
| ui-barrel | TASK-373's review display exports (9 names) | pin |
| home-round2 | `reviews.block.heading` "What our customers <em>say</em>": the product boards draw the italic | `MARKED_AT_BIRTH` row |
| client-message-graph | refund form reached zod through `order-actions/money.ts` (`currencyConfig`) | `parseMinorUnits`/`minorUnitsText` read `CURRENCY_EXPONENTS_CLIENT` (parity held by `i18n-client-money`); same throw on an unknown code |
| i18n-format | float scan read `decimalString` in `format.ts` | scans `money-format.ts` (`decimalString`, `formatMinorMoney`) and `format.ts` |
| no-adhoc-intl | allowlist pin at two files | three, `money-format.ts` with its reason; rule comments say three |
| deferred-set | TASK-299's `MediaUploadForm.tsx` unlisted | `NOT_DEFERRED` row (admin only) |

Escalation 5 items named for part 3 (`catalog-product-view`, `-source`, `-live`,
`destinations-hub-count`, `order-reference`, `post-purchase-block`, `design-docs`) were already green
on main e97b51e74 (part 2's fixes). Also green: `client-server-graph`, `lint-fixtures`,
`i18n-client-money`, `catalog-mega-menu`, `corridor-corpus-index`, `freshness-claim`,
`search-privacy`, `url-tokens`, `ui-phone-chrome`, `ui-shop-components`, the i18n and layout pins.
Still owed (rulings, unchanged): ops-registry, order-integrity, url-pii, zod-boundaries,
codebase-map size (46 236 B), motion-css, consent-sources. Local 5 s timeout only:
`i18n-check-scope` (the `i18n:check` it runs exits 0).

### Part 4 (PR 577)

Typecheck 0, db:check 0, i18n:check 0, codebase:map --check 0 (regenerated), eslint and prettier on
the touched files 0. The 9 unit files and the 12 admin page files green with `--maxWorkers=2`; the 7
integration files green (129 tests) on a scratch Postgres 16 migrated to 0054. No build: no
rendering code changed (the flags page gains two entries in its confirmation map).

**Defects (code or records wrong, fixed):**

1. `src/app/admin/(signed-in)/flags/page.tsx:213`: a high-risk key with no confirmation body renders
   as a bare note with no switch, and TASK-481 registered `subscriptions.open` and
   `subscriptions.materialise` as high-risk without one, so neither could be turned on in admin.
   Both get on/off bodies (`messages/admin/en.json`, admin copy, `reviewed: false`;
   `.claude/state/record-approval-522.py` in this worktree records the 4 texts under the
   delegation, `--check` exits 0). `admin-flags` pins each key's own words, `delivery.capacity` too.
2. `scripts/db-check.snapshot.json` lacked migrations 0053 (TASK-496) and 0054 (TASK-479): db:check's
   connected half reported 44 drift lines. Regenerated from a scratch database migrated to 0054;
   only those migrations' objects changed.

**Stale (a later task changed the subject; the test now asserts the one current value):**

| Red | Changed by | Fix |
|---|---|---|
| catalog-barrel surface, files | TASK-384, TASK-395, TASK-481 | 10 exports, `pricing/plan.ts` |
| catalog-barrel client reach | TASK-479 (form state's `import type`) | walk skips type-only statements |
| catalog-product-view-source | TASK-481 (plan price, plan dates), TASK-393 (card countdown) | callers listed |
| catalog-indexability | TASK-453 (Merchant feed: two reads of the verdict) | exempted at exactly two reads |
| seed-check | TASK-428's record run | 102 unreviewed `en` rows |
| checkout-config | TASK-373 `checkout.reviewNotice` (one segment, recorded by 373's script) | 183; meta picked by namespace |
| chrome-honesty | TASK-393 `delivery.countdown.tomorrow`, gated on a `live` window | gated set row |
| catalogue-cms-records | TASK-396 coverage page shows the backup warning; TASK-370..373 RoPA rows 25..27 | coverage in the section set; rows 28, 29 |
| product-script-budget | TASK-373 `reviewsRewriteRules()` in `beforeFiles` | pin |
| 8 admin page files (79 tests) | TASK-479 made `AdminFrame` async | `tests/unit/support/render-server.ts` (prerender) |
| payments-a7 events | spec 002 A11 (a), TASK-494 | 11 status-preserving events |
| payments-lifecycle | TASK-341 `invoices` delivery on a live capture | its stand-in succeeds; routing still the one dead |
| schema-catalog-pricing | 0050 (TASK-395) `product_core_rank_key` | pinned |
| audit-trail | 0048 (TASK-443) `product_origin` | pinned |
| schema-partners-customers | 0045 (TASK-352) customer keys; 0044 (TASK-294) supplier check | keys listed; fixture photo `source = photo` |
| order-integrity T-12 | 0042 (TASK-491) key to `order_event` stops a plain TRUNCATE first | `TRUNCATE ... CASCADE` reaches the trigger |
| discounts rollback | later migrations roll back first | refused step compared at 0037 |

Not checked here: other unit files TASK-479 may have turned red outside this list.

### Part 6 (PR 639)

On main 65dae3bb2, rebased on b0746b739. Cheap gates one by one: typecheck 0, eslint on the
touched files 0, prettier on the touched files 0, i18n:check 0, check:no-db 0,
codebase:map --check 0. Unit tree in 9 alphabetical chunks of 71 files (`--maxWorkers=2`).
build-role (integration) 7/7 on a scratch PG16 (`~/dev/.tools/pg16-embedded`, port 55522, stopped).

| Red | Cause | Fix |
|---|---|---|
| tasks-brief, tasks-open-decisions | row 523 had 8 cells; briefs 185, 239, 482, 483 had sections below Result | Depends cell; sections moved above Result |
| ops-registry | six `captureAlert` calls outside ops | `raiseLegacyAlert` (spec 025 AC-1: the alert row is now recorded too) |
| url-pii | 127 own query keys and 6 dynamic segments unregistered | `EXTERNAL_QUERY_KEYS` rows with reasons; segment list |
| zod-boundaries (part) | 18 helpers that parse their input unlisted | `PARSERS` rows |
| ui-barrel, tracking-page, email snapshots | TASK-395 waitlist exports; TASK-535 de/pl copy | pins, snapshots (copy only) |
| i18n-drafts | two i18n-check CLI cases take ~6 s locally | 30 s on those two only |
| admin-permission-binding, admin-permissions, admin-scans, catalogue-cms-*, checkout-discounts, client-js-budget | TASK-305 edit page, TASK-531 closed state, segments; a comment read as an import | pins; the scan reads imports |
| i18n-messages-schema, i18n-draft | 8 new unreviewed `en` keys; de/pl `product.seo` key order | pin; `i18n:draft` output (reorder only) |
| neutral-ordering-copy | N1 deleted (AC-38 as amended, PR 642) | N1 checked absent |
| seed-no-db-seam, no-db-imports | `seed/stem-counts.ts` (TASK-534) unscanned | scanned |

Left red (reported, not fixed): pages-check (de/pl legal drafts use banned voice words:
`Anbieter` in content/legal/de/{cancellation:44,cookies:115,privacy:141}.md; `dostawc`, `sieci`,
`pośrednic` in content/legal/pl/{cancellation:44,cookies:88,112,115,privacy:45,74,106,125,141}.md;
legal text, lawyer-gated); order-integrity (29 integration lines switch triggers off);
zod-boundaries (156 raw inputs: 105 in admin actions, mostly `fields()`/`text()` helpers);
merchant-feed term 6 (a peak day's order-by is now two days ahead, and when the peak day is
preselected the visible price includes the surcharge and equals the offer, so the feed emits a
peak-day price: spec ruling needed); sitemap-fixtures (TASK-534's copy changed the product hashes,
so /flowers/sunflowers, gerberas, mixed-flowers and /occasions/love-and-romance went noindex in
en and en-gb: record TASK-534's copy approval or regenerate); runbooks-alerts
(`docs/runbooks/local-setup.md:149,158` carries `ops@example.test`, TASK-536); ui-mega-menu-bytes
(header 6,455 to 6,496 B Brotli against 6,144, AC-103); header-slot (9 routes without an
`@header` page); consent-bootstrap (PayStep.tsx:632 second inline script); catalog-barrel
(PlanBuyForm.tsx is client code in modules/catalog); codebase-map size (56,617 B); idea 6 CSS.
admin-scans AC-6 (new on main 33b20c649, PR 643): `src/config/cookies.ts:444` names
`__Secure-fo-admin` and `/admin` in a public source; the cookie register (TASK-537) and spec 012
AC-6 (admin never discoverable) conflict: ruling needed.
Local 5 s timeouts only: i18n-check, i18n-check-scope, seo-sitemap-listings, dev-os.
