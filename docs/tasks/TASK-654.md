# TASK-654 — Date chips and price line hold still when the display font loads

Row: `TASKS.md` → TASK-654. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-654`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### FONT-1: the buy form's date chips and price line move when the display font (Fraunces) loads
- Found by TASK-652 (PR 878): 190 to 323 ms after first paint, a centred, balanced date chip (e.g. "Tue, 15 Dec") breaks into lines differently in the fallback font than in Fraunces, and the price line's "Includes VAT and delivery" moves 6 px when the Fraunces price swaps in. Shift about 0.00005, invisible, and only on days such a date is in the row. TASK-652 rightly moved the Caveat test to measure only the Caveat swap; this shift is separate. Decision (orchestrator, delegated): match the d1210 board, which draws the chip as fixed lines (weekday over date), and keep the price line's box from moving (metric-matched fallback or reserved line); prove with a from-first-paint shift measurement of the buy form equal to 0 on a date that breaks differently, never a tolerance.

Match the d1210 board; zero shift, never a tolerance.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the buy form date chip and price line components, their e2e shift test, `docs/tasks/TASK-654.md`, the TASK-654 row.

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

- 2026-12-11: red test first, `tests/e2e/product-font-swap.spec.ts` (Fraunces held at the network, tall viewport, from first paint, sources in `[data-fo-pdp-buy]`, exactly 0). Next: its red CI run on main's code, then the chip's fixed lines and the price line's own line.
- 2026-12-11: red on main's code, CI run 48711850825 (head dcb0e913c), all 8 cases: desktop the inclusive text +6 px (en, en-gb, de) / +3 px (pl) and `b "Tue, 15 Dec"` re-breaking (en); phone the price block's start -7 px (-3 px pl, the price wider than the inclusive text widens its column) and the chip. The first run (48707269630) failed in the harness only: `document.fonts.load()` with the whole stack tried the Linux-absent `local()` fallback faces (NetworkError). Fix pushed (7a1c8b587, ca96c616b): chip fixed lines, inclusive text its own line from md, phone block anchored at its end by direction. Next: green run, visual baselines (the desktop price line and the date chips change).
- 2026-12-11: green on the fix, CI run 48773200686 (head f1a8d592c): all 8 cases pass first try, e2e/a11y/unit/build green; `visual` red only on the 7 baselines this change moves. Linux baselines committed from visual-baselines run 48773200769 (7 looked at and explained, 6 runner-noise PNGs with the manifest, `--verify` 309/309). Next: CI on the final head.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #883. FONT-1 was real on main: CI run 48711850825 (test only, head dcb0e913c) was red in all 8 cases. Desktop: the inclusive text moved +6 px (en, en-gb, de) or +3 px (pl), and `b "Tue, 15 Dec"` re-broke (en). Phone: the price block's starting edge moved 7 px (3 px pl) and the chip re-broke. The fix has three parts. (1) The date chip draws fixed lines, the weekday over the day and month (`d1210` `.pv-day`), each `white-space: nowrap`. The radio's name is the one `deliveryDate` string, in an sr-only span, and the drawn lines are `aria-hidden`. There is a new `dayMonthShort` style in the i18n formatter. (2) From `md` the inclusive text has a line of its own under the price, which adds 24 px to the buy column at 1440. (3) Below `md` the price block keeps the board's look (top right, lines ending at the sheet's end), with its CSS direction set opposite to the page's, so its starting edge is that fixed end. Tests: e2e `tests/e2e/product-font-swap.spec.ts` (4 locales x 2 projects). It holds Fraunces at the network, uses a tall viewport, counts from first paint any shift with a source in `[data-fo-pdp-buy]`, and expects exactly 0. Unit: `pdp-i18n` T-31 (name and drawn lines per locale) and `product-page` HOLE 4 (name, lines `aria-hidden` and nowrap, the day number). Visual: 7 Linux baselines moved by this change. No local build or browser was run; CI is the proof. **Carry-forward (not this task's scope):** the phone's docked bar (`StickyActionBar`, outside the buy section) also prints the price in Fraunces, and its "Try a demo order" button moved 7 px on the same swap (run 48711850825, mobile). It needs its own row.
