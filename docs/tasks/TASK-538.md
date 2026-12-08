# TASK-538 — Record the 2026-12-08 delegated copy approvals in the review ledger

Row: `TASKS.md` → TASK-538. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-538`; keep it current by editing this file, not the row.

## Binding

Record the 2026-12-08 delegated copy approvals in the review ledger: every en key and seed row approved by the orchestrator under the founder's delegation tonight (TASK-416, 304, 305, 522, 531, 534, 535), as `import` rows in `seed/data/attestations.json` with `fileTextHash` of the exact text, then `pnpm review:index`. Specs: `specs/012b-cms.md` AC-30..33 (ledger); `specs/003-i18n-foundation.md`. Delegated, not founder words: reviewedBy says "founder (delegated)"; de/pl drafts stay unreviewed for the translations page. Work order `.claude/state/wo-1208.md`; the key and row list for TASK-538 is in `.claude/state/orch-state.md` (12-08 lines with 'Copy batch').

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

- 2026-12-08 (implementer): 110 ledger rows appended (71 en message keys, 39 product copy rows), 7 category and occasion seed flags set, `pnpm review:index` run, sitemap fixtures regenerated. Next: gates, PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
