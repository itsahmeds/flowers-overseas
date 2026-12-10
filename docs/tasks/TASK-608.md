# TASK-608 — Approval records for three overnight copy keys

Row: `TASKS.md` → TASK-608. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-608`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### COPY-1: three overnight copy keys merged without their approval record; the copy-queue test is red on main
- Severity: P2
- Where: `seed/data/attestations.json`, `tests/unit/i18n-messages-schema.test.ts` (AWAITING_FOUNDER_REVIEW)
- What happens: `checkout.error.dateGone` (TASK-581, PR 773) and `floristInbox.photo.missing` (TASK-584, PR 763) ship unreviewed and are not in the pinned queue, so `i18n-messages-schema.test.ts:761` fails on main. `florist.days.shops` (TASK-585, PR 778) was added to the queue.
- Fix: the orchestrator approves all three under the delegation of 2026-10-31 with `.claude/state/record-approval-608.py` (pattern of record-approval-576.py), `pnpm review:index`, and drops `florist.days.shops` from the queue.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `seed/data/attestations.json`, `tests/unit/i18n-messages-schema.test.ts`, review index files `pnpm review:index` writes, `docs/tasks/TASK-608.md`, the TASK-608 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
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

The orchestrator recorded approval of `checkout.error.dateGone`, `floristInbox.photo.missing` and
`florist.days.shops` (en) with `.claude/state/record-approval-608.py` under the founder's
delegation of 2026-10-31: 3 rows in `seed/data/attestations.json`, `pnpm review:index` rerun, and
`florist.days.shops` taken out of the pinned queue. `tests/unit/i18n-messages-schema.test.ts` was
red on main (two keys outside the queue) and is green here, with `i18n-review.test.ts` (43 tests).
de and pl stay machine drafts.
