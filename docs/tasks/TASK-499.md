# TASK-499 — Capacity jobs, alerts and runbook: `capacity.watch` (release reopens a date, 80 % and 100 % alerts), `peak.readiness` digests 14 and 3 days before, `delivery.cutoff_purge`, capacity log privacy, `docs/runbooks/peak-day.md`

Row: `TASKS.md` → TASK-499. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-499`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 024 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-21, AC-25, AC-26, AC-33.
- **Jobs:** `capacity.watch` (a released slot from spec 013's sweep or a full refund reopens the date and purges `delivery:{iso2}` once; 80 % and 100 % alerts once per country, date and threshold), `peak.readiness` (digest per live country per peak row at exactly 14 and 3 days before; none for `demo`), `delivery.cutoff_purge`.
- **Alerts** through `raiseAlert` if spec 025's TASK-488 has merged when this task starts; otherwise ops email plus Sentry as §11 says. No postcode, town, name, email, phone or card message in any capacity event, log or alert.
- **Runbook** `docs/runbooks/peak-day.md` (named by `plan/06` §7): setting up a peak, what the alerts mean, raising capacity mid-day, closing a date, rerouting after an admin day off, the 1 Feb checklist.

## Read

- `specs/024-peak-capacity-surcharges.md`: `## 0. Index` first, then §2 "Florist area, admin, alerts"; §5.2; §9 AC-21, AC-25, AC-26, AC-33; §11; §12
- `docs/codebase-map.md`: where everything lives
- `src/jobs/handlers.ts`, `src/modules/payments/` (sweep)
- `plan/06-*.md` §7

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-01), left open:**
  - Trigger: `capacity.watch` is a one-minute scan of the next 60 destination days, not an
    enqueue from placement, release and edits as §5.2 words it: no order-machine, sweep or
    command file changes, and a missed trigger is impossible; a release reopens the date on the
    site within a minute (pages also revalidate within 300 s).
  - §11's "`delivery.cutoff_purge` missed (no run in 26 h)" alert and the Sentry fingerprint per
    country and date are not built (no registry name may be added here, see Escalations).
  - TASK-497's carry-forward (checkout step 1's next-date scan does not run spec 016's
    `canServe`) is in the checkout module, not this one, and is not small: left with TASK-497.
  - The A2/A3 link is `/admin/countries/{iso2}`; the calendar page of §5.3 is TASK-498's.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-01, to the orchestrator (in the PR), open:** the work order says "alerts go through
  `raiseAlert`" and "do not change the alerts module's files". `raiseAlert` refuses a name that is
  not in `ALERT_REGISTRY` (`src/modules/ops/registry.ts`), so the 80 % and 100 % alerts cannot go
  through it without editing that file. Built as the brief's fallback and spec 024 §5.2's own
  design instead: A2 `capacity-threshold` to the founder through the notification pipeline (once
  per country, date and threshold by its `notification_delivery` key) plus one Sentry warning.
  Moving A2 onto `raiseAlert` later is one registry entry (`capacity.threshold`, P3, 100 % raised
  to P2, runbook `peak-day#capacity-threshold`, the anchor is in place), two context keys
  (`held`, `effective`) and one call in `src/jobs/capacity.ts`.
- **2026-12-01, to the orchestrator, open:** migration `0062_capacity_watch` (the number the work
  order gave). `pnpm db:check` and `pnpm db:migrate` refuse a gap, so CI's database jobs stay red on
  this PR until 0059 (TASK-413, PR 588), 0060 (reserved) and 0061 (TASK-490, PR 589) are on main,
  or the file is renumbered at merge (rename both files and the header line; nothing else names
  the number). Local runs used uncommitted no-op fillers for 0059 to 0061.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: jobs, migration 0062, A2/A3 emails, tick wiring pushed; unit and integration tests
  green on scratch PG16; runbook rewritten; next: gates, build, PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 591](https://github.com/itsahmeds/flowers-overseas/pull/591): `capacity.watch` (every minute;
per live destination date it records the state in `capacity_watch`, purges `delivery:{iso2}` once
on a change, a release that reopens a full date included, and sends A2 once at 80 % and at 100 %),
`peak.readiness` (A3 at exactly 14 and 3 days before each live peak row, none for `demo`),
`delivery.cutoff_purge` (plans keyed delayed purges at each live destination's midnights, cutoff and
peak order-bys, DST-safe), and `docs/runbooks/peak-day.md`. Tests: unit
`tests/unit/capacity-watch.test.ts` (24), `tests/unit/capacity-alert-sentry.test.ts` (2);
integration `tests/integration/capacity-jobs.test.ts` (4: T-21, T-25, T-26, T-33); enumeration
updates in four job/rule tests. Clean-env build in the build slot: see the PR. Handed on: see
Carry-forwards.
