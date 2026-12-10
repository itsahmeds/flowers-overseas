# TASK-605 — Home and hub page e2e reds triaged and fixed

Row: `TASKS.md` → TASK-605. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-605`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-6: home and hub page suites red
- Severity: P2
- Where: `src/modules/ui/home/*`, occasion and destination hub views
- Owning spec: 007, 008
- Proof: e2e `home`, `home-round2`, `home-v3-products`, `hub-first-screens`, `hubs`, `photo-morph`, `dev-components`.

For each red test named above (assertions in `docs/tasks/TASK-578.md` `## Result`): decide whether the app is wrong or the test was left behind by a later approved design (cite the `docs/design/` file or spec amendment). Fix the app where the spec and design still want the tested behaviour; update the test only where an approved later change made it stale, and say which in `## Result`. Never weaken an assertion to go green. Do not build or run Playwright locally: prove green with the `qa:sweep` label on your PR (CI run), at most three runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/home/**`, the hub views, `src/app/(dev)/dev/components/**`, the e2e files QA-6 names, `docs/tasks/TASK-605.md`, the TASK-605 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, AC-94 on the home at 1440 × 900 (to the orchestrator; open).** The first card's
  photograph top is 768.25 px against AC-94's bound of 740 (`home-v3-products.spec.ts:144`,
  `/en` and `/en-gb`). The home matches `home-desktop.dc.html` (hero 26 px top, side photo 370 px,
  "Our selection" 44 px top and 22 px under its heading); the chrome above it grew after the
  board: the two-row header of spec 045 §14 A-founder-2026-11-08a (`chrome-desktop.dc.html`,
  "the header grows 37 px from 1280 up") and the 62 px notice bar (the board's is about 36 px;
  TASK-604's area). Options: (a) amend AC-94's bound for the two-row header; (b) a shorter hero
  photograph (370 to 340 px) or a tighter "Our selection" top, each a board change; (c) a
  shorter notice bar in TASK-604. Left red; nothing improvised.
- **2026-12-10, AC-45 on `/en-gb/send-flowers-to` at 390 × 844 (to the orchestrator; open).**
  The widest empty band is 134.6 px against 120 (`hub-first-screens.spec.ts`, AC-45). Since
  TASK-291 (spec 043 AC-9) the phone rows carry the country only, and the board
  `all-destinations-mobile.dc.html` (redrawn 2026-12-08) ends `<main>` after the seven rows, with
  the footer in the first viewport. AC-45 measures `<main>` only, so the footer's band counts as
  empty. Options: (a) AC-45 reads the footer's text as content on a page shorter than the
  viewport; (b) the phone shows more of the page (the lede or the regions) under the rows, a
  board change. Left red.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: the sweep's job logs, failure screenshots and one trace read (run 48437008365);
  each red triaged against spec 008 A-founder-2026-10-24a, spec 004 items 4, 5, 11, spec 043
  AC-10 and the boards. Two app fixes, the rest stale tests rewritten, two escalations. PR 802
  ready with `ci:full` and `qa:sweep`; next: read the sweep run on the head.
- 2026-12-10: run 1 read, two test expectations corrected (choice route, gallery header); run 2
  green on QA-6 except the two escalations. Done; `in_review`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 802. Two app fixes, the other reds stale tests rewritten to the later approved change (each
cited in the test and in the PR's verdict table), two escalations left red. No unit test added
(the Only touch list names the e2e files); each fix's proof is its sweep red turning green.

Per test (sweep assertion from TASK-578's `## Result`; verdict; `qa:sweep` run 1, 48466035362,
head 861201677):

- `hubs` L119 x4, no currency (`main button` 0): stale, spec 008 AC-7 as amended requires the
  picker. Now: one form in `<main>`, the picker, GET, action `/api/choose/{locale}/{key}`, no
  button outside it. Run 1 red on my first expected action (the chooser page); corrected.
- `hubs` L142 destinations first: stale, AC-89. Green.
- `hubs` L172 evergreen without `[data-fo-hub-dates]`: stale, AC-89 and the occasion-hub board's
  "Any day of the year". Green.
- `hubs` L183 links out of a hub: **app**, hook on a `<span>` inside the link; moved to the
  `<li>` (`HubProductsFirst.tsx`). Green, test unchanged.
- `hubs` L233 x3 six cards on the hub: stale, AC-72 as amended by A-founder-2026-10-24a. Now the
  hub's cards equal its count line and each country occasion page holds six or more. Green.
- `hubs` L248 Poland card: stale (first-screen card gone, AC-89); table half kept. Green.
- `hub-first-screens` L124 x8, L182, L199, L239 x4: stale, AC-89 and the hub boards' 2026-10-24a
  sections (no lead figure, no first-screen dates or pills). Rewritten to the products-first
  head and the first card as the one priority image. Green.
- `hub-first-screens` L288 lead photo on a phone: stale, removed with the reason.
- `hub-first-screens` L324 x12 hub ornaments: stale probe (the resting card shadow, spec 004
  A-founder-2026-10-19e clause 1 (c), exempt as in `listing-first-screen.spec.ts`). Green.
- `hub-first-screens` L324 destinations hub at 390, gap 134.6 px: **escalated**, red.
- `home` L90 x4 picker links: stale, AC-115/AC-116 (a) trust link in the hero card. Green.
- `home` L277 x3 `/pl` at 1280 swap shift 0.128: **app**, the sweep trace shows the H1 on two
  lines in the fallback italic; the H1 may now run into the column gap from `lg`
  (`HomeHero.tsx`). Green (0 in run 1), test unchanged.
- `home-round2` L53 "choices": stale, spec 043 AC-10 "Our selection". Green.
- `home-v3-products` L144 x2 AC-94 first card 768.25 > 740: **escalated**, red (header growth;
  TASK-604's notice bar is part of it).
- `photo-morph` L402 two home rails: stale (trending row gone, cards go through the chooser on a
  first visit); now with `fo_dest=pl` on the "Our selection" card. Green.
- `dev-components` L136: stale, the header's search forms (spec 045 A-founder-2026-11-08a).
  Run 1 red on my first version (it required a selector the gallery has none of); corrected.

`qa:sweep` run 2 (48478444594, head 1a8c1c119): every QA-6 red green except the two escalated
ones (`home-v3-products` L144 x2 and the destinations hub at 390). `hubs` L119 x4 and
`dev-components` L136 now green. One new red outside QA-6's list in that run, `photo-morph` L248
(listing card at 1280 × 800, `revealed` false twice): it passed in run 1 and in the `ci.yml` run
on the same head (48478444544), which failed L463's timing check instead. No file of this diff is
on that path (listing to product page), so it is read as flaky, not fixed here; run 3 was not used.

`ci.yml` 48478444544 on 1a8c1c119 is red, but not from this diff: 17 unit files (banned words,
admin scans, sitemap fixtures and others), `test-integration` (sitemap), `pages-check`,
`consent-active`, `audit`, and e2e reds outside QA-6. In the QA-6 files only the two escalated
cases failed.

Carry-forwards:

- `listing-first-screen.spec.ts` L1101 x8 (TASK-603's suite, red before this PR) asserts chips
  before the grid on occasion hubs; AC-89 puts the grid first. Same stale reading as the hub
  tests here.
- `frame-laptop-band.spec.ts` L541 and L676 select `main a[data-fo-hub-destination]` and
  `a[data-fo-hub-chip]`, which the products-first hub does not have.
- `MotionIsland.tsx` still matches `[data-fo-trending-pick]`, which no element carries since the
  v3 home (dead selector; motion module, not in this task's files).

Not in QA-6 but touched by the hook move: `frame-laptop-band.spec.ts` (TASK-603/604's list)
still selects `main a[data-fo-hub-destination]`, which the products-first hub never had.

Gates (local, head before rebase): typecheck 0, lint 0, format:check 0, i18n:check 0,
check:no-db 0, codebase:map --check 0; six touched-area unit files, 121 passed. No local build
or browser run.
