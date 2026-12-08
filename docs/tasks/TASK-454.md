# TASK-454 — Spec 046 parity check: migration `NNNN_merchant_feed_check` + down, the daily `merchant.feed.verify` job (price, canonical, JSON-LD, availability, image against the live pages), its retention row and Sentry alerts

Row: `TASKS.md` → TASK-454. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-454`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 046 approved by the founder 2026-10-24 ("specs ok", every open-question default: destination-country targeting only, native-currency locales only, real photographs only, default size only, public feed URL).
- **Owns** AC-21, AC-24.
- **Migration** `NNNN_merchant_feed_check` + `.down.sql` as §5.1 (no audit trigger, RLS admin read, job writes through `withSystemContext('merchant.feed.verify')`), retention row deleting rows older than 90 days through `retention.sweep`.
- **Job** `merchant.feed.verify` daily at 04:00 Europe/Amsterdam for each flagged feed with at least one item: up to 50 items (rotating deterministic sample beyond), GET `link` and `image_link` through the edge, compare HTTP 200, canonical, JSON-LD price, currency and availability, and the visible default price against `formatMoney` in the feed's locale; one row per run, idempotent by feed key and local date; Sentry on `failed` or `error`; a warning after two consecutive zero-item runs of a flagged feed. Rows and events hold public values only, no query string.
- **Checks: self-review only (founder 2026-10-22 and 2026-11-02).** No reviewer, breaker or advisor agent runs and no mutation proof is asked for. The PR description carries `## Self-review`: every owned AC id with the file:line and the test that covers it, and the pasted `pnpm gates:cheap` block. Anything left unfixed goes under Carry-forwards here.
- **House rules.** Migrations are named `NNNN_...` here and numbered after the last merged one when the task starts, each with its `.down.sql`; database work only on a throwaway local Postgres 16. Money is integer minor units beside an ISO currency. New message keys `reviewed: false`, no em dash anywhere. Countries are data; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). No PII in logs, URLs or analytics.

## Read

- `specs/046-google-merchant-feed.md`: `## 0. Index` first, then §2, §5, §5.1, §5.2 (jobs row), §11
- `src/jobs/`, `src/jobs/retention.ts`
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the finisher (2026-12-01), for TASK-455:** `docs/runbooks/google-merchant-center.md` exists with the two alert sections only (`merchant-feed-check-failed`, `merchant-feed-empty`); the account setup, go-live checklist, weekly check and rollback are TASK-455's. `/admin/feeds` reads the last runs from `merchant_feed_check` (admin `SELECT` policy).
- **From the finisher (2026-12-01), T-03 and T-17 (TASK-453's carry-forward):** T-03's database half is in `tests/integration/merchant-feed-check.test.ts` (seeded row reads off; the admin toggle turns PL on and purges exactly `catalog:PL`). The item count after the toggle and T-17's `249.00 PLN` body need a live, indexable product with a real photograph, which no fixture database has; they stay with TASK-455's e2e parity test (T-18), which asserts a non-empty preview against the pages.
- **From the finisher (2026-12-01), main is red elsewhere (not this task):** `tests/unit/ops-registry.test.ts` "finds no raised name outside the registry" fails on main for `src/jobs/basket-reminders.ts`, `occasion-reminders.ts`, `privacy-runtime.ts` and `handlers.ts` calling `captureAlert` directly. This PR added the sweep's missing `business_enquiry` row to `tests/integration/retention-sweep.test.ts`; the barrel list is main's (TASK-522).
- **Idempotency key:** a run is keyed by the Amsterdam date its row *started* on; the tick enqueues per date from 04:00, so a run and its retries fall on that date. A retry after midnight would start a new date's row.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-11-28 19:35: started; first commit fixes main's red `tests/unit/catalog-barrel.test.ts` (TASK-384/395 names). Plan: migration 0054 (table, RLS, retention row, flag seed), Drizzle mirror, `seo/merchant/verify.ts` (pure page facts and comparison), `src/jobs/merchant-feed-verify.ts`, tick enqueue at 04:00 Europe/Amsterdam, two alert registry rows.

- 2026-12-01 04:40: finisher: merged origin/main, renumbered to `0055` (main ends at `0054`), committed the staged migration work; added `seo/merchant/verify.ts`, `src/jobs/merchant-feed-verify.ts`, `src/config/merchant-feed.ts`, the tick enqueue, two alert registry rows and keys, the runbook's alert sections; unit and PG16 integration tests green; clean-env build passed in the slot. Merged main again (TASK-522) and regenerated `scripts/db-check.snapshot.json` from a database migrated to `0055` (only the 14 `merchant_feed_check` lines added); live `db:check` passes.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #570 (https://github.com/itsahmeds/flowers-overseas/pull/570). Migration `0055_merchant_feed_check` + `.down.sql`: the table as §5.1, RLS system write and admin read, the 90-day `retention_policy` row (handler in `src/jobs/retention.ts`), and the `merchant.google_feed` flag row seeded off (TASK-453's carry-forward). `merchant.feed.verify {date}`: enqueued by the minute tick once per Europe/Amsterdam date from 04:00; for each eligible feed whose flag is on it builds the served feed, checks up to 50 items (rotating sample by date), GETs `link` and `image_link` (no redirect followed, 10 s), compares HTTP 200, canonical, JSON-LD price, currency and availability and the buy section's `data-fo-price-total` against `formatMoney` of the feed price; one row per feed and date (`running` then `passed`/`failed`/`error`), URLs cut at their query string. Alerts through the registry (`raiseAlert`, which captures to Sentry): `merchant.feed_check_failed` (P2) on `failed`/`error`, `merchant.feed_empty` (P3) after two consecutive zero-item runs in the indexing environment. Log line `merchant.feed.verified`. Tests: unit 18 in `tests/unit/merchant-feed-verify.test.tsx`, tick schedule case in `tests/unit/jobs-internal.test.ts`, integration 10 in `tests/integration/merchant-feed-check.test.ts` (T-25, T-21, idempotency, crash takeover, flag off, empty warning, T-03 database half), updated job, RLS, retention-sweep and barrel lists. Clean-env `pnpm build` passed in the build slot.
