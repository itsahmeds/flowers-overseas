# TASK-527 — Capacity alerts through `raiseAlert`: register the 80 % and 100 % capacity alerts in the ops alert registry with `peak-day.md` as runbook and send TASK-499's alerts through `raiseAlert`, so they show in `/admin/alerts`

Row: `TASKS.md` → TASK-527. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-527`; keep it current by editing this file, not the row.

## Binding

- Spec 024 AC-25 (T-25): held first reaching 80 % and 100 % of a date's effective capacity sends one ops alert and one Sentry event per (country, date, threshold), even when `capacity.watch` runs twice; content is country, date, held, effective and the admin link, no personal data. AC-26 (T-26): the `peak.readiness` digest, unchanged in behaviour.
- Spec 025 §5 (L123, L129+): `raiseAlert(name, input)` is the one entry point; every alert name lives in the registry (`src/modules/ops/registry.ts`, `ALERT_REGISTRY`) with severity, scope, resolve rule and runbook; `AlertContextSchema` is `.strict()` over a closed key set, so the capacity keys (country, date, threshold, held, effective) must be admitted there and nothing personal.
- Gap in merged work: TASK-499 (PR 591) sends the capacity alerts by ops email and Sentry only, because TASK-490 (PR 589) had not registered capacity names. Owed: register the names with runbook `docs/runbooks/peak-day.md`, route TASK-499's sends through `raiseAlert`, keep the once-per-key rule (one per country, date, threshold), no PII in payloads.
- Gates: T-25 and the ops registry tests green; `/admin/alerts` lists a capacity alert.

## Read

- `specs/024-peak-capacity-surcharges.md` `## 0. Index`, then §5 L148, L154, §9 AC-25/AC-26 (L249-L250)
- `specs/025-alerts-runbooks.md` §5 L114-L135 (the registry table)
- `docs/codebase-map.md`; `src/modules/ops/registry.ts`, `src/modules/geo/delivery/watch.ts`, `src/jobs/capacity.ts`, `src/modules/notifications/emails/capacity.ts`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From self-review (2026-12-02):** red on main and not in this task's scope: `tests/unit/ops-registry.test.ts` "finds no raised name outside the registry and no captureAlert call outside src/modules/ops" lists 27 unregistered names or stray `captureAlert` calls (`risk.*`, `payments.balance_*`, `payment.unmatched_plan`, `subscription.*`, `partners.contract_*`, `reminders.daily_failed`, `basket_reminders.send_failed`, `auth.buyer.provider_errors`). Each needs the same treatment as this task (registry entry, runbook, `raiseAlert`); a new row.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-02: names registered (P3, peak-day anchors), `capacityAlerter` raises after each A2 sent; unit and T-25 integration green on scratch PG16; PR 608.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#608](https://github.com/itsahmeds/flowers-overseas/pull/608). `capacity.threshold_80` and `capacity.threshold_100` (P3, `site`, manual, `docs/runbooks/peak-day.md#capacity-threshold-80`/`-100`) are in `ALERT_REGISTRY`; `src/jobs/capacity.ts` `capacityAlerter` sends A2 once per key and only then calls `raiseAlert` (sub-key `{iso2}:{date}`, context counts only), replacing the bare Sentry warning. P3 because A2 is the one ops email AC-25 allows. Unit: `capacity-alert-sentry` 6. Integration: `capacity-jobs` T-25 asserts one `ops_alert` row per threshold with `occurrences: 1` and the Sentry names; T-33 scans the Sentry calls too. No build (no client change).
