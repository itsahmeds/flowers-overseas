# TASK-567 — Spec 011 open ends from TASK-216: (1) the `demo_order` retention row: after 30 days, in non-production databases only, delete the photos and other assets of demo and test orders (storage objects and asset rows) while the orders and their append-only events stay; (2) `R2_PRIVATE_BUCKET` becomes required at boot wherever the florist inbox is switched on, optional elsewhere

Row: `TASKS.md` → TASK-567. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-567`; keep it current by editing this file, not the row.

## Binding

Rulings (orchestrator, delegated, 2026-12-09): (1) TASK-211's `demo_order` row is met by deleting the assets, not the orders: a sweep handler, in non-production databases only, deletes the stored photos and asset rows of orders with `mode IN ('demo','test')` older than 30 days; the orders and `order_event` rows stay (the event log refuses DELETE and that guard is never disabled). Test it on a scratch Postgres 16 and prove it refuses to run against production. (2) `R2_PRIVATE_BUCKET` is required by the env contract wherever the florist inbox flag is on and optional elsewhere; update `lib/env.ts`, `src/lib/railway.ts` and `.env.example` and test both cases. Update the RoPA row and the florists runbook (TASK-216 told florists not to rely on the 30-day deletion; it now holds). Work order `.claude/state/wo-1208.md`.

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
