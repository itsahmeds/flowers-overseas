# TASK-549 — Main's last fixable red checks: `client-message-graph` on `ImportPhotoDrop.tsx`, `admin-scans` (3 cases), `seed-copy` (1 case), and the integration cases `catalog-cms` T-19 (ICU money text "PLN 229.00") and `seed-insert-only` AC-13 (approval ledger); fix the code each names, or stop with the spec text when a check is wrong

Row: `TASKS.md` → TASK-549. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-549`; keep it current by editing this file, not the row.

## Binding

Red on main after tonight's merges, found by TASK-546, TASK-547 and TASK-548: unit `client-message-graph` (fails on `ImportPhotoDrop.tsx`), `admin-scans` (3 cases), `seed-copy` (1 case); integration `catalog-cms` T-19 (expects a money string ICU now renders as "PLN 229.00"; check spec 003 A-orchestrator-2026-12-08a for the en format rule) and `seed-insert-only` AC-13 (approval ledger). For each, run it alone first, read the spec it cites, fix the code. If the check is wrong against its spec, stop that item and report the spec text; never weaken a check. Out of scope, waiting on the founder: `consent-bootstrap`, `merchant-feed` term 6, `catalog-barrel`, the codebase map size, de/pl legal text. Work order `.claude/state/wo-1208.md`.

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
