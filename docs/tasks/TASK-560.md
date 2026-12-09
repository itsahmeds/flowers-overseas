# TASK-560 — Main reds left by the 12-09 merges: `tests/unit/i18n-drafts.test.ts` fails on `de:checkout.basket.included` (TASK-556's draft is not registered as a draft), and `tests/unit/url-pii.test.ts` fails on the `[surface]` route segment (since TASK-343)

Row: `TASKS.md` → TASK-560. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-560`; keep it current by editing this file, not the row.

## Binding

Make both main tests green without weakening either: (1) register TASK-556's `de` and `pl` `checkout.basket.included` texts as unreviewed drafts the way other drafts are registered, so `tests/unit/i18n-drafts.test.ts` passes; (2) find why `tests/unit/url-pii.test.ts` fails on the `[surface]` route segment (TASK-343) and fix the route or the rule's segment list as the spec intends, with a case that is red without the fix. Do not touch `tests/unit/catalog-barrel.test.ts` (left for the founder). No copy changes. Work order `.claude/state/wo-1208.md`.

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
