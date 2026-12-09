# TASK-570 — Main unit reds from the first full CI run (48226293873, ebbad2730): sitemap-fixtures, pay-step, pages-check, order-reference, no-country-in-code, merchant-feed, listing-artboard-parity, i18n-messages-schema, i18n-drafts, i18n-draft, header-slot (missing `search.suggest.*`/`nav` messages), consent-bootstrap, body-dash-scan

Row: `TASKS.md` → TASK-570. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-570`; keep it current by editing this file, not the row.

## Binding

Make the 13 unit test files in the row pass on main. Read each failure with `gh run view 48226293873 --log-failed` (save it in your scratchpad, grep it; never print it whole). For each: find the merge that caused it (`git log -S`), decide whether the code or the expectation is wrong against the spec, fix it, and show the test red before and green after. Never weaken an assertion to pass; never touch catalog-barrel, admin-scans, codebase-map size or legal markdown. A copy key that is missing in en is restored from the merge that removed or renamed it, never invented. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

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
