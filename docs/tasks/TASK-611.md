# TASK-611 — Admin order page unit tests mock the paid amounts query

Row: `TASKS.md` → TASK-611. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-611`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### UNIT-1: four admin order-page unit tests fail on main since PR 764
- Severity: P2
- Where: `tests/unit/admin-orders.test.tsx` (4 tests: recipient for ops, finance sentence, lines/VAT/totals, live order with no payment)
- What happens: TASK-580 (PR 764) made the admin order page read `linePaidAmounts`; the test's module mock does not provide it, so the page throws without a database.
- Fix: mock `linePaidAmounts` in the test the way the other order queries are mocked, with values that keep each assertion's one value; do not change the page unless it is wrong.
- Found by: TASK-610 fixer, carry-forward; reproduced on main by the orchestrator.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `tests/unit/admin-orders.test.tsx`, `tests/unit/support/**` (new helpers only), `docs/tasks/TASK-611.md`, the TASK-611 row.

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

- 2026-12-10: reproduced (4 red on main 796d1cc36), mock and paid-amount test added, 252 green; PR #795.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

Finding UNIT-1 was real: on main 796d1cc36 the four detail tests failed with a `ZodError` from
`src/lib/env.client.ts`, reached because the `@/modules/orders` mock had no `linePaidAmounts`. PR
[#795](https://github.com/itsahmeds/flowers-overseas/pull/795) changes only
`tests/unit/admin-orders.test.tsx`: `linePaidAmounts` is mocked beside the other order queries
(the fixture's lines, no code, so paid = price), `orderRefunds` and payments' `adminRefundDeps`
read per-test state with the old defaults, and one new unit test shows the partial refund's
"Add-on missing · Vase" chip at the paid PLN 30.00, not the PLN 35.00 list price (red when
`actions-data.ts` is mutated to the list price). Unit: 252 passed in the file (was 247 passed, 4
failed). The page was right and is unchanged. No carry-forwards.
