# TASK-629 — Florist can say it cannot deliver an order

Row: `TASKS.md` → TASK-629. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-629`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### BUILD-3: florist "I cannot deliver this order" (spec 011 -10h, spec 002 -10i row 41; boards of PR 836)
- New transition row 41 through `orderService.transition` only, versioned migration with its rollback, widened `withdrawn_reason` check; florist inbox action, reason list, confirm and the thank-you line per `florist-inbox-desktop`/`-mobile`; ops alert. New copy `floristInbox.cannotDeliver.*` approved (delegated). Illegal transitions and a replayed submit must be refused (breaker cases in the self-review).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the order transition table and its migration + rollback, `src/modules/orders/service/`, the florist inbox action and UI, the ops alert, their message keys and meta, their tests, `docs/tasks/TASK-629.md`, the TASK-629 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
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
