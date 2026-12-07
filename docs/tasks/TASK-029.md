# TASK-029 — `neon.usage_probe` (daily): read the Neon API for compute-hours and storage this billing period, write one `db_usage_sample` row, `warn` + Sentry message at 70% and 90% of the free-tier cap, degrade to one `info` line when `NEON_API_KEY` is unset

Row: `TASKS.md` → TASK-029. Brief written by `pnpm tasks:migrate` (spec 001 §14 A15, AC-34);
keep it current by editing this file, not the row.

## Binding

Branch `task/TASK-029-neon-usage-probe`. **Founder prerequisite** (from TASK-013 item 4): `NEON_API_KEY` + `NEON_PROJECT_ID`; the job must degrade cleanly without them, so the task is not blocked. ADR-0015 makes the compute cap a monitored guardrail rather than a note, and §11 makes this the first alert with a business consequence: at 90% the founder chooses between throttling previews, an earlier Hetzner move, or paying. Idempotent per day. Tests: T-24.

## Read

- `specs/002-*.md` — read `## 0. Index` first, then only the sections the ACs below name
- `docs/codebase-map.md` — where everything lives

## Carry-forwards

- **From the TASK-019…023 feature PR (PR 210).** `db_usage_sample` stores `compute_seconds_used` and `compute_seconds_cap` as `bigint`, not spec 002 §5.1's `compute_hours_* numeric`. Every migration is held to "no numeric column", and seconds are Neon's own unit. Convert to hours for the 70 % and 90 % thresholds. `db_usage_sample_day_idx` makes a second row on the same UTC day a unique violation, so the probe upserts on it.

- **Founder:** `NEON_API_KEY` and `NEON_PROJECT_ID` on Railway (staging and production, `worker`); until then the probe logs one `info` line a day.
- **Confirm the unit after the first live sample:** the cap assumes the API's `compute_time_seconds` counts CU-seconds against the Free plan's 100 CU-hours (`NEON_FREE_PLAN`).

## Escalations

_None recorded._

## Progress

- 03:32 `src/jobs/neon-usage-probe.ts`, handler, daily tick enqueue, unit + integration tests.

## Result

PR #629. AC-24: `src/jobs/neon-usage-probe.ts` (`runNeonUsageProbe`, `writeUsageSample` upsert on `db_usage_sample_day_idx`), handler in `src/jobs/handlers.ts`, once-a-UTC-day enqueue in `src/app/api/internal/jobs/tick/route.ts`. No migration: `db_usage_sample` exists since `0009`. Tests: `tests/unit/neon-usage-probe.test.ts` (11: 50/70/90 %, storage, no key, API error, bad body), `tests/integration/neon-usage-probe.test.ts` (3, CI only), `jobs-internal`/`jobs-runtime` lists updated.
