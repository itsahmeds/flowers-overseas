# TASK-564 — Main reds after the 12-09 merges, second pass: the checkout-config key-count test and the admin-records test fail on main; and the florist payout PDF joins the company address in the old order instead of `formatAddressLine()` (TASK-559)

Row: `TASKS.md` → TASK-564. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-564`; keep it current by editing this file, not the row.

## Binding

Make the checkout-config key-count test and the admin-records test green on main by fixing what they find (find the cause in the 12-09 merges: TASK-556, 559, 562), never by weakening the check. Make the florist payout statement PDF print the company address with `formatAddressLine()` like every other surface (TASK-559). Do not touch consent-bootstrap, merchant-feed, catalog-barrel or pages:check de/pl: those wait on founder rulings. No copy changes. Work order `.claude/state/wo-1208.md`.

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
