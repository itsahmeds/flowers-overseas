# TASK-604 — Header, phone chrome, menu and search e2e reds triaged and fixed

Row: `TASKS.md` → TASK-604. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-604`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-5: header, phone chrome, mega menu, search and country chooser suites red
- Severity: P2
- Where: `src/modules/ui/layout/*`, `src/modules/ui/shop/CountryPicker.tsx`
- Owning spec: 004
- Proof: e2e `header`, `header-in-context`, `phone-chrome`, `mega-menu`, `search-everywhere`, `text-fit`, `country-chooser`.

For each red test named above (assertions in `docs/tasks/TASK-578.md` `## Result`): decide whether the app is wrong or the test was left behind by a later approved design (cite the `docs/design/` file or spec amendment). Fix the app where the spec and design still want the tested behaviour; update the test only where an approved later change made it stale, and say which in `## Result`. Never weaken an assertion to go green. Do not build or run Playwright locally: prove green with the `qa:sweep` label on your PR (CI run), at most three runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/layout/**`, `src/modules/ui/shop/CountryPicker.tsx`, `src/modules/ui/primitives/**`, the e2e files QA-5 names, `tests/support/text-fit.ts`, `docs/tasks/TASK-604.md`, the TASK-604 row.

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

- 2026-12-10 08:30: re-read the sweep run 48437008365's logs per test; PR 775's diff touched only `tests/a11y/header.spec.ts` (green since) and no e2e suite of QA-5. Stale cases updated in header, phone-chrome, mega-menu, search-everywhere and country-chooser (PR 799, draft). Next: header-in-context and the last two from the run's artifacts, then CI with `qa:sweep`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
