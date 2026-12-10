# TASK-622 — Admin path out of the public CSP module

Row: `TASKS.md` → TASK-622. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-622`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SEC-6b: the enforced-CSP change names `/admin` in a public source
- Severity: P2 (spec 012 AC-6: admin is never discoverable from public code)
- Where: `src/lib/checkout-csp.ts:167` `const ADMIN_BASE_PATH = "/admin"` (TASK-591, PR 804). `tests/unit/admin-scans.test.ts` AC-6 "names no /admin path in any literal of a public source" now lists it (beside the lawyer-held `src/config/cookies.ts`).
- Fix: take the admin path from an admin-owned module the scan already accepts (the way `src/proxy.ts` routes admin), or move the surface matcher for admin there; keep the enforced policy on `/admin/**` exactly as PR 804 made it (its csp unit tests stay green). The scan's list then holds only `src/config/cookies.ts`.
- Found by: TASK-616 fixer reading CI run 48512893119.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/lib/checkout-csp.ts`, the admin-owned module that supplies the path, `src/proxy.ts` if the matcher moves, `tests/unit/csp.test.ts`, `tests/unit/checkout-csp.test.ts`, `docs/tasks/TASK-622.md`, the TASK-622 row.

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
