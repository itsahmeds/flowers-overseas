# TASK-641 — Integration suite green on the CI runner: slow cases fit their walk

Row: `TASKS.md` → TASK-641. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-641`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### INT-2: `post-purchase-block` AC-39 times out at 5 s on the CI runner (main red)
- Main run 48600054173 (f430029ad): `tests/integration/post-purchase-block.test.ts:556` "AC-39: the marker fixture over every status" fails with "Test timed out in 5000ms". It walks every order status in one rolled-back transaction, so it is slow, not wrong. Give that case a timeout that fits the walk (as TASK-637 did for i18n-check), or make the walk cheaper, keeping what it proves; show it green on two CI runs. Same slow-runner class as the 48581128870 flakes (order-reference duplicate role in 0018, two timeouts): check whether those still fail and fix them in the same row if they do.
- Found by: TASK-636 part 2 report, checked by the orchestrator on main's run.

Tests only unless a case proves a real fault; a real fault becomes a finding, not a quiet fix.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/integration/*.test.ts, vitest integration config, `docs/tasks/TASK-641.md`, the TASK-641 row.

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

- 2026-12-10: re-proved on main's CI: AC-39 timed out at 5 s on main runs 48600054173 and 48610196228 (5030, 5039 ms) and on 48581128870 (5007 ms); green runs take 3.5 to 4.0 s. Over the integration logs of 7 recent runs, only two default-timeout cases cross 5 s: AC-39 and search-timing's p95 case (5268 ms red on 48581128870 with p95 20.07 ms; 4956 ms green). Both got a per-case timeout with its reason; next is CI on the head, twice.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
