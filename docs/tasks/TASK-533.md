# TASK-533 — Mobile layout

Row: `TASKS.md` → TASK-533. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-533`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/004-design-system-layout.md`, `specs/008` hubs; bug in merged work. Visible to buyers on every phone; match the boards in `docs/design/`. Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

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

- 2026-12-08 05:30: tests (`tests/e2e/mobile-layout-qa.spec.ts`, three unit files) and the four fixes committed and pushed (draft PR 635). Next: red run on a build of `main`'s `src`, green run on the fix, clean-env build.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
