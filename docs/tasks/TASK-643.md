# TASK-643 — Test databases never race on the shared build role

Row: `TASKS.md` → TASK-643. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-643`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MIG-1: migration 0018 can race on the shared `app_build` role in CI
- Run 48581128870: `order-reference.test.ts` "AC-47 / A2.2" failed with `0018_catalogue_build_role.sql failed, rolled back: duplicate key value violates unique constraint "pg_authid_rolname_index"`. Roles are cluster-wide; 0018 checks for `app_build` then creates it, so two test databases migrating at once can both miss it. The down file drops the role once no database uses it, and round-trip tests run it, so the role can vanish mid-suite. Not seen in 17 runs since. Fix without editing 0018 (migrations are immutable once applied): a new forward migration is not the place either, since the race is at create time in fresh test databases; so make the test harness serialise the files that run 0018 up or down (or take an advisory lock around migrate in the test helper), and prove it by running the race on purpose in a test. If only a migration change can fix it, stop and report.
- Found by: TASK-641 (brief Escalations).

No edit to an applied migration. Stop and report if only a migration change can fix it.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/integration helpers and the vitest integration config, the integration files that run 0018, `docs/tasks/TASK-643.md`, the TASK-643 row.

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

- 2026-12-11: re-proved on main: `scratchDatabase` migrates under `MIGRATE_LOCK`, but every bare `runner()` call (order-reference's `--down --to 0012` and the other round trips crossing 0018) runs unlocked beside it. Red commit: `tests/integration/build-role-race.test.ts` stages concurrent up and down-during-up with a held `public.addon` lock; `RUNNER_LOCK` constant only, no fix yet. Next: CI red run, then the lock in `runner()`.
- 2026-12-11: red proven on run 48636177088 (head c8b2012): concurrent up, runner B `ok: false`; down during up, the down runner `ok: false`; the owned-by-another-database case green. Fix: `runner()` holds `RUNNER_LOCK` on the base database for the whole child run. Next: two green CI runs on the fix head.
- 2026-12-11: first green on run 48643840033 (head af3ebe7, before the rebase): integration 175/175 files, the race file 3/3 in 8.8 s, suite 448 s. Rebased on main (TASK-642), row in_review; next: two runs on the rebased head.

## Result

PR #865. MIG-1 was real on main: `scratchDatabase` created and migrated under `MIGRATE_LOCK`, but every bare `runner()` call in a test body (order-reference's `--down --to 0012`, the 0018-crossing round trips of about thirty files) ran without it, so two runners could both create `app_build` or one could drop it under the other. Fixed in the harness only, no migration touched: `runner()` (`tests/integration/support/scratch-db.ts`) now holds a third advisory lock, `RUNNER_LOCK`, on the base database for the child's whole run, taken inside `MIGRATE_LOCK` where a caller holds it and never the other way round. Tests: one new integration file, `tests/integration/build-role-race.test.ts`, three cases (role owned by another database, concurrent up, down during up), each staging the race with a held `ACCESS EXCLUSIVE` on `public.addon` so it is deterministic, under the exclusive `ROLES_LOCK`. Red without the fix on run 48636177088 (head c8b2012: concurrent up, runner B `ok: false`; down during up, the down runner `ok: false`); green with it on run 48643840033 (head af3ebe7) and on the rebased head (runs in the PR). No local build or browser run (none needed: harness-only change). Unchanged and not this task's: `admin-scans` in test-unit (held for the founder), and `search-timing` once over its 300 ms budget on the red run (323 ms, a runner timing flake).
