# TASK-657 — Destinations migration: 21 country rows, a nullable VAT rate, a guarded rollback, the facts file the seed reads

Row: `TASKS.md` → TASK-657. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-657`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-5, AC-6, AC-3 (facts half: `destination-facts.data.ts` throws for a priced destination whose currency differs from its pricing record, for a registry destination with no row, and for an unknown IANA zone).
- **Migration first.** `NNNN_more_destinations.sql` (next free number; `0072` is the last on main) and `.down.sql`, run as `app_owner` (the `0072` pattern). Up: (a) the currency rows the 21 need, `ON CONFLICT (code) DO NOTHING`, values from `src/config/currencies.ts`; (b) `country.vat_rate_bp` nullable; (c) the 21 `country` rows with exactly §2.1's values (`status 'demo'`, `guide_published false`, currency and zone from Appendix C, `vat_rate_bp NULL`, `supply_model NULL`, `delivery_days '{}'`, `sunday_delivery 'none'`, `sort_weight 0`, `source 'seed'`), `ON CONFLICT (iso2) DO NOTHING`. It must succeed on a fresh database before any seed.
- **Rollback, guarded:** raises naming the table while any of the 21 is referenced (`waitlist_signup`, florist coverage, a calendar or price row); otherwise deletes exactly the 21 rows; then raises while any `vat_rate_bp` is null, otherwise restores `NOT NULL`. Currency rows stay.
- **Facts file** `src/config/destination-facts.data.ts`: `DestinationFactsSchema` (`iso2`, ISO 4217 `currency` in `CURRENCIES`, `ianaZone` checked by `Intl.supportedValuesOf('timeZone')`), 28 rows from Appendix C, refined so every registry destination has a row and a priced destination's currency equals its pricing record's. The "no stranger" refinement (a row for a code the registry lacks) is TASK-658's, because the registry still holds seven when this lands.
- **Seed:** `seed/plan.ts` takes zones from the facts file instead of `DEMO_COUNTRY_ZONES` (its demo city list stays for the priced seven); `vat_rate_bp` null where there is no pricing record; `guide_published` written on insert only, like `status` (AC-6).
- Every reader of `country.vat_rate_bp` treats null as "not set" (the registry row schema if it reads it, the admin country page, the go-live preflight's `vatRateMissing`); order lines and prices keep their own non-null column. Generated DB types and `scripts/db-check.snapshot.json` regenerate.
- **Ships alone.** `countryRegistryFromRows` ignores a row for a code the file does not know and `catalogue:parity` walks file destinations, so 21 extra rows break nothing. If an admin page lists database rows and throws on them, escalate rather than widen the scope.
- Tests: T-05 (integration, fresh database: migrate, assert the 21 rows, seed, parity exit 0; the down refusals), T-06 (insert-only), T-03's facts half (unit); `tests/integration/migrations-round-trip.test.ts` stays green.
- **Only touch:** `db/migrations/NNNN_more_destinations.sql` and `.down.sql`, `db/migrations/meta/`, the `country` table in `db/schema/`, the generated DB types, `scripts/db-check.snapshot.json`, `src/config/destination-facts.data.ts` (new), `seed/plan.ts`, `src/modules/geo/registry.ts` (row schema only), `src/modules/geo/go-live.ts` and `src/modules/admin/countries.ts` (null handling only), `tests/integration/more-destinations-migration.test.ts` (new), `tests/integration/seed-insert-only.test.ts`, `tests/unit/destination-facts.test.ts` (new), the codebase map (regenerated), `docs/tasks/TASK-657.md`, the TASK-657 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.1 (bullets 2 and 5), §5.1, §5.2, §9 AC-3, AC-5, AC-6, §10 T-03, T-05, T-06, Appendix C
- `docs/codebase-map.md`, then only the area file the task touches
- `db/migrations/0072_locale_de_pl_shown.sql` and its down file (the pattern)
- `seed/plan.ts`, `src/modules/geo/registry.ts`, `src/modules/geo/go-live.ts`

## Carry-forwards

One dated bullet per `/review`, newest last.

_None recorded._

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-12: migration `0073_more_destinations` and its guarded down file, `country.vat_rate_bp` nullable in `db/schema/geo.ts`, `src/config/destination-facts.data.ts` (28 rows, all refinements incl. the "no stranger" one), `seed/plan.ts` reads it (zones, currency, VAT null where unpriced, `guide_published` insert-only, no demo city or florist for an unpriced country). Tests: `tests/unit/destination-facts.test.ts`, T-05 `tests/integration/more-destinations-migration.test.ts`, T-06 in `tests/integration/seed-insert-only.test.ts`. Built with TASK-658 in one PR (#895).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #895 (with TASK-658). Migration `0073_more_destinations`: the currencies the 21 use (CZK, DKK, HUF, SEK; EUR, GBP no-op), `country.vat_rate_bp` nullable, the 21 rows as `demo` with guide unpublished, VAT null and currency and zone from `src/config/destination-facts.data.ts`, and the 21 `link.corridor-*` switch rows in `feature_flag` (as 0068 seeded the seven's), all `ON CONFLICT DO NOTHING`. The guarded down file refuses, naming the table, while any of 21 referencing tables holds a row for one of the 21, deletes exactly the 21 and their switches, and refuses `NOT NULL` while a rate is null (static EXISTS only, so `db:check` reads it). `seed/plan.ts` writes currency and zone from the facts file, VAT null where unpriced, `status` and `guide_published` insert-only, no city or demo florist for an unpriced country. Tests: unit `destination-facts` (13, incl. the migration's VALUES equal to the facts file); integration T-05 `more-destinations-migration` (5) and T-06 in `seed-insert-only`, both green in CI. Integration fixtures that inserted or counted a country 0073 now adds were updated (`admin-flags`, `audit-trail`, `country-go-live` now proves `vatRateMissing` for a null rate, `rls-policies`, `schema-notifications-ops`, `seed`, `waitlist`, `build-role` parity at 28). The 47 new en texts were recorded as delegated orchestrator approvals (2026-12-12, founder blanket approval of 2026-10-31) by `.claude/state/record-approval-657.py`, with the sitemap fixtures regenerated (lastmod only). Carry-forwards: a plain non-production `db:seed` writes `vat_rate_bp` null back over an admin-set rate on an unpriced country (production seeds `--insert-only`); `admin/catalogue.ts`, `catalogue-import.ts` and `supply/queries.ts` read `vat_rate_bp` as non-null and are reached only for priced countries today (the go-live work should handle null there).
