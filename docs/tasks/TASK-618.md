# TASK-618 — Baseline workflow renders e2e screenshot cases; basket, checkout and email baselines

Row: `TASKS.md` → TASK-618. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-618`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### CF-4: basket-gates and checkout-gates have no Linux screenshot baselines, and the baseline workflow cannot make them
- Severity: P2 (CI only)
- Where: `basket-gates` L229 and `checkout-gates` L378 call `toHaveScreenshot` in e2e projects; `.github/workflows/visual-baselines.yml` renders only the visual projects. Also TASK-591's carry-forward: regenerate the `details-emails` visual baselines (TASK-588 changed them).
- Fix: let the baseline workflow render the named e2e projects' screenshot cases too (input or matrix), run it, commit the Linux baselines; both cases green in CI.
- Found by: TASK-606 fixer (PR 803) and TASK-591 fixer (PR 804), carry-forwards.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `.github/workflows/visual-baselines.yml`, the baseline image folders it writes, `tests/e2e/basket-gates*`, `tests/e2e/checkout-gates*`, `docs/tasks/TASK-618.md`, the TASK-618 row.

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

- 2026-12-10: re-proved on main (run 48488418745: `basket-gates:229` and `checkout-gates:378` fail on both e2e projects with "A snapshot doesn't exist at tests/e2e/__screenshots__/<project>/linux/…"; `visual` fails only the 6 `sign-in-express` `details-emails` shots). Workflow extended (`e2e`, `e2e_grep` inputs) and pushed as `f79db1e`, PR 818 draft; dispatched run 48496816143 with both specs and grep `baselines`. Next: review every image, commit.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
