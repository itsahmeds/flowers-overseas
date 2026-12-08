# TASK-539 — Tonight's leftover defects

Row: `TASKS.md` → TASK-539. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-539`; keep it current by editing this file, not the row.

## Binding

Tonight's leftover defects: PayStep.tsx:632's second executable inline script (CSP hash), PlanBuyForm.tsx client code inside `src/modules/catalog` (spec 005 AC-3 boundary), the 9 routes with no `@header` page (plan, business sent, reviews), the dead sentence-picker and `OccasionTiles` files and keys, the waitlist email copy outside `messages/en.json`, the email address in `docs/runbooks/local-setup.md:149,158`, `capacity/rows.tsx`'s duplicate occasion-name lookup, the de/pl guarantee-link test expecting English, and the date-row chip test at a 2027-03-24 clock. Specs: `specs/004-design-system-layout.md`, `specs/005-catalogue-pricing-module.md` AC-3, `specs/013` CSP; bugs in merged work. Collected from TASK-522 parts 5 and 6, TASK-398, TASK-432 and TASK-530 reports (2026-12-08); each fix gets a test that fails on main. File:line detail is in `docs/tasks/TASK-522.md` (Result, parts 5 and 6), `TASK-398.md`, `TASK-432.md` and `TASK-530.md` carry-forwards. Work order `.claude/state/wo-1208.md`.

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
