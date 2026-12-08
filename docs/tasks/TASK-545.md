# TASK-545 — Public client boundaries and two stale tests: hand-written type guards (no zod) for `SearchSuggest.tsx:138`, `remembered-country.ts:153` and `analytics/location.ts:47` with the AC-53 scan exempting them by name; the `checkout-referrals` AC-20 test asserts the rendered price-changed notice; `catalog-barrel` and `referral-surfaces` red on main fixed

Row: `TASKS.md` → TASK-545. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-545`; keep it current by editing this file, not the row.

## Binding

Ruling `docs/decisions/2026-12-08-zod-public-client.md` (orchestrator, delegated): spec 004 AC-25 keeps zod out of public bundles, so the three public client reads TASK-544 left (`src/modules/ui/search/SearchSuggest.tsx:138`, `src/modules/ui/shop/remembered-country.ts:153`, `src/modules/analytics/location.ts:47`) get small hand-written type guards, each with a unit test that feeds it bad input; the AC-53 scan exempts those three files by name, with the decision path in a comment. Spec 050 AC-20 binds: change the TASK-484 `checkout-referrals` test to assert the rendered notice `{ status: "reductions_changed", old, new }` with both totals. Also fix `catalog-barrel` and `referral-surfaces`, red on main (read why first; fix code, not the check). Work order `.claude/state/wo-1208.md`.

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
