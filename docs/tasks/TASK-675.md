# TASK-675 — Published new guides swept: honesty and schema on all 21, axe and visual with the form, one guide joins Lighthouse, the 504 occasion rows

Row: `TASKS.md` → TASK-675. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-675`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 051 approved 2026-12-11 by the orchestrator under the founder's delegation of 2026-10-31. Its §13 "Answers" block and amendment A-orchestrator-2026-12-11a bind over any earlier line of the spec (state words, hub intro, regions with no guide, occasion hub copy, the UK h1). Build from the spec and the `d051` blocks of the boards merged in PR 889.
- **Release first.** Dispatch waits until the pending production release (TASK-649, TASK-650 and the release run) is promoted. No PR of spec 051 changes `lighthouserc.json`'s assertions or budgets, `config/railway.json`, `scripts/build.ts` or the release workflow (AC-26).
- **Self-review** per `CLAUDE.md` DoD §4: `## Self-review` in the PR with each owned AC, the file:line and the test that proves it; paste the `pnpm gates:cheap` block.
- Countries are data, never code per country (AC-2). No em dash in any key, text, comment or content. New keys ship `reviewed: false`; `en` keys that render on an indexable page are approved by the orchestrator under the delegation before merge, and the PR prints the `en-gb` unreviewed share before and after (AC-25).
- **ACs owned:** AC-11 (the 504 total), AC-15, AC-26, AC-27. The spec's close; runs once all four batches are published in the file.
- **AC-15 (T-15):** on every new guide in `en` and `en-gb`, `BreadcrumbList` equals the visible trail, `FAQPage` equals the visible Q&A character for character, none of `Offer`, `AggregateOffer`, `Product`, `LocalBusiness`, `FloristShop`, `Event`, `aggregateRating`, `review`; `tests/e2e/chrome-honesty.spec.ts` sweeps them and finds no price, cutoff, "Order by", time-plus-zone, florist, city-coverage, review or shop-link text.
- **AC-27:** axe zero serious or critical, no exception list, on a new guide with its form and on the hub at 1440 and 390 in `en-gb`, and on `/ar-XB` hub; visual baselines for the home, the hub, a new guide and an occasion hub re-taken through `ci:full`.
- **AC-26:** a unit diff scan proves `lighthouserc.json`'s assertions and budgets byte-equal to `main`'s; one new guide URL joins the Lighthouse URL list (assertions untouched) and passes: performance, accessibility, best practices ≥ 0.95, LCP < 2 000 ms, CLS < 0.05, script ≤ 131 072 B Brotli. Only after the production release.
- **AC-11 total:** `guide-calendar-depth` asserts 504 rows, 18 for each of the 28.
- **Only touch:** `tests/e2e/chrome-honesty.spec.ts`, the JSON-LD scan test, the a11y specs' URL lists, visual specs and baselines, `lighthouserc.json` (the URL list only), a unit diff scan for it, `tests/unit/guide-calendar-depth.test.ts` (the total), `docs/tasks/TASK-675.md`, the TASK-675 row. Anything else is a carry-forward or an escalation.

## Read

- `specs/051-more-destinations.md`: `## 0. Index` first, then §6 (CWV), §8 (accessibility), §9 AC-11, AC-15, AC-26, AC-27, §10 T-11, T-15, T-26, T-27
- `docs/codebase-map.md`, then only the area file the task touches
- `tests/e2e/chrome-honesty.spec.ts`, `lighthouserc.json`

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
