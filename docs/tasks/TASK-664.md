# TASK-664 — Occasion hub dates table at 28: grouped by date, text rows, the new heading and caption

Row: `TASKS.md` → TASK-664. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-664`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **AC owned:** AC-23.
- `occasionDates` over `publishedCountries()` includes every published guide-only destination; each date is `occasionDate()` in the next 12 months via `formatDate`; every row is text (a guide-only destination has no country occasion page); "Where we have a page for it" keeps the shop set's chips.
- **Board** `docs/design/wireframes/occasion-hub-{desktop,mobile}.dc.html`, `d051` block: rows sorted by date then `collator(locale)`; rows sharing a date form one `<tbody>` with the date as `<th scope="rowgroup">` printed once; undated observed rows under `occasionHub.dateUnknown` in their own group at the end; the shop root keeps its one-country table, ungrouped.
- **A-orchestrator-2026-12-11a item 4:** `occasionHub.datesHeading` "The date in each country"; `occasionHub.datesCaption` "{entity} in each of our destinations, computed from that country's own rule". "Where we deliver" and "every destination we cover" are withdrawn.
- Same agent as TASK-661. Tests: T-23 (Mother's Day hub with all 28 published by fixture: rows, dates, no link for a guide-only country); occasion hub baselines re-taken through `ci:full`.
- **Only touch:** `src/modules/catalog/listing.ts` (`occasionDates`, `publishedCountries`), `src/modules/catalog/ui/OccasionHubPage.tsx`, `src/modules/catalog/ui/ListingChrome.tsx` (only if the table renders there), `messages/{en,en-gb,de,pl}.json` (`occasionHub.datesHeading`, `.datesCaption`), occasion hub unit tests, `tests/e2e/hubs.spec.ts`, occasion hub baselines, the codebase map, `docs/tasks/TASK-664.md`, the TASK-664 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.5 (occasion hubs), §5.3, §9 AC-23, §10 T-23, A-orchestrator-2026-12-11a
- the `d051` block named above
- `docs/codebase-map.md`, then only the area file the task touches
- `src/modules/catalog/listing.ts`, `src/modules/catalog/ui/OccasionHubPage.tsx`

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

- 2026-12-12: the occasion hub table grouped by date (`OccasionDateGroupsTable`, `occasionDateGroups()` in `ListingChrome.tsx`), the new heading and caption, the `occasionCalendar` seam on `listingView()`; T-23 in `tests/integration/occasion-hub-dates-28.test.ts`, hub unit tests and `hubs.spec.ts` updated. Next: visual baselines through the label.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
