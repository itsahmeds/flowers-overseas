# TASK-651 — Container job rebuilds the image when build scripts change

Row: `TASKS.md` → TASK-651. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-651`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### CI-1: the `container` job's path list omits `scripts/`
- `pnpm build` runs `scripts/*` inside `docker build`, but the job rebuilds the image only when a listed path changes, so a PR touching only build scripts can pass `container` without building. Add `scripts/` (and anything else `pnpm build` reads) to the list. Found by: TASK-647 (PR 873).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: .github/workflows/ci.yml container path list, tests/unit/ci-workflow.test.ts, `docs/tasks/TASK-651.md`, the TASK-651 row.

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

- 2026-12-11: re-proved CI-1 on main 09a9d1e33 (the scope list had no `scripts`, `seed`, `db`, `content`, `messages`, `public`, `types`, root `*.ts` or `tsconfig.json`); six tests in `tests/unit/ci-workflow.test.ts` red (3 failed), path list widened to the whole read build context, green. Next: gates, PR, CI.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
