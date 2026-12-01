# TASK-490 — Alert admin, go-live gate and runbooks: `/admin/alerts` and `/admin/alerts/[id]` (filters, acknowledge, resolve, settings, "Send test alert"), the `payments.stripe` go-live precondition, the ten runbooks, `alerts.md`, `alerts-setup.md`, `contacts.md` and their docs test

Row: `TASKS.md` → TASK-490. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-490`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 025 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-29, AC-30, AC-31, AC-32, AC-33, AC-34, AC-37.
- **Boards.** `wireframes/admin-alerts-{desktop,mobile}.dc.html` and `admin-alert-detail-{desktop,mobile}.dc.html` (PR 587). Designer decisions followed: resolved hidden by default, Acknowledge and Resolve on the detail page only, no `condition_cleared` in the Resolve select, "Send test alert" in the admin-only settings card.
- **Admin:** server-rendered, `no-store`, `noindex`; open first then `last_seen_at`; filters by status, severity, name; permissions `alerts.view` (admin, ops), `alerts.act`, `alerts.settings` (admin), each action `requirePermission` first and one `audit_log` row; severity as text in each row's accessible name.
- **Go-live gate (§13 Q8):** in production `payments.stripe` cannot turn on unless the Pushover keys, `OPS_ALERT_EMAIL` and `ALERT_HEARTBEAT_URL` are set and an `alerts.test` was acknowledged in the last 7 days.
- **Runbooks:** the ten of §5.7 (Symptom, Check, Fix, Contact, After), `alerts.md` with one row per registry name plus heartbeat and Sentry, `alerts-setup.md` (founder steps, §12 step 8), `contacts.md`, listed in `docs/runbooks/README.md`, with the docs test; no secret, phone or email in any runbook.

## Read

- `specs/025-alerts-runbooks.md`: `## 0. Index` first, then §5.3, §5.7; §9 AC-29 to AC-34, AC-37; §12
- `docs/codebase-map.md`: where everything lives
- `src/app/admin/` (shell, permissions, audit), `src/config/feature-flags.ts`
- `docs/runbooks/README.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer (2026-12-01), for the orchestrator:** the migration is `0060_ops_alert_audit`, not the 0061 the work order named. After rebasing on `main` (0059 = TASK-413), TASK-303's brief says it shipped with no migration and left 0060 unused, and `db:check` refuses a gap, so 0061 would have failed the integration suite and the deploy's migrate step. If 0060 was handed to someone else meanwhile, renumber at merge (two files and their header comment).
- **Monitor last run and heartbeat time not shown (AC-29 "states of §5.3", design tiles).** `app_web` has no grant on `pgboss.job` (0012, AC-18) and no heartbeat time is stored, so the tiles show "Heartbeat: configured" or the missing variable by name, and the empty state omits "Monitor last ran". Needs a small stored timestamp (for example `ops_alert_setting.monitor_ran_at` written by `alerts.monitor`) in a later task.
- **AC-37 axe run not done.** No admin page has a Playwright admin-session harness (`tests/a11y`, `tests/e2e` hold no `/admin` page), so the axe half of AC-37 and the e2e halves of T-29 to T-31 wait for that harness. The accessible-name half is unit-tested.
- **Query keys.** The list's name filter is `?alert=` (not `?name=`: `isRedactedKey("name")` is true, so url-pii would refuse it). `tests/unit/url-pii.test.ts` is red on `main` for many files (TASK-434); `alerts/actions.ts#result,settings,test` and `alerts/page.tsx#status,severity,alert` join its `EXTERNAL_QUERY_KEYS` when that test is repaired.
- **Two existing runbooks edited for AC-34:** `dsar.md` (an example address and phone in prose) and `basket-reminders.md` (the sender example) no longer hold a literal email or phone.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: admin module `alerts.ts` (list, detail, facts, acknowledge, resolve, settings, test alert), permissions, nav count, home counter, both pages, actions, the `payments.stripe` gate (`ops/go-live.ts`, flags readiness and refusal), migration 0060 (audit triggers; work order said 0061, see carry-forwards). Unit, binding and integration tests green.
- 2026-12-01: ten runbooks, `alerts.md` index, `alerts-setup.md`, `contacts.md`, `payouts.md`, invoice anchors, README rows, docs test. Cheap gates green; clean-env build in the slot.

## Result

PR 589. `/admin/alerts` (tiles, filters status/severity/alert, open first then newest, empty and filtered-empty states, quiet-hours form, "Send test alert", 30 s refresh paused when hidden or idle) and `/admin/alerts/[id]` (summary, context, notification timeline, runbook and order links, Acknowledge, Resolve with three resolutions, stale outcome), `alerts.view` / `alerts.act` (admin, ops) and `alerts.settings` (admin), each action `requirePermission` first and one `audit_log` row through migration `0060_ops_alert_audit`'s triggers; the Alerts nav entry with the open P1 and P2 count and the home counter; the production `payments.stripe` gate naming each missing item on `/admin/flags`. A new press of "Send test alert" first closes an acknowledged test (system context, resolved as of its acknowledgement) so it pages again. Tests: unit `admin-alerts.test.ts` (16), `admin-permission-binding.test.ts` (+3 alert cases), `admin-permissions.test.ts` (+3 rows), `runbooks-alerts.test.ts` (67); integration `alerts-admin.test.ts` (7, local PG16). The clean-env build ran in the slot. Carry-forwards above: migration number (0060), monitor-run time, admin axe harness, url-pii entries.
