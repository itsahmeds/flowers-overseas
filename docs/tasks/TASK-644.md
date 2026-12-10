# TASK-644 — Admin source scan exempts the public cookie register

Row: `TASKS.md` → TASK-644. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-644`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SCAN-1: admin-scans red on main since TASK-588: the cookie register names the staff cookie and its /admin path
- `tests/unit/admin-scans.test.ts` cases "names no /admin path in any literal of a public source" and "names the admin cookie in no public source" fail on `src/config/cookies.ts` (`__Secure-fo-admin`, `/admin`). While test-unit is red, build, container and lighthouse skip on every PR. Decision 2026-12-11 (delegated, `docs/decisions/2026-12-11-admin-scans-cookie-register.md`): add the register to the scan's admin-owned list with a comment giving the reason (the cookie notice must list every cookie; a cookie Path is not an href; spec 012 AC-6 is about hrefs). Exempt that one file only, nothing broader; prove the scan still fails on a fixture public file that names `/admin` or `fo-admin`, then CI test-unit green and build, container and lighthouse running on the PR.

Decision docs/decisions/2026-12-11-admin-scans-cookie-register.md. No change to cookie notice text or src/config/cookies.ts.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: tests/unit/admin-scans.test.ts, `docs/tasks/TASK-644.md`, the TASK-644 row.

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

- 2026-12-11: SCAN-1 re-proved on main f48ee588c (2 failed / 58 passed: `src/config/cookies.ts: /admin` and `src/config/cookies.ts`). Exemption added by exact path, one new test; 61/61 green; four mutation runs red; cheap gates green. PR opened; CI next.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

SCAN-1 was real: on main at f48ee588c the AC-6 cases "names no /admin path in any literal of a public source" and "names the admin cookie in no public source" failed on `src/config/cookies.ts`. `tests/unit/admin-scans.test.ts` now lists `src/config/cookies.ts` in the scan's `adminOwned` list with the reason in a comment (the cookie notice lists every cookie; a cookie Path is not an href; spec 012 AC-6 is about hrefs; robots.txt already names `/admin/`). Entries ending in `/` stay prefix matches; every other entry now matches only its exact path, so the exemption covers that one file. One unit test added: "exempts the cookie register by its exact path and still scans the rest of src/config/". It checks that `countries.ts` is still scanned, that `cookies.tsx`, `cookies.ts.bak` and a sibling fixture are not exempt, and that a fixture public file in `src/config/` naming `__Secure-fo-admin` and `/admin` fails both scans. The admin-scans file passes 61/61. Mutation runs, all red: (1) a real file `src/config/zz-admin-fixture.ts` naming both fails both AC-6 cases; (2) removing the exemption fails both cases plus the new test; (3) broadening it to `src/config/` fails the new test; (4) switching to prefix matching fails the new test. `src/config/cookies.ts` and the cookie notice text are unchanged. No local build or Playwright was run; CI is the browser proof. CI results are in the PR.
