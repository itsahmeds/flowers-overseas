# TASK-665 — Spec 051 SEO and docs gates: published and unpublished membership, indexability, canonical and hreflang, the i18n share, design match, the runbook

Row: `TASKS.md` → TASK-665. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-665`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-12, AC-13, AC-14, AC-24, AC-25, AC-28.
- **AC-12 (T-12):** a fixture registry with one new destination published, then unpublished: 200 in `en`/`en-gb` and 404 in `de`/`pl`; unpublished, 404 everywhere and absent from every sitemap, hreflang cluster, hub link, home chip and header entry, while the hub lists it as text.
- **AC-13 (T-13):** approved, unapproved and approved-then-edited-by-one-character fixture files through `indexability()`, the rendered robots meta and the sitemap builder; red with the ledger lookup keyed by path instead of text.
- **AC-14 (T-14):** one self-canonical per published new guide; the hreflang cluster equal in `<head>` and `corridors.xml` with `x-default` to `/en/...`, an `en-GB` entry, no `de`, `pl` or `en-150`; `pnpm seo:validate` green.
- **AC-24:** walk the shipped home block, header panel, hub, guide waitlist block and occasion table against the `d051` blocks (block order, states, copy); fix drift found here or hand it to the owning task's brief as a carry-forward.
- **AC-25:** `pnpm i18n:check`; every spec 051 key in all four catalogues with matching ICU arguments; `de`/`pl` `reviewed: false`; no em dash in a head key; the `en-gb` unreviewed share ≤ 5 %.
- **AC-28:** `docs/runbooks/corridor-content.md` gains "Adding a destination" (the data files, §12's order, the check record, the approval, the admin switch and publish) and "Withdrawing a guide". The decision files (regions, the nullable VAT column, "Waiting list open") were written by the planning PR; assert them in T-28 with `codebase:map --check`, `specs:index --check`, `tasks:check`.
- A fix this task needs in `src/` is allowed only where a test here finds a defect; say so in `## Result`.
- **Only touch:** new and existing tests under `tests/integration/`, `tests/e2e/` and `tests/unit/` for the six ACs, fixtures under `tests/fixtures/`, `docs/runbooks/corridor-content.md`, defect fixes in `src/modules/seo/` or `src/modules/geo/` only when a test here finds one, the codebase map, `docs/tasks/TASK-665.md`, the TASK-665 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §6, §7, §9 AC-12 to AC-14, AC-24, AC-25, AC-28, §10 T-12 to T-14, T-24, T-25, T-28
- `docs/codebase-map.md`, then only the area file the task touches
- `docs/runbooks/corridor-content.md`, `src/modules/seo/`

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
