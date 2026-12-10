# TASK-606 — Info, footer, consent, schema and single e2e reds triaged and fixed

Row: `TASKS.md` → TASK-606. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-606`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### QA-7: info, footer, consent, schema, tracking robots and other single reds
- Severity: P2
- Where: various (see TASK-578 Result)
- Proof: e2e `info-pages`, `info-pages-crawl`, `footer`, `consent-banner`, `schema`, `head-dash-scan`, `honesty`, `tracking`, `locale-not-found`, `florist-surface`, `basket-gates` and `checkout-gates` (no linux baselines).

For each red test named above (assertions in `docs/tasks/TASK-578.md` `## Result`): decide whether the app is wrong or the test was left behind by a later approved design (cite the `docs/design/` file or spec amendment). Fix the app where the spec and design still want the tested behaviour; update the test only where an approved later change made it stale, and say which in `## Result`. Never weaken an assertion to go green. Do not build or run Playwright locally: prove green with the `qa:sweep` label on your PR (CI run), at most three runs.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the files each QA-7 test's suspect line names, `messages/*.json` (no new copy without the copy rule), the e2e files QA-7 names, linux baselines under `tests/e2e/__screenshots__/` via the refresh job only, `docs/tasks/TASK-606.md`, the TASK-606 row.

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

- 2026-12-10: failure detail read from qa-sweep run 48437008365's job logs. Seven stale tests updated (consent, tracking, info-pages, info-pages-crawl, florist-surface x2, honesty, schema); PR #803 draft. Next: footer and head-dash-scan from the `qa-e2e-1` artifact's JSON report.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
