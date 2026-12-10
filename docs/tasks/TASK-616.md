# TASK-616 — First-screen browser tests after the header fix

Row: `TASKS.md` → TASK-616. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-616`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-6b: first-screen browser tests left red after TASK-603 and TASK-605, waiting on the header fix
- Severity: P2
- Where (all e2e, red in CI):
  - `home-v3-products` L144 (spec 004 AC-94): first product card top at 768 px against 740 at 1440. Home matches its board; the header above grew (two-row header, 62 px notice bar, TASK-604's files).
  - `listing-first-screen` L342 and `frame-laptop-band` L544 (CF-2): country occasion page price bottom 825 against 800 at 1280 (board 761); at 390 the phone header ends at 122 against 65 (TASK-604).
  - `hub-first-screens` AC-45, destinations hub at 390: a 134.6 px "empty band" because the page ends after seven rows (TASK-291) and the test measures only `<main>`.
  - `listing-first-screen` L1101 expects chips before the grid on occasion hubs; spec 008 AC-89 reverses that.
  - `frame-laptop-band` uses a hub selector that no longer exists; `MotionIsland.tsx` keeps a dead `[data-fo-trending-pick]` selector.
- Ruling (orchestrator, under the founder's blanket approval of 2026-10-31, recorded as delegated): for AC-45 the footer is content, so a page that ends early with the footer in view has no empty band; measure to the footer, not the end of `<main>`. The chip order follows AC-89.
- Fix: after TASK-604 merges, re-measure the first three against the boards. If the header now matches its board, the rest is test or layout tuning in the page's own files; if the header still exceeds the board, fix the header. Update the stale tests with citations. Remove the dead selectors.
- Found by: TASK-603 (PR 800) and TASK-605 (PR 802) fixers, carry-forwards.

Depends on TASK-604: start only after it merges.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the listed e2e tests, `src/modules/ui/motion/MotionIsland.tsx` (or wherever MotionIsland lives), and the occasion page and home layout files if the re-measure shows a real layout fault, `docs/tasks/TASK-616.md`, the TASK-616 row.

#### Added 2026-12-10 06:58Z by the orchestrator (after TASK-604, PR 799)

TASK-604 found the header is the size its approved spec draws (spec 045: 113 px from 768 px wide, 122 px on phones, AC-42). So the header is not the fault: the home and occasion pages must fit their first screen under that header, or, if the boards themselves were drawn for the old header, say so with numbers and stop (a board change is a design decision). Also in scope, from TASK-604's carry-forwards:
- `text-fit` (9 cases, spec 004 AC-118 (b)): hub headings at 768 px get 212.4 px where 216 is needed. Fix the hub grid.
- `CountryPicker.tsx:235`: a missing space joins two classes so neither applies. Fix it and refresh the affected visual baselines through the baseline workflow.
- `HEADER_STICKY_HEIGHTS` still says 114; set it to the spec's value and update its unit tests.
- Confirm the `/pl` home layout shift (0.128) is gone after PR 802; if not, fix it.

Only touch is widened to: the hub grid component, `CountryPicker.tsx`, the file holding `HEADER_STICKY_HEIGHTS` and its unit tests, the home and occasion page layout files, and the baselines those changes move.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-10, the first-screen boards were drawn for the old header (to the orchestrator; open).**
  `home-desktop.dc.html`, `country-occasion-desktop.dc.html` and `country-occasion-mobile.dc.html`
  all draw the one-row header (`.cm-hdr`: `.cm-row` 76 px plus its 1 px rule; the phone's 64 px
  row plus its rule), not spec 045's two rows (113 px from 768, 122 on a phone;
  `chrome-desktop.dc.html` `.sx-r1` 64 + `.sx-r2` 48 + rule). The pages match their boards below
  the chrome (occasion at 1280: chrome bottom to first photograph 241 px in the app, 241.4 on the
  board; at 390: 271.6 against 273). Measured on `qa:sweep` run 48496999237 (head 593329f8b,
  `main` plus test-only edits):

  | Page, viewport, measure | Bound | Board (old header) | Board under the approved header | App on `main` |
  |---|---|---|---|---|
  | Home `/en`, `/en-gb`, 1440 × 900, first card photo top (spec 004 AC-94) | 740 | 708 | 744 | 768.25 |
  | Country occasion `/en{,-gb}/poland/occasions/mothers-day`, 1280 × 800, first-row price bottom (spec 043 AC-41) | 800 | 761 | 797 | 825.17 |
  | Same, 390 × 844, first photo top (AC-41) | 340 | 338 | 395 | 393.59 |

  The rest of the desktop overrun is the notice bar: 62 px in the app (`NoticeBar.tsx` gives each
  utility link `min-h-(--target-min)`, 44 px, plus 9 px padding twice) where
  `chrome-desktop.dc.html` and spec 004 §14 A23 ("a 37 px utility strip") draw 37.6 px; the 44 px is
  spec 004 §5.3's tap-target rule. With the drawn bar the app would read about 743.9 (home) and
  800.8 (occasion at 1280; the card is 4 px taller than drawn), both still over their bounds.
  Nothing changed here: a board change, an AC bound and the tap-target rule are design or spec
  decisions, and `NoticeBar.tsx`/`SiteHeader.tsx` are outside this brief. Options:
  (a) amend the bounds for the two-row header: AC-94's photo top at 1440 × 900 to 770 with today's
  bar (745 with the drawn bar); AC-41's first-row price at 1280 × 800 to 826 (801); AC-41's phone
  first photo top to 395;
  (b) redraw the home and occasion first screens for the two-row header (home: 4 px off the hero or
  "Our selection" top, plus 25 px while the bar stays 62; occasion phone: 54 px off a head that has
  no spare row); (c) the notice bar at its drawn 37 px with the 44 px hit area kept by a negative
  block margin (recovers 24.4 px at every desktop width; not enough alone, see above).

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10 12:37: PR 819 (draft). Step 1 (593329f8b, main plus test-only edits): AC-45's probe counts the page footer (the ruling), MotionIsland's dead `[data-fo-trending-pick]` gone; `qa:sweep` run 48496999237 on it is the re-measure of `main`. Step 2 (942fe3055): hub about/dates sections two columns from `lg`, the picker field's classes as two whole strings, `HEADER_STICKY_HEIGHTS` 113 from `md`, unit tests red then green. Boards read: `home-desktop`, `country-occasion-{desktop,mobile}` draw the old one-row header (`.cm-hdr`, 76 px + rule); `chrome-desktop` draws the notice bar at 37 px. Next: read run 1, then `visual:baselines`, then sweep run 2 on the fixes.
- 2026-12-10 13:30: run 1 read: text-fit 9, home AC-94 768.25, occasion 825.17 / 393.59, destinations AC-45 134.56 red; `/pl` home and header CLS, `listing-first-screen` L1101 and every `frame-laptop-band` hub case green (already fixed by PR 800 and 802). AC-45's footer counted by its text left the band (main's 64 px padding plus the footer's 64 px top padding), so the probe now takes the footer's box (188cfee4a). First screens escalated (above). `visual:baselines` run 48501542320: 44 files differ, 27 are this change (looked at every one), 17 are not and keep their bytes; manifest entries moved for the 27 only, `--verify` 306 matched. Next: sweep run 2 on the head.
- 2026-12-10 14:20: sweep run 2 (48504223237, a5d7709f4) read: text-fit 9 and AC-45 green, the 27 baselines green; the only reds of this brief are the escalated first screens. Rebased on `main` (TASK-618's sign-in baselines; `--verify` 306 matched). Ready; `in_review`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#819](https://github.com/itsahmeds/flowers-overseas/pull/819). Re-proved on `main` with
`qa:sweep` run 48496999237 (head 593329f8b: `main` plus test-only edits), fixes proven on run
48504223237 (head a5d7709f4); the head after that adds docs and a rebase only.

| Item | Red before (run 1) | Cause | Fix | After (run 2) |
|---|---|---|---|---|
| `text-fit.spec.ts:164`, 9 hub cases at 768 (spec 004 AC-118 (b)) | red, 212.4 px for 216 | `md:grid-cols-[4fr_7fr]` gave the hub headings' column 212.4 px at 768 | the four hub sections (`CategoryHubPage.tsx:102`, `OccasionHubPage.tsx:146`, `:178`, `OccasionsIndexPage.tsx:181`) take two columns from `lg` | green |
| `hub-first-screens.spec.ts:297` AC-45, `/en-gb/send-flowers-to` at 390 | red, 134.56 | the probe measured `<main>` only; the page ends after seven rows | the ruling: the footer's box counts as content (counting only its text still read 134.56, the footer's 64 px top padding) | green |
| `CountryPicker.tsx` missing space | unit red 3 of 4 (`tests/unit/country-picker-field.test.tsx`) | the class sorter trims a leading space in a literal, joining `placeholder:text-ink-3fo-country-field-phone` | two whole class strings | unit green; 27 visual baselines refreshed, visual green |
| `HEADER_STICKY_HEIGHTS` | unit red with 113 expected | 114 counted the item row's rule twice | 113 from `md` (`header-model.ts:90`, `:92`); two unit tests updated | unit green |
| `MotionIsland.tsx` dead `[data-fo-trending-pick]` | n/a | no element carries it since the v3 home | removed | n/a |
| `/pl` home CLS 0.128 (`home.spec.ts` L277, `header.spec.ts` :184) | green | fixed by PR 802 | none | green |
| `listing-first-screen.spec.ts` L1101 chip order, `frame-laptop-band` hub selectors | green | fixed by PR 800 | none | green |
| Home AC-94 at 1440 (768.25), occasion AC-41 at 1280 (825.17) and 390 (393.59) | red | boards drawn for the old header | **escalated**, see Escalations | red |

Visual baselines: run 48501542320 rewrote 44 files; 27 are this change and were each looked at
(16 desktop: the placeholder now `--color-ink-3`, 856 px at the field; 11 phone: the field 44 px
and its placeholder no longer clipped, pages 2 px shorter, the home footer's airmail stripe with
them); the 17 others (sign-in details, listing cards, product gallery placeholder, four home
sections, one checkout state) are not this change and kept their bytes. Manifest entries moved
for the 27 only; `pnpm visual:baselines --verify` reports 306 matched.

Other reds in run 2, none from this diff (all red in run 1 on `main` too): `basket-gates` and
`checkout-gates` missing e2e snapshots (TASK-618, merged after run 2), `locale-not-found` L33,
`head-dash-scan` L370, `tracking` L76 timeouts, `sign-in-express` visual (TASK-618).

Local gates: typecheck 0, lint 0, format:check 0, i18n:check 0, check:no-db 0, codebase:map
--check 0 (after regenerating for the new unit file); unit files touched, 9 files 237 tests
passed. No local build or browser run.
