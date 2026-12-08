# TASK-548 — Copy batch 8 and the referral text check: record the two en values PR 665 changed (`home.trending.heading`, `destinationsHub.intro`) as delegated approvals with `record-approval-548.py`; make `referral-surfaces` accept delegated approvals through the shared `unreviewedOrDelegated` helper, re-recording TASK-538's two referral keys in the helper's form

Row: `TASKS.md` → TASK-548. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-548`; keep it current by editing this file, not the row.

## Binding

Two parts. (1) Copy batch 8: the orchestrator approved under the founder's 2026-10-31 delegation the en values of `home.trending.heading` and `destinationsHub.intro` exactly as PR 665 shipped them (`.claude/state/orch-state.md`, 12-08 'Copy batch 8'). Record them as TASK-538 did (`import` rows in `seed/data/attestations.json` with the exact text's `fileTextHash`, then `pnpm review:index`), through a `record-approval-548.py` script whose `reviewedBy` matches `tests/unit/support/approval.ts`'s pattern; regenerate whatever fixtures the noindex set feeds (sitemaps), as PR 645 did. (2) `referral-surfaces` is red on main: spec 050 AC-41 ships new keys `reviewed: false`, and TASK-538 later approved `checkout.referral.firstOrderOnly` and `checkout.referral.oneOffer` under delegation in a wording the helper does not accept. Move the test to `unreviewedOrDelegated` like its siblings and add a superseding approval record for those two keys in the helper's form (ledger rows are append-only; never edit an old row). de/pl drafts stay unreviewed. Work order `.claude/state/wo-1208.md`.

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
