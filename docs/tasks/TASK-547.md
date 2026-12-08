# TASK-547 — Unused code after TASK-543: `ProofRow`, `trending-provider` and `config/trending.ts` lost their last importer when the old home code went (PR 660); delete each with proof of no importer, with their tests and message keys only if nothing else reads them

Row: `TASKS.md` → TASK-547. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-547`; keep it current by editing this file, not the row.

## Binding

TASK-543's carry-forward (PR 660): `ProofRow`, `trending-provider` and `config/trending.ts` are unused since the old home code went. Prove each has no importer (search the whole tree, tests, scripts and routes), delete it, its own tests, and message keys only `i18n:check` and the review ledger agree are unread. A file still read anywhere stays, and the report says by whom. Work order `.claude/state/wo-1208.md`.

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
