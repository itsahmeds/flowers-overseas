# TASK-550 — Three tests that disagree with their specs: `catalog-cms` T-19 follows spec 003 A-orchestrator-2026-12-08a's en money format; `seed-copy` follows spec 003 A-founder-2026-10-31a clause 2's delegated wording; `admin-scans` AC-7 accepts delegated approvals through the shared helper

Row: `TASKS.md` → TASK-550. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-550`; keep it current by editing this file, not the row.

## Binding

TASK-549 stopped four checks as wrong against their specs (`docs/tasks/TASK-549.md` Escalations). Orchestrator ruling under the founder's 2026-10-31 delegation for three of them: the spec wins, so change the test, never the code. (1) `catalog-cms` T-19 asserts the en money text spec 003 A-orchestrator-2026-12-08a sets (currency code or sign first, as `formatMoney` renders it). (2) `seed-copy` asserts the delegated approval wording spec 003 A-founder-2026-10-31a clause 2 sets. (3) `admin-scans` AC-7 accepts delegated approvals through `unreviewedOrDelegated` in `tests/unit/support/approval.ts`, as its sibling tests do. Each changed assertion still checks one exact value, and fails with its subject removed. Out of scope: `admin-scans` AC-6 (whether staff cookies appear on the public cookie page; founder and lawyer). Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, TASK-538's records do not match clause 2 (to the orchestrator): open.** With the
  tests following the spec, `seed-copy` and `admin-scans` AC-7 stay red for one reason: TASK-538's
  records (7 seed copy rows: categories romance, roses, lilies, sunflowers, gerberas, mixed, and
  occasion romance; 65 admin keys in `seed/data/attestations.json`) read "recorded by the
  orchestrator under the founder's blanket approval ..." without "with record-approval-<task>.py",
  which spec 003 A-founder-2026-10-31a clause 2 requires and `unreviewedOrDelegated` checks. A
  probe that made the script name optional in both regexes turned both tests green, so nothing
  else is wrong. The fix is a superseding re-record by the orchestrator, as TASK-548 did for two
  referral keys (`record-approval-548.py`). **Answer (orchestrator, 2026-12-08):** re-record them
  in this PR with `.claude/state/record-approval-550.py`, the same approvals in clause 2's form.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: three assertions changed to follow their specs (commit 393402b6c); PR #680 opened;
  catalog-cms green on scratch PG16; seed-copy and admin-scans AC-7 wait on the re-record above.
- 2026-12-08: re-record run (65 ledger rows appended, 7 copy `reviewedBy` rewritten); both green.

## Result

PR [#680](https://github.com/itsahmeds/flowers-overseas/pull/680). Integration: `catalog-cms`
T-19 expects `PLN 229.00` (16/16 green on scratch Postgres 16). Unit: `seed-copy` pins TASK-243's
reviewed rows to clause 2 (`DELEGATED_31A`); `admin-scans` AC-7 uses `unreviewedOrDelegated`.
Each assertion was run red with its subject removed. The orchestrator authorized the re-record on
2026-12-08: `.claude/state/record-approval-550.py` appended 65 `import` rows to
`seed/data/attestations.json` for the en admin keys TASK-538 recorded (hash of the text on main;
no old row edited) and rewrote `reviewedBy` on the 7 en seed copy rows (categories romance, roses,
lilies, sunflowers, gerberas, mixed; occasion romance) in clause 2's form, `reviewedAt` and
`sourceHash` unchanged. de/pl stay unreviewed. `pnpm review:index` regenerated nothing new;
`--check` 0. `seed-copy` 80/80, `i18n-messages-schema` 27/27, `admin-scans` 57/59 (AC-6 only).
Carry-forward: the `AWAITING_534` branch of `seed-copy` does not check a reviewed row's
`reviewedBy`. `admin-scans` AC-6 is out of scope (founder and lawyer). Gates: typecheck, lint,
format:check, check:no-db and codebase:map --check all exit 0. No build was needed.
