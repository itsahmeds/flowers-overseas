# TASK-638 — Browser tests green after the two-row header; phone chips 44 px

Row: `TASKS.md` → TASK-638. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-638`; keep it current by editing this file, not the row.

## Binding

- Overnight sweep 2026-12-10, findings E2E-1 and UI-10 (`.claude/state/sweep-1210/qa.md`).
- Fix every browser test red on main's current base (after PRs 839, 847, 850) that no open task owns:
  product page tests belong to TASK-627, florist tests to TASK-629; pure screenshot diffs go to the
  combined baseline refresh; `cloudflare-edge` (staging) is reported, not fixed.
- Fix the page when it is wrong against its spec and boards; change a test only when an approved
  amendment or board changed what it should expect, and cite it in `## Self-review`.
- Spec 004 §5.3 tap targets: the phone hub chips and the country-selector chips are 44 px tall, with
  tokens; spec 043 and spec 004 first-screen bounds still hold.

## Read

- `.claude/state/sweep-1210/qa.md` (E2E-1, UI-10)
- `specs/004-design-system-layout.md` §5.3, `specs/043-site-clarity.md` first-screen bounds
- `docs/codebase-map.md`, then the ui and home areas

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- 2026-12-10: worktree `../fo-wt-638`, row in_progress; draft PR opened to get a CI run on the current base.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
