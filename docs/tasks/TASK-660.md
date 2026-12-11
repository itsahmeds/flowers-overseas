# TASK-660 — Guide switch both ways in admin: `corridorPagePublished` leaves the file, publish and unpublish with a reason and an audit row

Row: `TASKS.md` → TASK-660. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-660`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **AC owned:** AC-7.
- `corridorPagePublished` leaves `CountryConfig` and every row (spec 012b TASK-305's carry-forward). `isCorridorPagePublished(iso2)` becomes `status === "live" || guidePublished` over the served registry.
- The admin's guide switch (`setCorridorFlags`, `src/modules/admin/country-edit.ts`) publishes **and unpublishes** a guide with a reason, one audit row each time and `invalidate()` with `country:{iso2}`, `corridor:{iso2}`, `catalog:{iso2}`; the refinement that refused unpublishing goes. With `guide_published` false the guide 404s after the next publish and no surface links it.
- `src/modules/geo/registry.ts` is TASK-657's file too: build after it merges (or as the same agent).
- Tests: T-07 (predicate table over status and `guidePublished`; the switch true then false, two audit rows, the tags; the served registry follows). The e2e half (URL 404 and no link after publish) runs in CI.
- **Only touch:** `src/config/countries.ts` (the field and the predicate only), `src/modules/geo/registry.ts`, `src/modules/geo/db/runtime.ts`, `src/modules/geo/hub.ts` (predicate reads only), `src/modules/admin/country-edit.ts`, `src/app/admin/(signed-in)/countries/` (`status.tsx`, `[iso2]/edit/form.ts`, `[iso2]/edit/page.tsx`), `src/app/(dev)/dev/components/catalog.ts`, `src/config/voice.ts` (only if it names the field), admin message keys if the reason needs one, `tests/unit/countries-config.test.ts`, `tests/unit/cms-country-edit.test.ts`, `tests/unit/admin-country-edit-page.test.tsx`, `tests/unit/country-registry.test.ts`, `tests/unit/catalog-cutover.test.ts`, `tests/fixtures/shop/new-country/fixture.ts`, an integration test for the switch, the codebase map, `docs/tasks/TASK-660.md`, the TASK-660 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.1 (last bullet), §5.2, §9 AC-7, §10 T-07
- `specs/012b-*.md` §2.3 and §2.9 (publish, the guide switch)
- `docs/codebase-map.md`, then only the area file the task touches
- `src/modules/admin/country-edit.ts`, `src/config/countries.ts`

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
