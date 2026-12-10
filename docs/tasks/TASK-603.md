# TASK-603 — Listing and shop page e2e reds triaged and fixed

Row: `TASKS.md` → TASK-603. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-603`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-4: listing and shop page suites red (page=2 answers 404, grid count, first screen)
- Severity: P2
- Where: `src/modules/ui/shop/*`, the listing route
- Owning spec: 008
- Proof: e2e `country-category`, `country-shop`, `listing-first-screen`, `listing-params`, `listing-depth4-params`, `listing-gates`, `frame-laptop-band`, `pdp-reachability`, `links`; a11y `country-category.spec.ts:67`.

For each red test named above (assertions in `docs/tasks/TASK-578.md` `## Result`): decide whether the app is wrong or the test was left behind by a later approved design (cite the `docs/design/` file or spec amendment). Fix the app where the spec and design still want the tested behaviour; update the test only where an approved later change made it stale, and say which in `## Result`. Never weaken an assertion to go green. Do not build or run Playwright locally: prove green with the `qa:sweep` label on your PR (CI run), at most three runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/shop/**`, the listing routes under `src/app/[locale]/**`, the e2e and a11y files QA-4 names, `docs/tasks/TASK-603.md`, the TASK-603 row.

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

- 2026-12-10 (1): triaged every QA-4 red against spec 008 and the boards. Most are stale tests (24 per page, A-founder-2026-10-24a; hub products-first head, AC-89; TASK-536 deleted `shop.root.demoNotice`; TASK-406 margin sentence; spec 018 "Track an order"; the PDP's chooser link). Root cause of the pseudo-locale `?page=2` 404 found outside the Only-touch list (build wrapper's existence manifest). Tests updated; next: draft PR, `qa:sweep` run, read the QA-4 files.
- 2026-12-10 (2): PR #800. `qa:sweep` run 48463990106 on d30e918d5: every changed case green except `links` (two more stale expectations, fixed in 6ddbbe3), the country occasion's first screen (measured, carried forward) and the pseudo-locale `?page=2` (carried forward). Run 2 (48478879070, after a rebase on main) is below.

- 2026-12-10 (3): `qa:sweep` run 48478879070 on 6e5ffd053 (rebased on main): every QA-4 file green except CF-1 (listing-params L344, both projects) and CF-2 (listing-first-screen L342 occasion at 1280 and 390, en and en-gb; frame-laptop-band L544 occasion at 1280). `links` green in all four locales; the run-1 `frame-laptop-band` L544 reds on `/en-gb/send-flowers-to/poland` did not recur.

## Carry-forwards found by this task

- **CF-1, pseudo-locale listings with a parameter answer 404** (`tests/e2e/listing-params.spec.ts` L344, `/ar-XB/poland/flowers?page=2`). Root cause: `scripts/build.ts` imports `src/lib/existence.ts` in a Node process that has not loaded `.env.local`, so its `LOCALES` holds no pseudo-locale and `publicPathOf()` drops every `/ar-XB` and `/en-XA` path from `.next/existence-manifest.json`. `next start` loads `.env.local`, routes the pseudo-locales, and `manifestAdmits()` then refuses their per-request listings (`listingExists()` false, `notFound()`), while the prebuilt bare pages still answer 200. Fix, outside this task's Only touch: let `publicPathOf()` admit `PSEUDO_LOCALE_CODES` (a pseudo path is in the prerender manifest only where the build routed it), or load the env in the wrapper before the import. Needs a row (owner: `src/lib/existence.ts`, spec 012b).
- **CF-2, the country occasion's first row is below the fold** (`listing-first-screen.spec.ts` L342 occasion at 1280 × 800 and 390 × 844; `frame-laptop-band.spec.ts` L544 occasion at 1280 × 800). Measured on run 48463990106: at 1280 the header ends at y 175, the listing head spans 211 to 396 (H1 217 to 266, then the date line, the quiet line and the toolbar), and the first-row price ends at 825 against the bound 800; the board (`country-occasion-desktop.dc.html`, lh:2026-10-24b) puts it at 761, with the photo top at 356. The card itself matches the board (about 405 px from card top to price bottom); the 64 px are above the grid: the header ends about 60 px lower than when the board was measured, and the occasion's date line is the one row the category and shop root do not carry, which is why only this page type fails. At 390 the phone header ends at y 122 against spec 004's 65 px (TASK-604, QA-5's `phone-chrome` reds), which alone pushes the first photograph past 340. The app is wrong against the board, and the fix is in the header (TASK-604) or the occasion head (`src/modules/catalog/ui/CountryOccasionPage.tsx`, `ListingChrome.tsx`), neither in this task's Only touch. Re-run these two files after TASK-604 lands; if the 1280 case is still over, the occasion head needs a row.

## Result

PR [#800](https://github.com/itsahmeds/flowers-overseas/pull/800). Tests only: no app file changed, because every red inside the Only-touch list was a test left behind by an approved change, and the two app faults found sit outside it (CF-1, CF-2). Verdict per test:

| Test | Verdict | Cited change |
|---|---|---|
| `e2e/country-category.spec.ts` L139, L175, L207, L256 | stale | 24 per page: spec 008 AC-10 as amended by §14 A-founder-2026-10-24a, AC-29, AC-91 (TASK-390). Roses 15 (one page, no pager); pager cases read mixed flowers (50: 24, 24, 2) |
| `e2e/country-shop.spec.ts` L108, L130, L187 | stale | same; AC-91 "24 cards" on page 1 |
| `e2e/listing-params.spec.ts` L79, L127 | stale | same; T-10 "24 items on page 2" |
| `e2e/listing-params.spec.ts` L344 (was L338) | app fault, CF-1 | n/a |
| `e2e/listing-depth4-params.spec.ts` L59, L81, L103 | stale | same; mixed flowers in en-gb and de, three pages, union 50, page 4 a 404, roses `?page=2` a 404 |
| `a11y/country-category.spec.ts` L67 | stale | same; audits mixed flowers `?page=2` |
| `e2e/listing-first-screen.spec.ts` L476 (T-36) | stale | TASK-536 deleted `shop.root.demoNotice`; the deleted sentence is pinned |
| `e2e/listing-first-screen.spec.ts` L671 | stale | spec 045 §14 A-orchestrator-2026-12-09f, AC-21 (TASK-406): the margin sentence, flag seeded on |
| `e2e/listing-first-screen.spec.ts` L1101 | stale | spec 008 AC-89, `occasion-hub-*.dc.html` cm:2026-10-24a: picker, grid, then destination rows |
| `e2e/listing-first-screen.spec.ts` L298 / L342 (occasion) | app fault, CF-2 | n/a; the failure message now lists every block above the grid |
| `e2e/frame-laptop-band.spec.ts` L486, L541, L676 (hubs) | stale | AC-89 and the hub boards: H1 `.cm-h1` = `--text-3xl-fluid`, the picker's "Show prices" is the way to a price, no lead figure |
| `e2e/frame-laptop-band.spec.ts` L541 (occasion 1280) | app fault, CF-2 | n/a |
| `e2e/listing-gates.spec.ts` L317 | test wrong | `alternatesFor()` clusters over https only; the control is now "clusters printed iff the origin is https" |
| `e2e/listing-gates.spec.ts` L463 | test wrong | evergreen hubs print "Any day of the year", no table (A1, AC-89, hub board); T-23 opens the dated Mother's Day hub |
| `e2e/links.spec.ts` L255 | stale | spec 018 §5.3 "Track an order" (TASK-339); spec 048 For business where its content file exists (TASK-480); Popular choices replaced the trending row (TASK-386) |
| `e2e/pdp-reachability.spec.ts` L163 | test wrong | the PDP's "change destination" chooser link (spec 004 A-founder-2026-10-24a item 3, TASK-392) has a product URL's shape; excluded by its chooser segment, its 200 still checked |

CI: `qa:sweep` runs 48463990106 (d30e918d5) and 48478879070 (6e5ffd053, rebased on main); in run 2 every QA-4 test passes except the CF-1 and CF-2 cases above. Local gates: typecheck, eslint on the changed files, format:check, i18n:check, check:no-db, codebase:map --check, all exit 0. No build, Playwright or unit run locally (work order); no unit file touched.
