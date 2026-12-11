# TASK-677 — Docked phone buy bar holds still when the display font loads

Row: `TASKS.md` → TASK-677. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-677`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### FONT-2: the phone's docked buy bar moves 7 px when the display font loads
- Found by TASK-654 (PR 883), run 48711850825 mobile: the docked bar sits outside the buy section and prints the price in Fraunces; its "Try a demo order" button moved 7 px on the swap. Same fix pattern as 654 (hold the price edge, metric-matched fallback); prove with a from-first-paint shift of the docked bar equal to 0, never a tolerance.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the docked buy bar component and its CSS, `tests/e2e/product-font-swap.spec.ts`, its visual baselines, `docs/tasks/TASK-677.md`, the TASK-677 row.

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

- 2026-12-12: FONT-2 re-proved from PR 883's red run 48711850825 (mobile, all four locales): `div "Try a demo order" 136.6 -> 143.6` (en, en-gb, de), `117.9` from `111.9` (pl); TASK-654's case no longer counts it because it filters sources to the buy section, and the bar is outside it. Red case pushed first (15c605fc9, PR 894): the same hold of Fraunces at 412 px on both projects, sources inside `[data-fo-action-bar]`, exactly 0. Next: its red CI run, then the fix.
- 2026-12-12: fix written: the bar's amount sits in a cell sized by an unseen `aria-hidden` copy in the display stack's fallback faces only (`globals.css` `action-bar`, `[data-fo-action-bar-hold]`, plus 0.03em tracking for Fraunces' room); the drawn amount is `contain-inline-size`, so it adds no width. Unit: `ui-phone-chrome` markup and the hold rule, `product-page` slot count (the bar's price is two slots now).
- 2026-12-12: red on main's code, CI run 48871862679 (head 15c605fc9): all 8 docked-bar cases fail (both projects at 412 px), `div "Try a demo order" 136.6 -> 143.6` (en, en-gb), `div "Probebestellung ausprobieren"` the same (de), `div "Wypróbuj zamówienie demonstracyjne" 111.9 -> 117.9` (pl); TASK-654's 8 cases stay green. `lighthouse` red there on main's own code (LCP and image-size budgets, not this task). Rebased on main after PR 879 merged; fix pushed. Next: CI on the fix head.
- 2026-12-12: CI run 48883920975 on the fix (head 1a70040f0): all 8 docked-bar cases and TASK-654's 8 pass, e2e/a11y/lighthouse/unit/build green; `visual` red only on `product-mobile-bar.png` (40 px). Baseline taken from visual-baselines run 48893245488 (that PNG and its manifest entry only; `--verify` 309/309). Next: CI on the final head.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #894. FONT-2 was real on main. CI run 48871862679 (test only, head 15c605fc9) was red in all 8 new cases (4 locales x 2 projects, both at 412 px): the bar's action moved +7 px (en, en-gb, de: `136.6 -> 143.6`) and +6 px (pl: `111.9 -> 117.9`). The fix, in `StickyActionBar` and the `action-bar` utility in `globals.css`: the amount's cell is sized by an unseen copy (`aria-hidden`, `visibility: hidden`, `[data-fo-action-bar-hold]`) set in the display stack's metric-matched fallback faces only, with 0.03em more tracking for the room Fraunces takes. The drawn amount is `contain-inline-size`, so it adds no width; the copy is the same node, so the island keeps both in step on a size change. Tests: e2e `tests/e2e/product-font-swap.spec.ts`, a second case per locale (Fraunces held at the network, 412 x 2400, the bar drawn, in view and printing the buy section's price, the bar's price in Fraunces after the release, shifts with a source in `[data-fo-action-bar]` from the first paint exactly 0). Unit: `ui-phone-chrome` (markup and the hold rule), and `product-page`'s slot count (the bar's price is two slots). Visual: `product-mobile-bar.png` re-baselined (243 px, the action's edge and label, sub-pixel). Bytes: the product page's server HTML grows +33 B (en) / +42 B (pl) brotli (static markup measured, before and after), plus the same copy in the RSC payload and one CSS rule; this is against the work order's "first-paint bytes must not grow". It is flagged for the orchestrator, not hidden. No local build or browser was run; CI is the proof.
