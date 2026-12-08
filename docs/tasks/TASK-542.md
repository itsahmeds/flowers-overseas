# TASK-542 — Peak fee line follow-ups

Row: `TASKS.md` → TASK-542. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-542`; keep it current by editing this file, not the row.

## Binding

Peak fee line follow-ups: a peak order's florist payout is flagged `unpriced_lines` since the fee became its own `surcharge` line (PR 650), and admin refund suggestions ignore `surcharge` lines; both must count the fee exactly. Also the buyer emails still print the old en money format ("45.90 £") that PR 637 changed on pages. Specs: the payouts spec (030b), the admin refund spec (020a), `specs/003-i18n-foundation.md` A-orchestrator-2026-12-08a; money. Found by TASK-540; payouts and refunds must equal what the buyer paid for the fee, to the minor unit. See `docs/tasks/TASK-540.md` carry-forwards. Work order `.claude/state/wo-1208.md`.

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
