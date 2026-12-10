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

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
