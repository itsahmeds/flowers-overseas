# TASK-649 — Script transfer back under the Lighthouse budget on every page

Row: `TASKS.md` → TASK-649. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-649`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### LH-2: script transfer over budget on every audited URL (Lighthouse now measures again, run 48677522775)
- 133 102 B on the 24 non-product URLs (budget 131 072 B, 2 030 B over) and 134 682 B on the 4 product URLs (budget 133 120 B, 1 562 B over). Every page loads the same two largest chunks, 63 064 B and 37 921 B. Find what grew into the shared chunks while the job could not run (candidates: motion/morph, consent banner, anything newly imported by the layout) and take it out of first load (lazy import, server component, smaller dependency). Never raise the budget. Lighthouse reports: scratchpad lhci-48677522775. Found by: TASK-648 (PR 872).

Launch blocker. Never raise a budget; prove on CI's lighthouse job.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the components and imports that put the extra bytes in the shared chunks, their tests; never lighthouserc.json, `docs/tasks/TASK-649.md`, the TASK-649 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-11):** the `#send` handler in `MotionIsland.tsx` still carries a
  `[data-fo-hero-card]` branch no page renders since TASK-543 (~30 B Brotli). Removing it moves
  spec 042 AC-1's in-context morph measure (`tests/unit/interactions-budget.test.ts`) from 396 to
  411 B, over its 400 B cap, although the morph itself does not change. Whoever next touches the
  morph or that cap should measure the morph in isolation rather than as a delta of the whole
  module, then drop the branch.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-11: re-proved on main. One local build (build slot, source maps on for that build only,
  not committed) reads the same chunks CI does: `/en` 126.1 KB Brotli by `budget:client-js`, +4.6 KB
  on the 10-24 baseline. Application code in first load is ~4 KB; the growth is mostly Next 16.4.2 to
  16.4.6 (TASK-529, a security bump, not revertible) plus the after-paint chunk every page fetches
  (5.8 KB: motions, search suggestions 1.7 KB, remembered country 0.9 KB, sort). Fix: the search
  suggestions load at the header field's first interaction (spec 045 §5 "only on the first focus of
  the field", AC-27) in their own chunk, and the remembered country is imported only while `fo_dest`
  is set. Both features unchanged for a visitor; neither is fetched by a cookieless, untouched load.
  Next: CI's lighthouse job on the PR head for the per-URL numbers.
- 2026-12-11: CI run 48692820485 on dce6f7a26: 131 099 B on every non-product URL (27 B over),
  132 679 B on the product pages (under 133 120). Two more cuts from the after-paint chunk:
  `i18n/client.ts` is now re-exports only (`client-money.ts`, `client-duration.ts`) so the countdown
  can stop loading the money formatter, and the motions lose the dead shimmer and hero-card lines
  (the sentence left with TASK-386, the hero card with TASK-543). The e2e-shard 2 red
  (`product-card-preview.spec.ts:121`, Caveat swap) is the same test red on main's run 48677522775.
- 2026-12-11: CI run 48704392909 on 51ff8ee1 stopped at `test-unit`: spec 042's morph cap
  (`interactions-budget.test.ts`, "adds at most 400 B Brotli to the motion module") measured 404 B,
  because the morph's in-context Brotli delta moves with the code around it (main 399 B). Removing
  the dead hero-card branch alone takes it to 411 B, the shimmer alone to 396 B, so the hero-card
  branch stays (carry-forward below). `jobs-internal.test.ts` "tick ... 29 times, got 30" is red on
  a clean `origin/main` worktree too: not this branch.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 880. The finding was real: one local build read `/en` at 126.1 KB Brotli by `budget:client-js`
(+4.6 KB on the 10-24 baseline), the same chunks CI's run 48677522775 measured. Source maps put the
two big shared chunks (63 064 B, 37 921 B in Lighthouse) wholly in React DOM and the Next router,
grown by Next 16.4.2 to 16.4.6 (TASK-529, a security bump, not revertible), so the cut came from the
after-paint chunk every page fetched: the header's search suggestions (~1.7 KB) now load at the
field's first pointer press, focus or input (spec 045 §5, AC-27) in their own chunk, with letters
typed during the load asked for on mount; the remembered country's fill (~0.9 KB) is imported only
while `fo_dest` is set, so a cookieless load fetches none of it, and `budget:client-js` knows its
chunk marker. That measured 131 099 B (27 B over) on CI, so `i18n/client.ts` became a barrel of
re-exports (the countdown no longer needs the money formatter's file) and the motions lost the dead
lines for the retired home sentence (the dead hero-card branch stays: see Carry-forwards). No feature removed, `lighthouserc.json` untouched, no budget changed. Tests: unit
cases in `deferred-set`, `client-js-budget`, `remembered-country`, `search-suggest`, `i18n-client-money`
(each red before or under mutation, eight mutations); e2e `deferred-chunks` holds an untouched load to no interaction chunk.
The per-URL Lighthouse numbers on the PR head are in the PR description ("Numbers"), from CI's
`lighthouse` job; the build slot was taken once (one `next build`, source maps for that build only,
reverted) and `.next` deleted.
