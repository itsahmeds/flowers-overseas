# TASK-668 — Guides, Northern batch 2: Estonia, Latvia, Lithuania, Ireland, United Kingdom

Row: `TASKS.md` → TASK-668. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-668`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-8 (EE, LV, LT, IE, GB), AC-11 (EE, LV, LT, IE, GB rows). Publish task: TASK-672 (with TASK-667).
- **Per country:** `content/corridors/en/{iso2}-guide.md`; `content/corridors/en-gb/{iso2}-guide.md` (`extends: en`, rule 17's overrides); 18 rows in `seed/data/occasion-country.json` exactly as Appendix B (keys not listed are `observed: false` with `none`; `promoStartOffsetDays` per the file's note); the `COUNTRY_VOCABULARY` entry in `scripts/corridor-check.ts`; `content/corridors/checks/{iso2}.md` holding every Appendix B fact for the country and every further date, custom, taboo, holiday or delivery-norm claim the copy makes, each `open`.
- **The contract (§2.2):** `seoTitle` ≤ 60 and `seoDescription` ≤ 155 with no em dash or spaced dash; intro 120 to 200 words; body ≥ 600 country-specific words, shingle distinctness ≥ 0.80 against every guide; at least four `##` sections (the dates that matter; flower customs and taboos; how delivery works there; what we can honestly tell you today); `localFlowers`, `taboos`; FAQ 8 to 12 items, at least half naming the country, one answering "can you deliver there today" in the guide-state words ("Waiting list open" for these countries, A-orchestrator-2026-12-11a item 1); `relatedIso2` 2 or 3 from Appendix C's proposal, adjusted until rule 18 passes; `source: human`.
- **Honesty:** drafted in English from general knowledge, **no network**. No delivery, date, cutoff, florist, city-coverage or price claim (spec 007 AC-19, AC-33, AC-34); no partner or relay language; no em dash.
- **Not published:** `guidePublished` stays false, nothing is approved in the ledger, the pages do not exist anywhere yet. Publishing is the batch's publish task, which stays blocked until the checking pass (spec Q5).
- **Never edit the 14 committed guides** (an edit to approved text drops them to `noindex`); reciprocity in rule 18 is met among the new guides.
- Shares `seed/data/occasion-country.json` and the vocabulary with the other batches: at most two batches at once; rebase on the last merged batch and re-run `pnpm corridor:check` (distinctness is corpus-wide) before ready. Gates: `corridor:check`, `seed:check`, `guide-calendar-depth`, `gates:cheap`.
- **United Kingdom (A-orchestrator-2026-12-11a item 5):** the `en-gb` file's `h1` is "Sending flowers within the United Kingdom" as its own frontmatter value (no per-country code); the `en` file keeps the pattern. GB's vocabulary entry already exists (TASK-659); do not add it again. Holidays differ by nation (England and Wales, Scotland, Northern Ireland).
- **Estonia:** Appendix B's cross-cutting item, the `omatag` label "Grandmother's Day (Estonia)" in `messages/en.json`, goes into EE's check record as an `open` item; do not edit the label here.
- **Only touch:** the batch's guide files (`content/corridors/{en,en-gb}/{ee,lv,lt,ie,gb}-guide.md`), its check records (`content/corridors/checks/{ee,lv,lt,ie,gb}.md`), its 18 rows per country in `seed/data/occasion-country.json`, its `COUNTRY_VOCABULARY` entries in `scripts/corridor-check.ts`, `docs/tasks/TASK-668.md`, the TASK-668 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.2, §2.7, §3, §6 (thin content), §8 (honesty), §9 AC-8, AC-11, §12 item 3 to 6, Appendix B, Appendix C (slugs, related)
- `docs/runbooks/corridor-content.md` §0
- one committed pair, `content/corridors/en/de-guide.md` and `content/corridors/en-gb/de-guide.md`, for the shape
- `docs/codebase-map.md`, then only the area file the task touches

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
