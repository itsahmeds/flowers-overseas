# TASK-496 — Peak calendar and capacity data: migration `NNNN_calendar_capacity` + down (calendar days, florist day capacity, `peak_day` moved out of `country_price`), the provider swap, `dateSurchargeOn`, `upsertCalendarDay`, peak suggestions, `floristCapacityOn`, `dayCapacity`, florist capacity commands, spec 016's routing on per-date capacity

Row: `TASKS.md` → TASK-496. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-496`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 024 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- The migration is written `NNNN_calendar_capacity` in the spec; give it the next number after the last merged migration when the task starts, with its `.down.sql`; database work only on a throwaway local Postgres 16.
- **ACs owned:** AC-1, AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-12, AC-16, AC-17, AC-22, AC-23, AC-32.
- **Scope (§12 steps 1 and 2).** Migration and seed: country calendar days (`peak` or `closed`, surcharge, order-by, cap), florist day capacity overrides, `occasion_country.peak`, `order_status.holds_capacity`, the `peak_day` rows moved out of `country_price` with the narrowed CHECK, the provider swap behind the parity test (AC-1); then `dateSurchargeOn` (one surcharge per date, the peak replaces Sunday's, §13 Q3), `upsertCalendarDay` (retire and insert, audit, `invalidate(['delivery:{iso2}', 'catalog:{iso2}'])`), `suggestPeakDays` and `applyPeakSuggestions`, `floristCapacityOn`, `dayCapacity`, florist commands (`setFloristDayCapacity`, `addFloristDayOff`), spec 016's `eligibleCandidates` on per-date capacity.
- **Countries are data:** no ISO code, date or money literal outside tests and seed (AC-6); no parameter matching `/buyer|ip|geo|visitor/i` (AC-32).
- **Depends on spec 012b's database providers and `invalidate()`** (TASK-294, open PR 449) and spec 016's routing (TASK-327, TASK-328).
- Flag `delivery.capacity` (country scope, default off, high risk). Seed peaks per §13 Q1 and Q2.

## Read

- `specs/024-peak-capacity-surcharges.md`: `## 0. Index` first, then §2 "Data", "Capacity"; §5.1, §5.2; §9 AC-1 to AC-7, AC-12, AC-16, AC-17, AC-22, AC-23, AC-32; §12; §13
- `docs/codebase-map.md`: where everything lives
- `src/modules/geo/` (delivery window, holidays), `src/modules/catalog/` (price provider, surcharges), `src/modules/orders/routing/route.ts`
- spec 012b's providers and `invalidate()` (TASK-294)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the finisher (2026-12-01):** main is red, not by this branch, in tests this branch runs: `admin-flags.test.tsx` (no confirmation for `subscriptions.open`, TASK-481), `catalog-barrel.test.ts` and `catalog-product-view-source.test.ts` (TASK-481's `plan.ts`, `subscriptions/calendar.ts`, TASK-395/396's chooser and waitlist exports), `seed-check.test.ts` (en unreviewed rows 102, test says 110, TASK-428), `checkout-config.test.ts` (183 keys, test says 182), `schema-catalog-pricing.test.ts` (`product_core_rank_key`), `audit-trail.test.ts` (`product_origin`, TASK-443), `schema-partners-customers.test.ts`, `order-integrity.test.ts` T-12, and `discounts.test.ts`'s rollback (it rolls back every later migration and compares the whole schema). Each belongs to the task that added the subject.
- **From the finisher (2026-12-01):** the price provider contract can no longer show a closed (superseded) row from the committed data: the only closed rows were the peak windows this task moved to the calendar. The exact row count (2156) still pins "nothing narrowed"; a later price change that supersedes a row brings the closed-row assertion back.
- **From the finisher (2026-12-01):** no instant-based cutoff is evaluated in this task (order-by is stored as days before plus a local time); the destination-zone and DST evaluation of AC-13 and AC-14 is TASK-497's.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-11-28: migration `0051_calendar_capacity` + down (calendar days, florist day capacity, `holds_capacity`, `occasion_country.peak`, `peak_day` moved out of `country_price` with the narrowed CHECK, flag `delivery.capacity`), Drizzle mirror, `db/rls.ts`; `seed/data/calendar-days.json` and the provider swap (`geo/calendar-days`, `dateSurchargeOn`: one surcharge per date). Next: migration integration test, capacity read model, routing, commands.
- 2026-11-28: migration round trip and constraints (`tests/integration/calendar-capacity-migration.test.ts`), `floristCapacityOn`, `dayCapacity` (`geo/db/capacity.ts`), routing on `capacityOnDate` (routing test countries now carry delivery weekdays), unit and integration tests green. Next: `upsertCalendarDay`, peak suggestions, florist capacity commands.
- 2026-11-28: `upsertCalendarDay`, `suggestPeakDays`/`applyPeakSuggestions` (`geo/db/calendar-commands.ts`), `setFloristDayCapacity`/`addFloristDayOff` (`partners/capacity/commands.ts`), permissions `calendar.edit` and `capacity.edit`; integration and unit tests green. Next: lint, cheap gates, codebase map, build, ready.
- 2026-12-01: finisher. Committed the staged `delivery.capacity` flag (with its admin description and typed-key confirmation, `reviewed: false`), the `closed-on-holiday` seed rule and its fixture; merged `origin/main` twice; renumbered the migration to `0053_calendar_capacity` (files, headers, every reference, the round-trip test's `--to 0052`); fixed tests the moved peak rows broke (provider contract counts 3332 to 2156, rose-override baseline, audit trigger list). `db:check` 53 migrations; typecheck, lint, format, i18n, no-db, map checks green; integration suites green on Postgres 16.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 567](https://github.com/itsahmeds/flowers-overseas/pull/567). Migration `0053_calendar_capacity` + guarded down: `country_calendar_day` (peak or closed, surcharge, order-by, cap; superseded never edited), `partner_capacity_day`, `order_status.holds_capacity`, `occasion_country.peak`, the 1 176 `peak_day` price rows moved into the calendar at the same amounts with the CHECK narrowed to `sunday`, RLS (`db/rls.ts`: calendar public reference, capacity partner-scoped write), audit triggers, the `delivery.capacity` flag (country, off, high risk). Code: `geo/calendar-days` (provider, schemas, `peakSuggestions`), `geo/db/calendar-commands.ts` (`upsertCalendarDay`, `suggestPeakDays`, `applyPeakSuggestions`), `geo/db/capacity.ts` (`dayCapacity`), `partners/capacity` (`floristCapacityOn`, `setFloristDayCapacity`, `addFloristDayOff`), `catalog/pricing/date-surcharge.ts` (`dateSurchargeOn`), routing's `eligibleCandidates` on per-date capacity, permissions `calendar.edit` and `capacity.edit`. Tests: unit `peak-capacity.test.ts` (AC-5, AC-6, AC-7, AC-12, AC-16, AC-17 arithmetic, AC-22 filter, AC-32) plus updated seed, catalogue, RLS and flag suites; integration `calendar-capacity-migration` (T-01 to T-03), `day-capacity` (T-17, T-22), `calendar-capacity-commands` (T-04, T-05 write half, T-23), RLS positive and negative for `partner_capacity_day`. Clean-env `next build` in the build slot (see PR).
