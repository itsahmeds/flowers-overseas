# TASK-576 — Pre-launch audit C2 and H3: English is 37 strings unreviewed (4.5%) and en-gb 38 (4.6%) against the 5% noindex limit, and help/FAQ, how it works, guarantee, about, delivery and for-florists have no approval record so they stay noindex; record the orchestrator's delegated approvals after it reads every text, and add a check that warns at 4%

Row: `TASKS.md` → TASK-576. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-576`; keep it current by editing this file, not the row.

## Binding

Stage 1: write `.claude/state/review-576.md` (main checkout, uncommitted) listing every unreviewed en and en-gb key or page that counts toward the 5% limit or keeps the six info pages noindex: key or page, exact text, where it shows. No edits. Stage 2, only after the orchestrator's message naming what it approved (delegated, founder blanket approval of 2026-10-31; the orchestrator reads every text): write `.claude/state/record-approval-576.py` in the shape of `record-approval-572.py` (ledger order, refuse changed text), run it, `pnpm review:index`; anything not approved stays unreviewed and is listed. Add a check (unit or i18n:check) that warns at 4% unreviewed per locale and fails at the noindex limit, so the audit's C2 is caught before it bites. Prove the six pages are indexable with a unit test against their robots output. Work order `.claude/state/wo-1208.md`.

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
