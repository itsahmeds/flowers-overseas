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

- 2026-12-08 (implementer): 4 ledger rows appended with `record-approval-548.py`, review index regenerated, referral-surfaces on the helper, two pins extended to the 548 record; gates green; PR #673 ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#673](https://github.com/itsahmeds/flowers-overseas/pull/673). Four `import` rows appended to `seed/data/attestations.json` by `.claude/state/record-approval-548.py` (`founder (delegated)`, "the founder did not read this text", hash of main's exact text, which matched PR 665's merge): `home.trending.heading` ("Our <em>selection</em>"), `destinationsHub.intro`, and a superseding record of `checkout.referral.firstOrderOnly` and `checkout.referral.oneOffer` in the helper's form (same hashes as TASK-538's rows, which stay untouched). `pnpm review:index` regenerated; the sitemap fixtures did not move (18/18 without regeneration). Tests: `referral-surfaces` reads en through `unreviewedOrDelegated` and keeps de/pl strictly unreviewed (red on main, green here); `i18n-messages-schema` drops the two keys from the pinned queue; `checkout-config` (red on main for the same two referral keys) and `destinations-hub-count` accept the 548 record. No build was run: no fixture needed built output.

Carry-forwards (red on main before this task, outside its scope):
- `admin-scans.test.ts`: `src/config/cookies.ts` names `/admin` and `fo-admin` (2 cases), and `admin.flags.*` are pinned unreviewed though TASK-538 recorded them.
- `seed-copy.test.ts` "records a reviewer and a date on every authored row": TASK-538's category seed flags do not match the test's `record-approval-242` pattern.
