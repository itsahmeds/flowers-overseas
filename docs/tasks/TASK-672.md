# TASK-672 — Publish the Northern guides after their checking pass: records resolved, corrections made, file texts approved, `guidePublished` true

Row: `TASKS.md` → TASK-672. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-672`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **No AC of its own:** §12 item 7 for the Northern batch (DK, FI, SE, EE, LV, LT, IE, GB), built by TASK-667 and TASK-668. It makes AC-13's approval real for these files.
- **Blocked until the checking pass (spec Q5).** The founder, or an agent he explicitly allows to read official sources (statutory holiday calendars, government and church calendars), resolves every record item to `confirmed`, `corrected` or `removed` with `source`, `checker` and `date`. The work order carries those results; builders still use no network.
- **This task:** applies every `corrected` and `removed` item to the copy or the occasion rows in the same PR; leaves no `open` item; the orchestrator records approval of each file text in the review ledger under the delegation (`docs/runbooks/i18n-translations.md`, "Review lives in the ledger"); sets `guidePublished: true` for the batch's countries in `src/config/countries.ts` so CI renders and sweeps the pages. `corridor:check`'s `check-record` rule passes.
- **After merge (not code, §12 item 8):** the admin's guide switch per country on staging, check, then production, then the admin's publish. Stop rule §6 (b): if an earlier batch's pages are mostly "Crawled, currently not indexed" four weeks after submission, this batch's production flip waits for a content review.
- **Only touch:** the batch's guide files, check records and occasion rows, `src/config/countries.ts` (`guidePublished` for DK, FI, SE, EE, LV, LT, IE, GB only), `src/modules/i18n/file-review.generated.json` through its script, test snapshots that list the published set, `docs/tasks/TASK-672.md`, the TASK-672 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §2.2 (the two bars), §6, §12 items 7 and 8, §13 Q5 and its answer
- `docs/runbooks/corridor-content.md`, `docs/runbooks/i18n-translations.md`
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
