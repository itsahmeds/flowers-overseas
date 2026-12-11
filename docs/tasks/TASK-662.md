# TASK-662 — Destinations hub at 28: four regions, the region jump list, the state per row, an intro and meta description true at every stage

Row: `TASKS.md` → TASK-662. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-662`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **AC owned:** AC-19.
- `hubView(locale)`: every destination in the four regions of §2.6, in that order; names in `collator(locale)` order inside each region; a row is a link where the guide exists in the locale and text (name and state) otherwise.
- **A-orchestrator-2026-12-11a:** item 1, the state per row ("Waiting list open" for the 21 through `destinations.state.waitingList`, "Ordering opens soon" for the priced six), no shared caption; item 2, the intro and meta description true at every stage: intro (en) "{count} countries. For each one we write a guide first: what is given, what is never given, how an address is written and which dates matter. Ordering opens after that.", `{count}` the destinations listed, the meta description by the same rule (plural messages, no constant); item 3, a region with no published guide still lists its countries as text rows. The empty state for `de`/`pl` (no guide at all) is unchanged.
- **Board** `docs/design/wireframes/all-destinations-{desktop,mobile}.dc.html`, `d051` block: the region jump list replaces the 28 pills (plain anchors, no script); desktop three-column grid of ruled cells (name, state line, `seoDescription` teaser, `destinationsHub.readGuide`), phone headed rows; the `regionLabel` eyebrow retires; 44 px targets; no search, no filter.
- Same agent as TASK-663 (both in `src/modules/geo`); one PR may close both. Tests: T-19 (counts 28 and 29 with a fixture, in page and metadata; red with the count read from a constant); hub visual baselines including `/ar-XB` re-taken through `ci:full`.
- **Only touch:** `src/modules/geo/hub.ts`, `src/modules/geo/ui/DestinationsHubPage.tsx`, `src/modules/geo/ui/labels.ts`, `messages/{en,en-gb,de,pl}.json` (`destinationsHub.*`), hub unit tests, `tests/e2e/destinations-hub.spec.ts`, hub visual baselines, the codebase map, `docs/tasks/TASK-662.md`, the TASK-662 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.5, §2.6, §5.3, §6 (internal links), §9 AC-19, §10 T-19, §13 Answers and A-orchestrator-2026-12-11a
- the `d051` block of the two boards above
- `docs/codebase-map.md`, then only the area file the task touches
- `src/modules/geo/hub.ts`, `src/modules/geo/ui/DestinationsHubPage.tsx`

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
