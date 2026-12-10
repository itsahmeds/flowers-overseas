# TASK-603 — Listing and shop page e2e reds triaged and fixed

Row: `TASKS.md` → TASK-603. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-603`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-4: listing and shop page suites red (page=2 answers 404, grid count, first screen)
- Severity: P2
- Where: `src/modules/ui/shop/*`, the listing route
- Owning spec: 008
- Proof: e2e `country-category`, `country-shop`, `listing-first-screen`, `listing-params`, `listing-depth4-params`, `listing-gates`, `frame-laptop-band`, `pdp-reachability`, `links`; a11y `country-category.spec.ts:67`.

For each red test named above (assertions in `docs/tasks/TASK-578.md` `## Result`): decide whether the app is wrong or the test was left behind by a later approved design (cite the `docs/design/` file or spec amendment). Fix the app where the spec and design still want the tested behaviour; update the test only where an approved later change made it stale, and say which in `## Result`. Never weaken an assertion to go green. Do not build or run Playwright locally: prove green with the `qa:sweep` label on your PR (CI run), at most three runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/shop/**`, the listing routes under `src/app/[locale]/**`, the e2e and a11y files QA-4 names, `docs/tasks/TASK-603.md`, the TASK-603 row.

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

- 2026-12-10: triaged every QA-4 red against spec 008 and the boards. Most are stale tests (24 per page, A-founder-2026-10-24a; hub products-first head, AC-89; TASK-536 deleted `shop.root.demoNotice`; TASK-406 margin sentence; spec 018 "Track an order"; the PDP's chooser link). Root cause of the pseudo-locale `?page=2` 404 found outside the Only-touch list (build wrapper's existence manifest). Tests updated; next: draft PR, `qa:sweep` run, read the QA-4 files.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
