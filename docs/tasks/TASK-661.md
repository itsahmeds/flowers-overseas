# TASK-661 — Home destinations block and header panel at featured size: `featuredDestinations()` and the hub link with its count

Row: `TASKS.md` → TASK-661. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-661`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-20, AC-21.
- **One predicate:** `featuredDestinations(locale): Promise<readonly CountryIso2[]>` in `src/modules/catalog`: destinations whose shop root exists in the locale (`shopRootExists()`), in the one country order. Today the seven.
- **Home (`DestinationsGrid`):** chips for featured destinations only, each linking its guide where one exists (unchanged rule), then `home.destinations.all` (Appendix A, ICU plural) as a text link with the end arrow on its own line, stating the hub's own count (the same number as the hub intro, spec 007 AC-37). No featured destination: eyebrow, heading, line and the hub link only. The state is said once (spec 043 AC-9); when featured states differ each chip carries its own. Phone: one scrolling row, then the link below it.
- **Header panel (`destinationsPanel()`):** featured destinations whose guide exists in the locale, then "All destinations"; none: "All destinations" only, no empty heading; a 28-featured fixture renders four columns of seven at 1440 (a new column count above 14 entries).
- **Boards:** `docs/design/wireframes/home-{desktop,mobile}.dc.html` and `chrome-{desktop,mobile}.dc.html`, the `d051` blocks; match them pixel for pixel.
- Same agent as TASK-664 (both in `src/modules/catalog`); one PR may close both. Tests: T-20, T-21; home and header visual baselines re-taken through `ci:full`.
- **Only touch:** `src/modules/catalog/` (a new `featured.ts`, `index.ts` export, `mega-menu.ts`), the header panel component that lays out the columns, `src/modules/ui/home/DestinationsGrid.tsx`, `src/app/[locale]/page.tsx`, `messages/{en,en-gb,de,pl}.json` (`home.destinations.all`), unit tests for `featuredDestinations()` and `destinationsPanel()`, `tests/e2e/home.spec.ts`, home and header visual baselines, the codebase map, `docs/tasks/TASK-661.md`, the TASK-661 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.5, §5.2, §5.3, §9 AC-20, AC-21, §10 T-20, T-21, Appendix A
- the `d051` blocks of the four boards above
- `docs/codebase-map.md`, then only the area file the task touches
- `src/modules/catalog/mega-menu.ts`, `src/modules/ui/home/DestinationsGrid.tsx`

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

- 2026-12-12: `featuredDestinations()` (`src/modules/catalog/featured.ts`), the Destinations panel filtered to it, the four-column layout above 14 entries, the home block's featured chips and hub link (`home.destinations.all`); unit tests and the home e2e. The header budget red on PR 895 is the chooser datalist's 21 new names (measured), not the panel; met by moving the panel entry and heading class lists to header utilities. Next: rebase on PR 895's new head, visual baselines through the label, self-review.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
