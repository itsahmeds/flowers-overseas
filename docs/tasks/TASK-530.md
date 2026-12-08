# TASK-530 — Sign-in works in a browser and `/admin` loads

Row: `TASKS.md` → TASK-530. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-530`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/012-admin-v0.md`, `specs/011-for-florists-vendor-inbox.md`, `specs/018-tracking-account.md` (sign-in ACs); bug in merged work. Blocker: nobody can sign in to admin, the florist portal or a buyer account in a real browser; the origin check must stay strict (CSRF), only the null-origin cause is fixed. Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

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

- 2026-12-08 05:25: QA-01..03 (sign-in pages `strict-origin`, `src/lib/auth/referrer.ts`) and QA-04 (`publishHomeCounts(actor, roles)`) with unit tests; draft PR #633.
- 2026-12-08 05:27: QA-27 (`adminOccasionName`, the calendar reads the `catalog` namespace) with a unit test.
- 2026-12-08 05:31: QA-28 (`-reviews` maps to the reviews page; the manifest writer drops routes prerendered as 404) with unit tests; e2e `tests/e2e/sign-in-origin.spec.ts`. Next: clean-env build in the slot, a local Chromium run of the e2e, finish.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
