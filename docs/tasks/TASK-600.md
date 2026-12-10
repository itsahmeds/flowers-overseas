# TASK-600 — Checkout step 1 refuses a past delivery date

Row: `TASKS.md` → TASK-600. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-600`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-1: checkout step 1 saves a past delivery date
- Severity: P1
- Persona: buyer
- Where: `src/modules/checkout/steps.ts` (recipient step, about L553-581)
- Owning spec: 010 AC-19
- What happens: posting yesterday's date for step 1 moves on to the card step; only plans are checked by `planDateRefusal`, no `dateRefusalReason`/`lineDateStatus` check runs on the posted `deliveryDate`.
- Proof: `tests/e2e/qa/buyer-edges.spec.ts:71` expected `recipient`, received `card`.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/checkout/**`, `tests/unit/checkout/**`, `tests/integration/checkout/**`, `docs/tasks/TASK-600.md`, the TASK-600 row.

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
