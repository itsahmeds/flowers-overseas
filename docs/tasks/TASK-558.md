# TASK-558 — Migration 0069 leaves the session as `app_owner`: `db/migrations/0069_account_link_switch.sql` (TASK-555) has `SET LOCAL ROLE app_owner` and no closing `RESET ROLE`, so every fresh `db:migrate` fails with "permission denied for table schema_migrations" and every integration suite fails at setup on main

Row: `TASKS.md` → TASK-558. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-558`; keep it current by editing this file, not the row.

## Binding

Add the closing `RESET ROLE;` that `db/migrations/0069_account_link_switch.sql` lacks (compare 0068), so a fresh `db:migrate` runs every migration. Before editing an applied migration, read the repo's migration checksum rule (`db:check`); if editing 0069 is not allowed, add 0070 instead and say so. Add or extend a test that migrates a fresh scratch Postgres end to end and is red with the line removed. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-09: reproduced on a scratch PG16 (round trip red at `0069 ... permission denied for table schema_migrations`); `RESET ROLE;` added to 0069 and its down file; round trip extended; green.

## Result

Edited 0069 in place rather than adding 0070: the repo has no checksum or immutability rule for
applied migrations (`scripts/db-migrate.ts` records a version only; `pnpm db:check` checks names,
pairing, the opening preamble and drift, not content hashes), and a database already at 0069 never
re-runs it, so the edit changes nothing there. Both `0069_account_link_switch.sql` and its
`.down.sql` lacked the closing `RESET ROLE;` (the down file failed the same way on rollback);
both now end with it, as 0068 does. Integration: `tests/integration/migrations-round-trip.test.ts`
now also asserts `schema_migrations` lists every committed version after the final forward run.
Proof on a scratch PG16: unchanged main red; fixed green; `RESET ROLE` removed from the forward
file red (`0069_account_link_switch.sql failed ... permission denied`), removed from the down
file red (`0069_account_link_switch.down.sql failed ...`). `tests/integration/flags.test.ts`
(reads 0069's row) green on a fresh database. Carry-forward, not built: an offline `db:check`
rule (a file that sets `app_owner` must reset it) would catch this without a database; it would
change many `db-check.test.ts` fixtures, so it is left for a task of its own.
