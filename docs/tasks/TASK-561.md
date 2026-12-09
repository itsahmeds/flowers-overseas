# TASK-561 — Category and occasion listings take curation positions from only the first N places of the country's name order, so most cards fall back to SKU order: give every card its true curation position

Row: `TASKS.md` → TASK-561. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-561`; keep it current by editing this file, not the row.

## Binding

Category and occasion listings must place each product at its real curation position in the country's order, not only the first N. Fix the position lookup so every card gets its curation position; the order stays band, photo, curation, SKU (spec 045 A-orchestrator-2026-12-09f). Update the order fixtures on purpose and add a case with more products than N that is red on today's main. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-09: `inDefaultOrder` ranks against the whole `curatedProducts()` list; two TASK-561 cases in `tests/unit/margin-listing-order.test.tsx`, red on main. Next: regenerate the listing schema fixtures.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
