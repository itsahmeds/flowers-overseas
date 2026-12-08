# TASK-556 — Checkout defects found by TASK-208: every step overflows a 390 px screen at 200 % zoom (15 px on step 1 to 76 px on the confirmation; AC-37's zoom case is `test.fail`); the de and pl basket note is still English (`messages/{de,pl}.json` L497); the closed state puts `closed` and `product` in the URL against AC-34's `step`/`line`-only rule; and `deferred-set` is red because `DateTotals.tsx` is not listed

Row: `TASKS.md` → TASK-556. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-556`; keep it current by editing this file, not the row.

## Binding

Four defects in merged checkout work, found by TASK-208 (PR 694, `docs/tasks/TASK-208.md` Result). (1) AC-37: at 200 % zoom on a 390 px screen every checkout step is wider than the screen (15 px on step 1 up to 76 px on the confirmation); find each widening element and fix its cause (min-content widths, fixed sizes, long unbroken strings), never `overflow-x: hidden` on a wrapper; turn the `test.fail` zoom case in `tests/e2e/checkout-gates.spec.ts` into a pass. (2) `messages/de.json` and `messages/pl.json` line 497, the basket summary note, is still English ("Each price includes VAT and delivery to its address."): write de and pl drafts with `reviewed: false` (machine drafts are allowed for non-legal UI copy; this is a price-display line, so keep the meaning exact). (3) AC-34: the closed checkout state uses `?closed=` and `&product=`; only `step` and `line` may appear in a checkout URL, so carry that state another way (server state, a cookie already allowed, or the path) and keep the closed message working with JS off. (4) `deferred-set` is red because `DateTotals.tsx` (PR 685/688) is not in the listed set; list it or load it the way the set requires, reading the test first. Work order `.claude/state/wo-1208.md`. CI is down (GitHub billing): prove locally.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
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
