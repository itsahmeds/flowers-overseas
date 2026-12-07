# TASK-028 — Nightly backups to R2: `.github/workflows/db-backup.yml` (`pg_dump -Fc` over the direct URL → `backups/YYYY/MM/DD/`), 30-day lifecycle, `db.backup_verify` restoring the newest dump into a scratch database and asserting row counts on five tables

Row: `TASKS.md` → TASK-028. Brief written by `pnpm tasks:migrate` (spec 001 §14 A15, AC-34);
keep it current by editing this file, not the row.

## Binding

Branch `task/TASK-028-nightly-backups-r2`. **Founder prerequisite** (from TASK-013): the private backups bucket, its scoped API token as a GitHub secret, and the 30-day lifecycle rule; the workflow and the verify job can be written and dry-run before that, but AC-25 cannot be signed off until the bucket exists. ADR-0015 guardrail: automated backups to R2 from the first migration. §8: the bucket must be non-public and the restore drill must use a scratch database, because the dump carries personal data once real orders exist; a `db.backup_verify` failure is `warn` + Sentry, since a silent unrestorable backup is the failure mode that matters. Tests: T-25.

## Read

- `specs/002-*.md` — read `## 0. Index` first, then only the sections the ACs below name
- `docs/codebase-map.md` — where everything lives

## Carry-forwards

- **AC-25 sign-off waits on the founder:** private EU backups bucket, 30-day lifecycle rule, a token scoped to it, and the repository secrets `DATABASE_URL_UNPOOLED`, `R2_BACKUPS_BUCKET`, `R2_S3_ENDPOINT`, `R2_BACKUPS_ACCESS_KEY_ID`, `R2_BACKUPS_SECRET_ACCESS_KEY` (+ optional `SENTRY_DSN`); then one manual run with `dry_run` off. The workflow has never run: it runs only from `main`.
- **The ops monitor's backup check** (`src/modules/ops/monitor.ts`, spec 025) still reports `source_missing`; it should read the newest `db.backup_verified` row and raise `db.backup_failed` after 36 hours.
- **Pre-existing on `main`, not this PR's:** `tests/unit/docs.test.ts` fails on `pnpm media:lqip` (no README row, TASK-310) and on `business-enquiries` (not in the runbook index); `tests/unit/catalogue-cms-records.test.tsx` counts 12 admin pages carrying the backup warning against 9. Each wants its own row.

## Escalations

_None recorded._

## Progress

- 03:30 worktree, rows in progress, draft PR 629.
- 03:37 `src/jobs/backup-verify.ts`, `scripts/db-backup.ts`, `.github/workflows/db-backup.yml`, unit tests; admin's `lastBackupVerifiedAt()` reads the record.

## Result

PR #629 (feature PR for TASK-028 to TASK-031).

- AC-25: workflow `.github/workflows/db-backup.yml` (nightly 02:30 UTC + manual `dry_run`): manifest counts, `pg_dump -Fc` over `DATABASE_URL_UNPOOLED`, upload to `backups/YYYY/MM/DD/`, 30-day lifecycle and unsigned-read assertions, newest dump restored into the job's `postgres:16`, `db:backup verify` on the five tables, pass recorded as `audit_log` `db.backup_verified`, failure = red run + `::warning::` + Sentry via `SENTRY_DSN`. Logic in `src/jobs/backup-verify.ts`, CLI `scripts/db-backup.ts`.
- Tests: `tests/unit/backup-verify.test.ts` (22), `tests/unit/db-backup-workflow.test.ts` (7), `tests/integration/backup-restore.test.ts` (4, CI only: no Postgres on this Mac).
- Outside the fence, on purpose: `src/modules/admin/backup.ts` (its own comment handed the read to TASK-028), `eslint/sdk-adapters.js` + `tests/unit/lint-coverage.test.ts` (driver allowlist gains `scripts/db-backup.ts`), `package.json` (`db:backup`).
