# TASK-525 — Subscription event seq race: concurrent writers on one plan (two `subscription.materialise` runs, a cancel beside a run) compute the same `max(seq) + 1` for `subscription_event`; lock the plan row before allocating the seq so each run waits and takes the next one

Row: `TASKS.md` → TASK-525. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-525`; keep it current by editing this file, not the row.

## Binding

- `specs/049-gift-subscriptions.md` AC-14 (T-14): two concurrent `subscription.materialise` runs create each order once, and neither fails.
- Bug in merged TASK-481 work (founder rule: a bug in merged work gets a new row). `subscription_event.seq` was `max(seq) + 1` with no lock, so two transactions writing an event on one plan (two runs on two due deliveries of one plan, or a run beside a cancel or an admin move) read the same max and the second hit `subscription_event_subscription_id_seq_key`.
- No migration.

## Read

- `specs/049-gift-subscriptions.md` §0 Index, AC-14
- `src/modules/subscriptions/service.ts` (`nextSeq`, `writeEvent`), `src/modules/subscriptions/materialise.ts` (`lockDelivery`), `src/modules/subscriptions/cancel.ts` and `schedule.ts` (plan-first lock order)
- `tests/integration/subscriptions.test.ts`

## Carry-forwards

_None._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-12-01: red test (two writers on one plan, A holds its transaction open until B is waiting on a lock) failed with the duplicate key on unfixed code; fix in `nextSeq` (plan row `FOR UPDATE` before the max read) and plan-first lock order in materialise; file green three times on one server; reverted run red.

## Result

`nextSeq` in `src/modules/subscriptions/service.ts` now locks the plan row (`SELECT 1 FROM subscription WHERE id = $1 FOR UPDATE`) before reading `max(seq) + 1`, as two statements so the read gets a fresh snapshot after the wait. `materialiseOneWith` now locks the plan before the delivery (`lockDelivery`), matching `cancel.ts` and `schedule.ts`, so the new lock cannot deadlock against an admin move or a cancel. Integration: one new AC-14 case in `tests/integration/subscriptions.test.ts` (deterministic: B starts while A's event is uncommitted, A commits once `pg_stat_activity` shows B waiting on a lock; asserts seqs `before + 1`, `before + 2`). The file runs 28/28 green three times in a row against one Postgres 16; with the fix reverted it fails with `duplicate key value violates unique constraint "subscription_event_subscription_id_seq_key"`. The test was not order-dependent: each run uses its own scratch database, so the earlier flake was the race itself (timing), not leftover rows. No migration, no build. PR [#595](https://github.com/itsahmeds/flowers-overseas/pull/595).
