# TASK-659 — `corridor:check` at 28: reader terms, own-vocabulary masking, the `guide-sections` and `check-record` rules, the calendar depth gate

Row: `TASKS.md` → TASK-659. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-659`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-9, AC-10, AC-11 (gate half).
- **Reader terms.** `CountryVocabularySchema` gains optional `readerTerms: string[]`. This task also adds GB's `COUNTRY_VOCABULARY` entry (adjectives, language, currency, cities, customs, `readerTerms`: Britain, British, UK, England, English), because the committed `en-gb` guides address a UK reader and rule 11 fails them the moment GB joins the registry (TASK-658). Planning moved this one entry out of the Northern batch (§12 item 3); TASK-668 does not add it again.
- **Rule 11 (`other-country-in-body`):** the guide's own vocabulary phrases are masked before the scan; a destination's `readerTerms` are not scanned for in other guides; every destination's catalogue names and slugs are still refused in another guide's body.
- **New rules.** `guide-sections`: at least four `##` headings. `check-record`: fails when a guide file approved in the ledger has a record item `open`; fails on an item `confirmed`, `corrected` or `removed` without `source`, `checker` and `date`; fails when a guide file of a guide-only destination (no pricing record, read as data, never a list of codes) has no `content/corridors/checks/{iso2}.md`. The seven priced guides have no record and pass unchanged. `CheckRecordSchema` per §5.1's table.
- **Summary (§11):** the published-set summary prints, per locale, guide files, approved files, records with open items, existing pages and indexable pages.
- **AC-11 gate half:** a unit `tests/unit/guide-calendar-depth.test.ts` over `seed/data/occasion-country.json`: every destination that has rows has exactly 18, every rule is one of the seven types, every guide-only destination with rows has at least 3 observed dated occasions in every 12-month window starting on any day of 2027, and Appendix B's 2027 dates equal `occasionDate()` for the countries present (the table as a fixture). Red with Hungary's Mother's Day set to the second Sunday (fixture). The 504 total is TASK-675's.
- Tests use fixture registries of 28 (T-09, T-10's six cases, T-11 gate); the 14 committed files pass unchanged.
- **Only touch:** `scripts/corridor-check.ts`, `tests/unit/corridor-check.test.ts`, new fixtures under `tests/fixtures/` for the rule cases, `tests/unit/guide-calendar-depth.test.ts` (new), the codebase map, `docs/tasks/TASK-659.md`, the TASK-659 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.2 (the table and its four bullets), §5.1 (the check record row), §5.2, §9 AC-9 to AC-11, §10 T-09 to T-11, §11, Appendix B
- `scripts/corridor-check.ts` (rules 2, 5, 11, 17, 18 and the vocabulary)
- `docs/codebase-map.md`, then only the area file the task touches
- `docs/runbooks/corridor-content.md` §0

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-12 (implementer, self-review): **`content/corridors/checks/` is read as a locale directory by two readers outside this task's scope.** `readCorridorCorpus()` (`src/modules/geo/content/corpus-files.ts`, which also feeds `pnpm corridor:index` and so `corpus.generated.ts`) and `contentFiles()` in `scripts/attestations-files.ts` treat every subdirectory of `content/corridors/` as a locale. `corridor:check` now filters `checks/` out of the guide files itself, but the first content task that commits a record (TASK-666 to TASK-670) puts `checks/{iso2}.md` into `corpus.generated.ts` and into the attestation import unless those two readers skip `checks/` first. Owner: the orchestrator routes it (a one-line skip in each, with a test), before the first content batch merges.
- 2026-12-12 (implementer): the AT and GB guide cases of AC-10 run through `otherCountryProblems()` (the function rule 11 calls), not through a whole corpus, because the shape schema's `iso2` enum (`COUNTRY_CODES`) refuses an `at-guide.md` until TASK-658 adds the rows. The Spain cases and the "14 committed files at 28" case run through `checkCorridorCorpus()`. After TASK-658 merges the content tasks' own guides exercise the whole path.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-12: rules 20 `guide-sections` and 21 `check-record`, `readerTerms`, own-vocabulary masking, GB's entry and the five-count summary in `scripts/corridor-check.ts`; fixtures of 28 under `tests/fixtures/corridor-check/`; T-09, T-10 in `tests/unit/corridor-check.test.ts`; T-11 gate in `tests/unit/guide-calendar-depth.test.ts`. Next: gates, PR.
- 2026-12-12: `gates:cheap` green but for two always-run files that timed out under load 27 (`zod-boundaries`, `lint-coverage`; 67/67 green run alone); PR #896 ready with `ci:full`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#896](https://github.com/itsahmeds/flowers-overseas/pull/896). `scripts/corridor-check.ts` now has 21 rules: `guide-sections` (≥ 4 `##` headings) and `check-record` (`CheckRecordSchema` over `content/corridors/checks/{iso2}.md`: approved guide with an `open` item, a checked item without `source`/`checker`/`date`, an unparseable record or one for a non-destination, a guide-only destination's guide with no record; guide-only = `demo` and absent from `DESTINATION_PRICING`). Rule 11 is `otherCountryProblems()`: own vocabulary masked (never a phrase equal to another destination's catalogue name), `readerTerms` not scanned in other guides, names and slugs still refused. GB's `COUNTRY_VOCABULARY` entry ships with `readerTerms`. The summary prints guide files, approved, records with open items, existing pages, indexable pages per locale (`en` and `en-gb`: 7, 7, 0, 7, 7). Tests: unit only; `tests/unit/corridor-check.test.ts` 87 tests (60 on main; the summary and rule-coverage tests rewritten, 27 added), `tests/unit/guide-calendar-depth.test.ts` 9 (new); fixtures of 28 under `tests/fixtures/corridor-check/`. No local build (the work order forbids the build slot). Goes green with no change once TASK-658 merges: the registry rows only make the default registry 28; the committed files already pass against the fixture registry of 28. **Watch for TASK-658:** it must add `destinations.gb.name` etc. to the catalogues; if any en name differs from the fixture's (`Czech Republic`, `United Kingdom`) only the fixture changes. Carry-forwards: the `checks/` directory readers (see above).
