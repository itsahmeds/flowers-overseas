# TASK-544 — Main's remaining red unit checks: `zod-boundaries` (156 findings), `order-integrity`, `merchant-feed` term 6, `checkout-referrals` AC-20; fix the code each names, or record a check that is wrong as a spec amendment. Not `consent-bootstrap` (awaits the founder's CSP ruling) and not the de/pl legal text (awaits the lawyer)

Row: `TASKS.md` → TASK-544. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-544`; keep it current by editing this file, not the row.

## Binding

The unit checks still red on main after TASK-539: `zod-boundaries` (156 findings: a boundary that reads input without a Zod parse), `order-integrity`, `merchant-feed` term 6, `checkout-referrals` AC-20. For each, read the check and the spec it cites; fix the code, or, if the check is wrong, stop and tell the orchestrator with the spec text (no check is weakened to pass). Out of scope: `consent-bootstrap` (the founder's CSP ruling) and the de/pl legal text banned words (the lawyer). Money and orders: order status only through `orderService.transition`. Work order `.claude/state/wo-1208.md`.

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
