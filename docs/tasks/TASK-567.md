# TASK-567 — Spec 011 open ends from TASK-216: (1) the `demo_order` retention row: after 30 days, in non-production databases only, delete the photos and other assets of demo and test orders (storage objects and asset rows) while the orders and their append-only events stay; (2) `R2_PRIVATE_BUCKET` becomes required at boot wherever the florist inbox is switched on, optional elsewhere

Row: `TASKS.md` → TASK-567. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-567`; keep it current by editing this file, not the row.

## Binding

Rulings (orchestrator, delegated, 2026-12-09): (1) TASK-211's `demo_order` row is met by deleting the assets, not the orders: a sweep handler, in non-production databases only, deletes the stored photos and asset rows of orders with `mode IN ('demo','test')` older than 30 days; the orders and `order_event` rows stay (the event log refuses DELETE and that guard is never disabled). Test it on a scratch Postgres 16 and prove it refuses to run against production. (2) `R2_PRIVATE_BUCKET` is required by the env contract wherever the florist inbox flag is on and optional elsewhere; update `lib/env.ts`, `src/lib/railway.ts` and `.env.example` and test both cases. Update the RoPA row and the florists runbook (TASK-216 told florists not to rely on the 30-day deletion; it now holds). Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **2026-12-09, from the implementer:** (a) "the florist inbox flag" is not a flag in code: spec
  026a made the florist surface answer in every environment. The rule reads it as the
  environments where florists actually store photos, `staging` and `production`
  (`FLORIST_INBOX_ENVIRONMENTS`, `src/lib/env.private-bucket.ts`); development, test and PR
  previews keep the key optional (a preview may now carry it without `railway:check` calling it
  unexpected). A real switch, if one is ever wanted, replaces that list. (b) **Release
  precondition:** production must carry `R2_PRIVATE_BUCKET` before this reaches `release`, or its
  health check fails and the deploy never takes traffic (founder-requests 10-24 says staging has it
  and production was to get it with the next release). (c) The environment guard is the sweep's
  `APP_ENV` (`appEnvironment()`); the database has no marker of its own environment, so a
  non-production process pointed at the production database would run the rule there. (d)
  Invoice PDFs of demo orders are not "assets" here (they live on `invoice`, an accounting record),
  and are untouched.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: migration `0070_demo_order_assets` (+ down) and the `demo_order` handler in
  `src/jobs/retention.ts`, wired with `appEnvironment()` in `src/jobs/handlers.ts`; integration
  suite `tests/integration/demo-order-assets.test.ts` green on a scratch PG16.
- 2026-12-09: `R2_PRIVATE_BUCKET` required at boot and in `railway:check` on staging and
  production; RoPA rows 10 and 60, `docs/runbooks/florists.md`, `.env.example` updated.

## Result

PR 730. (1) Migration `0070_demo_order_assets` adds the `demo_order` retention row (30 days,
`delete`, entity `media_asset`); `retention.sweep`'s new handler deletes, for demo and test orders
placed at or before the cut-off, every variant object and the original through the private
store's storage seam, then the `delivery_proof` row, the substitution note's photo reference and
the `media_asset` row. Orders, lines and `order_event` rows stay; the append-only trigger is
untouched. It returns `environment_refused` (reads nothing) in `production` or with no
environment, and `storage_unavailable` with no private store. (2) `R2_PRIVATE_BUCKET` is required
where the florist inbox is on (`staging`, `production`): `validateRuntimeEnv()` refuses to start
without it, and `compareVariableKeys()` reports it missing (`REQUIRED_SWITCH_KEYS`); it is optional
in development, test and PR environments. Tests: integration `demo-order-assets.test.ts` (9: the
row, staging applied with the exact cut-off boundary, development/test/preview, production refused,
no environment refused, dry run and no store, idempotence plus the event log's guard still
refusing DELETE), `retention-sweep.test.ts` (+1 row in the policy list); unit
`env-private-bucket.test.ts` (9), `retention-handler.test.ts` (+2: production reads no asset,
staging selects them); fixtures updated in `env.test.ts`, `payments-env.test.ts`,
`container.test.ts`, `catalogue-cms-records.test.tsx`, `admin-records.test.ts`,
`florists-records.test.ts`, contract `railway-check.test.ts` and its staging fixture. No local
build: the change touches no page, and CI's build is the gate.
