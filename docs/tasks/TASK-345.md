# TASK-345 — Spec 018 privacy requests (task 5, after launch): migration `NNNN_privacy_requests` + down (`privacy_request`, two retention rows), `requestExport` and `requestErasure` (session created under 15 minutes ago), the guest verified-link flow, `privacy.export` / `privacy.erase` / `privacy.resume` / `privacy.sla_check`, T15 and T17, the DSAR runbook rewrite

Row: `TASKS.md` → TASK-345. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-345`; keep it current by editing this file, not the row.

## Binding

Planned 2026-10-22 by `/plan-tasks` (work order `wo-1022-common.md`). Merges after: TASK-344, TASK-337, TASK-352, TASK-353 (amended 2026-10-22 (b): launch slice).
- Spec 018 §12 task 5; §5.1 `privacy_request`; §5.2 privacy. AC-29 to AC-31.
- `due_at = received_at + interval '1 month'`; `email_hash` is HMAC under `SIGNED_LINK_SECRET`; the table holds no address. Erasure keeps `order`, `payment`, `refund`, `invoice`, `consent_log`, `privacy_request` only, and waits on open orders.
- Recent sign-in reads `sessions.created_at` (A8, TASK-337), never the rolling `expires`.
- **ACs owned:** AC-29 (amended), AC-30 (amended), AC-31, AC-59, AC-60 (T-29, T-30, T-31, T-59, T-60); spec 018 §14 A-founder-2026-10-22 C.9 and the advisor memo bind the amended scope.
- **Class:** self-review (no checker agents; founder 2026-10-22). You are the reviewer and the breaker: put `## Self-review` in the PR (every AC with file:line and its test; the mutation and red run for each AC assertion; the awkward cases below with each result; carry-forwards) before `gh pr ready`.
- **Awkward cases you run yourself (the breaker's list for this row):** received 10 March, 31 January 2027, 31 January 2028; sessions created 14 and 16 minutes ago, the second just refreshed; export link on day 6 and day 8; an erase with one order `in_production`, then walked to `closed`; SLA alert 5 days before `due_at` and not 6. Mutate each AC's subject and watch its case go red before you claim it.
- **Founder rulings bind every line** (spec 016 and 018 §14): every payment is captured at placement; no buyer surface, email, PDF or copy key says or implies partners, a florist accepting, offers, re-routing or a held card (`RELAY_PATTERNS`, `RELAY_EXEMPT`, `relayMatches` in `src/config/honesty.ts`: use them, keep no list of your own); no refund or failure wording after payment except the cancellation and refund messages; no em dash in any copy.
- Order status only through spec 010's `orderService.transition` / `appendEvent` (ADR-0009); money as integer minor units with a currency; Zod at every boundary; no PII, token or address in logs, URLs, Sentry or analytics.
- Integration tests run on a throwaway local PG16 (`@embedded-postgres/darwin-arm64`, your own scratch subfolder, stopped by PID); never `.env.local`'s `DATABASE_URL*`. Vitest with `--maxWorkers=2`, only the files your diff touches; read `uptime` first.

## Read

- specs/018: §5.1, §5.2 privacy, §9 AC-29 to AC-31, §10 T-29 to T-31
- `docs/runbooks/dsar.md`, spec 002 retention rules
- `docs/codebase-map.md` (where everything lives); `.claude/state/wo-1022-common.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/plan-tasks` (b) (2026-10-22):** launch slice (spec 018 §14 A-founder-2026-10-22 C.9): adds AC-29 and AC-30 as amended, AC-59, AC-60; export and erasure cover details, saved recipients, reminders and the consent history; erasure deletes a customer with no order; the inactive-account sweep (730 days, reminder consent off). Its migration follows TASK-352's `buyer_account`.
- **From the implementer (2026-11-28), left open:**
  - Guest links are limited to 3 per address **per hour** (the core's `claimSend` window is one hour), not the
    3 per day of §5.2 "Rate limits". A per-day window needs a `window` option on `claimSend` (spec 012 core).
  - The pseudonymised email is `redacted-{id}@redacted.invalid` (`redactedEmail`, shared with the 3-year sweep),
    not §5.2's `redacted+{id}@invalid`; both are under `.invalid`, which the buyer allow predicate refuses (C.4).
  - AC-72 (provider links, added emails) is TASK-417's; `signInMethods`/`addedEmails` are not in the export yet.
  - Delivery photos are deleted only when R2's private bucket is configured (`optionalPrivateStore`); without it
    the erasure completes and logs `photos_kept`. Production has the bucket (invoices use it).
  - No browser, axe or visual run of the two new pages (TASK-346 owns axe and keyboard on the privacy pages).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-11-28, the `privacy` outbox target (spec 018 §5.2) against spec 022a AC-5** (implementer, to the
  orchestrator; `open`). §5.2 routes the arrows into Settled, `order.closed` among them, to a `privacy` target
  (`privacy.resume {orderId}`); spec 022a AC-5 and `tests/unit/order-close.test.ts` hold that `order.closed` has no
  outbox target in any mode. Built instead: `privacy.resume {}`, hourly from the minute tick, which re-runs every
  `waiting_open_orders` erasure (`src/jobs/privacy.ts` `resumeWaitingErasures`). The effect AC-30 asks for holds
  (T-30 walks the order to `closed` and the resume completes it); the delay is at most an hour, far inside the
  month. If the founder wants the outbox row, spec 022a AC-5 needs an amendment first.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-11-28 17:00 migration `0049_privacy_requests` + down, RLS map, Drizzle mirror; pushed.
- 2026-11-28 17:10 module `customers/privacy.ts`, jobs `jobs/privacy.ts` + `privacy-runtime.ts`, three sweep steps,
  four jobs, T15/T17; draft PR 555.
- 2026-11-28 17:13 integration suite (9 cases, PG16) green; copy (42 `en` keys) queued for review.
- 2026-11-28 17:17 privacy page, guest page, export download route, header slots.
- 2026-11-28 17:20 resume moved off the outbox (escalation above); policy and RLS suites completed.
- 2026-11-28 17:25 i18n fixes (`keep` not `hold`, literal email keys), DSAR runbook, RoPA row 30, unit suite; rebased
  on main (squashed to one commit to take TASK-522's `jobs-internal` change once).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 555](https://github.com/itsahmeds/flowers-overseas/pull/555), one squashed commit plus fixes. Migration
`0049_privacy_requests` (+ down): `privacy_request` (no address, `email_hash` HMAC hex; `due_at` held by a check to
one calendar month in UTC), customer read RLS, retention rows `privacy_export` (7 days) and `privacy_request`
(3 years). `src/modules/customers/privacy.ts`: request recording, the 15-minute `sessions.created_at` check, the
guest flow, the two signed links (`privacy` 24 h, `export` 7 days), `PrivacyExportV1`. `src/jobs/privacy.ts`:
`eraseCustomer` (keeps order, payment, refund, invoice, consent_log, privacy_request; deletes saved recipients,
reminders, the sign-in user and its sessions, drafts with the address, a customer nothing points at; pseudonymises
the rest, photos and review text included; waits on open orders), `privacy.export`, `privacy.erase`,
`privacy.resume` (hourly), `privacy.sla_check` (daily). Sweep steps `buyer_account_inactive`, `privacy_export`,
`privacy_request`. Pages `/{locale}/account/privacy`, `/{locale}/account/privacy-request`, the export download
route; Privacy in the side list. T15 and T17. DSAR runbook, RoPA row 30. Tests: integration 9
(`privacy-requests.test.ts`, PG16) plus the extended `retention-sweep` (policy list completed), `rls-policies`
(fixtures for the three customer-scoped tables) and `migrations-round-trip`; unit 8 (`privacy-requests.test.ts`)
plus the job registry, runtime and tick lists. New `en` keys: 42, listed in `.claude/state/record-approval-345.py`
(its `--check` passes). The clean-env `next build` ran in the build slot because the work order requires it
before ready.
