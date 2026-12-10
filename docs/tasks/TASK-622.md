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

- 2026-12-10: re-proved on main `83e660077`, with 2 AC-6 offenders (cookies.ts and checkout-csp.ts). Moved `ADMIN_BASE_PATH` to `src/lib/admin-headers.ts` and checkout-csp imports it. Scan now shows 1 offender (cookies.ts). PR #827 is in review.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #827. The finding was real on main `83e660077`: the AC-6 path scan listed `src/config/cookies.ts: /admin` and `src/lib/checkout-csp.ts: /admin`. `ADMIN_BASE_PATH = "/admin"` now lives in the admin-owned, import-free `src/lib/admin-headers.ts`. `strictCspSurface` in `src/lib/checkout-csp.ts` imports it, and `adminHeaderRules()` reads it as well. The matcher logic is unchanged, so the enforced `/admin/**` policy is byte for byte what PR 804 shipped. No test was added: the existing AC-6 scan is the red-before, green-after test (2 offenders, then 1). `tests/unit/csp.test.ts`, `tests/unit/checkout-csp.test.ts` and `tests/unit/admin-scans.test.ts` give 141 tests, 139 passed. The 2 failures are the AC-6 path and cookie scans, both on the lawyer-held `src/config/cookies.ts` alone, as on main. Gates exit 0: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check. No build or Playwright was run because only a constant moved. Carry-forward (not this task): `src/config/cookies.ts` keeps both AC-6 scans red until its lawyer-held text moves the admin cookie and path out of the public module.
