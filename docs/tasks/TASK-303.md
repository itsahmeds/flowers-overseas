# TASK-303 — Spec 012b slice B translations queue

Row: `TASKS.md` → TASK-303. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 012b §12 slice B task 11. Founder approval 2026-10-20, "all defaults, keep going" (every §13 default; Q16: C2 yes, C1 in part, C3 no).
- **ACs owned:** AC-33; test T-33.
- **Slice B: not dispatchable before the first real order** (spec 012b §13 Q15, founder default). Listed so every AC of spec 012b has an owner; the orchestrator re-reads the spec and refreshes this brief before dispatch.
- **Review class: keeps the breaker** (CLAUDE.md DoD 4): review authority, indexability, dates or VAT.
- New admin strings go in `messages/admin/en.json` only (the `admin` surface does not count toward spec 003 A17's share) and ship `reviewed: false`; the 012b artboards' `[slot]`s are proposed wording the founder approves as one batch. No public catalogue or meta file changes (AC-27).
- Migrations are numbered at implementation after the last one merged, each with a `.down.sql` the round-trip test runs (§12). Integration tests run on a throwaway local Postgres 16 only, never `.env.local`'s `DATABASE_URL` (Neon production).

## Read

- `specs/012b-cms.md`: `## 0. Index`, then §2, §5 and §9/§10 for the ACs below, and §14
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-01 (implementer of PR #580): not built; the session's budget went to TASK-302's cutover.
  Start from TASK-302's brief: the ledger already holds `message`, `corridor_file` and
  `info_page_file` subjects, `getFileReviewIndex().state()` gives reviewed, stale, edited and
  imported-not-re-read per subject, and `attest()` needs a file-subject path that takes the hash the
  deployment serves (the database cannot hash repository text).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: started on branch `task/TASK-302-cms-slice-b` (one feature PR for TASK-302 and TASK-303); TASK-302 first.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
