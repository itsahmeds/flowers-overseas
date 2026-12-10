# TASK-628 — Listings and home: first screen under the new header, price line once, 44 px controls

Row: `TASKS.md` → TASK-628. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-628`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### BUILD-2: listings and home first screen, price line once, 44 px controls (specs 008 -10l, 004 -10m, 043 -10n; boards of PR 836)
- Build the boards `home-desktop`, `country-occasion-desktop`, `country-occasion-mobile`, `system/components` and the country shop/category notes: the spacing reductions listed on the boards, "Every price includes VAT and delivery." once above the grid (new copy `shop.grid.pricesInclude`, approved, delegated), visually hidden VAT text on each card, the quiet line without its price part, and every control the board marks under 44 px fixed to 44 px. First-screen tests to the amended bounds (home ≤ 740 at 1440, occasion ≤ 800 at 1280, ≤ 430 at 390).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the home, listing head, product card and notice bar/breadcrumb/sort components the boards name, their message keys and meta, their tests and baselines, `docs/tasks/TASK-628.md`, the TASK-628 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-10):** the hubs' (`CountryPicker variant="flat"`) and the header selector's phone chips are still 40 px (`max-md:min-h-[40px]`); no board marked them, so they wait for one. TASK-627 builds the product page's related row from its board: this PR already prints the grid line there (`ProductPage.tsx`, `data-fo-grid-prices`) and dropped `qualifierBelow`; 627 keeps that one line on rebase.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: finding re-proved on main by reading the code: every "Code today" value on the `d1210` boards (hero `md:pt-[26px]`, selection `md:py-[44px]`/`md:mb-[22px]`, quiet offset 14/16, head 6/6/6/14/10/20, trail links 24 px, sort select 40 px, trust link 32 px, home chips 40 px on a phone, Polski 32 px wide) was in the code, and the card printed "Includes VAT and delivery" visibly. QA-6b's CI numbers (768 against 740, 825 against 800) are the sweep's.
- 2026-12-10: built on PR 839: copy key + drafts + approval row; card price alone (hidden words), the grid line on the three listings and the related row, quiet line without its prices part, the boards' spacing tokens, 44 px targets; unit tests red then green; e2e T-126 (new) and T-97 (in listing-first-screen) written for CI. Next: CI and the Linux visual baselines (label `visual:baselines`).
- 2026-12-10: CI on 8e4162b3: T-126 green with the bounds met; T-34 and T-55 still expected the old 16/14 px trail gap on the country listings (now 8, per the boards) and the card preview's CSS non-empty check read -10 B of Brotli noise; both tests fixed, rebased on main, baselines committed from the visual-baselines run.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#839](https://github.com/itsahmeds/flowers-overseas/pull/839). One copy key, `shop.grid.pricesInclude` ("Every price includes VAT and delivery.", en approved under delegation and recorded in the ledger; de/pl machine drafts), drawn once above the grid on the three country listings and the product page's related row; each card keeps the words as visually hidden text after its price; the quiet line drops its prices part. Spacing follows the `d1210` boards, and every control under 44 px in the first screen is 44 px. Tests: unit, two new files (`listing-grid-price-line`, `first-screen-targets`) plus six updated, 182 green in the touched files, each fix shown red with its subject removed; e2e, new `first-screen-bounds.spec.ts` (T-126), T-97 in `listing-first-screen.spec.ts`, and T-34/T-55 gaps moved to 8 px on the country listings; visual, 45 Linux baselines regenerated by the workflow. CI measured (T-126): home first photo top 732.3 at 1440 x 900 (bound 740), 633.0 at 390 x 844 on /en and /en-gb (the phone board was not redrawn; bound 684 = 844 - 160); listings at 1280 x 800, first photo top 354.8 and first-row price bottom 763.9 (occasion 386.0 / 795.2, bound 800); header 113/122 = `HEADER_STICKY_HEIGHTS`. Handed on: the hub and selector country chips stay 40 px on a phone (outside this task's boards); TASK-627 should keep the related row's single line. Reds that are main's, not this PR's: email-buyer de/pl snapshots, site-footer de/pl colophon, admin-scans, seed-diff, sitemap noindex fixture (TASK-637 and friends), pl basket/checkout baselines, and stale visual baselines this diff does not move.
