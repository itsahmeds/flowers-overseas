# TASK-620 — Polish label and nav overflow, checkout error summary refresh, baseline runbook

Row: `TASKS.md` → TASK-620. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-620`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### UI-9: Polish layout and checkout error-summary faults seen in the new baselines
- Severity: P2
- Where: pl confirmation label "ODBIORCA" breaks inside the word; at 390 px the pl account nav's "Wyloguj się" runs off the right edge; on the checkout card and details steps the error summary stays after the field is corrected, until the next submit (it should update when the field becomes valid, per the checkout spec's error-summary rule; if the spec says next submit, record that and leave it). Also document the new `e2e` and `e2e_grep` inputs in the visual-baselines runbook.
- Found by: TASK-618 fixer (PR 818), carry-forwards.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the confirmation label, account nav and checkout error-summary components, their tests and baselines, `docs/runbooks/` visual-baselines runbook, `docs/tasks/TASK-620.md`, the TASK-620 row.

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

- 2026-12-10: re-proved on main from the TASK-618 baselines (`checkout-pl-confirmation` shows "ODBIORC / A"; `sign-in-pl-details-emails-mobile` shows "Wyloguj / się" clipped). Tests first in `c9bbf85` (e2e: recap labels one line; new `tests/e2e/account-nav-fit.spec.ts`), red run 48506304536 dispatched on that commit. Fix, runbook §1.2 and §2.1 next; then a baseline run with the fix.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
