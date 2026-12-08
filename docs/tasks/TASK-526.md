# TASK-526 — Sign-in tables unclassified: `auth_pending_link` and `buyer_email_claim` (migration `0059_buyer_providers`) are missing from `db/rls.ts`, so `tests/unit/rls-policies.test.ts` is red on main; classify both as system-only, the class their single `<table>_system` policy and spec 018 S.7 already define

Row: `TASKS.md` → TASK-526. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-526`; keep it current by editing this file, not the row.

## Binding

- Spec 018 §14 S.7: "RLS on both: `app.role = 'system'` only" (`auth_pending_link`, `buyer_email_claim`). AC-71 (TASK-413's table AC); spec 002 AC-17 and `db/rls.ts`'s rule that every table is in exactly one class.
- `tests/integration/buyer-providers-migration.test.ts:120` asserts `customer`, `public` and `admin` read nothing from either table. So the class is `SYSTEM_ONLY_TABLES` (single `<table>_system` policy, no staff policy), the narrowest class in `db/rls.ts`, which `0059` already matches. No new migration: a `<table>_staff` policy would widen access against the spec and turn that test red.
- Gate: `tests/unit/rls-policies.test.ts` green (red on main: "gives every table its staff policy", "classifies every table in db/rls.ts").

## Read

- `specs/018-tracking-account.md` §14 S.7 (L847–L851), AC-71
- `db/rls.ts` (`SYSTEM_ONLY_TABLES`), `db/migrations/0059_buyer_providers.sql` L59–L66
- `tests/unit/rls-policies.test.ts` L223–L270

## Carry-forwards

One dated bullet per `/review`, newest last.

_None._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-02, edit guard (to the orchestrator):** the guard reads the main checkout's `TASKS.md`, which has no TASK-526 row, so `db/rls.ts` cannot be edited in the worktree. Ask: land the TASK-526 row on main (merge this PR's row, or add it on main) and pull the main checkout, then re-dispatch. The fix is ready below. Answered: the orchestrator merged PR 602 (the row) and pulled the main checkout; the work restarted on `task/TASK-526-system-only`.
- **2026-12-02, work order vs spec:** the work order asked for a migration adding a `<table>_staff` policy to each table. Spec 018 S.7 says system only, and `buyer-providers-migration.test.ts:120` asserts admin reads nothing. Resolution: spec wins, so system-only classification and no migration. Decided by the implementer (founder asleep, spec is binding); the orchestrator confirmed.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: row and brief added; red run on the worktree shows the 2 failures (26 passed). The fix is blocked by the edit guard: append `"auth_pending_link", "buyer_email_claim",` (with a spec 018 S.7 / TASK-413 comment) to the end of `SYSTEM_ONLY_TABLES` in `db/rls.ts`. Then run the unit file, plus the integration `rls-policies` and `buyer-providers` files on a scratch PG16.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

`db/rls.ts` puts `auth_pending_link` and `buyer_email_claim` in `SYSTEM_ONLY_TABLES`. No migration, no snapshot change: `0059`'s single `<table>_system` policies already match the class. Tests: `tests/unit/rls-policies.test.ts` went from 2 failed and 26 passed on main to 28 passed. On a scratch PG16 (16.16), `tests/integration/rls-policies.test.ts`, `buyer-providers-migration.test.ts` and `buyer-providers.test.ts` gave 3 files, 39 passed. Cheap gates all exit 0: typecheck, eslint, prettier, `codebase:map --check`, `check:no-db`, `i18n:check`. No build needed.
