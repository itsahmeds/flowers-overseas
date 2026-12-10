# TASK-637 — Fixtures and snapshots follow the German and Polish translation

Row: `TASKS.md` → TASK-637. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-637`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### I18N-6: tests and fixtures not regenerated after the de/pl machine translation (PR 835)
- Confirmed red on main (run 48558360400): `tests/contract/info-pages-seo-fixtures.test.ts` info-pages-de.json and -pl.json. Reported red by TASK-630 and TASK-631 runs, to confirm on the current main run: `email-buyer` de/pl snapshots, `seed-diff`, `site-footer` de/pl. Also `tests/unit/i18n-check.test.ts`: nine committed-tree cases time out at 5 s because `scripts/i18n-check.ts` now takes about 9 s (same on main and branch); raise those cases' timeout or speed the check, keeping what they prove.
- Regenerate fixtures and snapshots with the repo's own scripts and look at every diff: the change must be the translated text only. `admin-scans` on `src/config/cookies.ts` stays lawyer-held. Visual baselines are not part of this row (one combined refresh after TASK-627 and TASK-628).
- Found by: main CI and the TASK-630/631 fixers.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `tests/contract/fixtures/` and `tests/fixtures/` files the failing tests read, snapshot files of `email-buyer`, `seed-diff`, `site-footer`, `tests/unit/i18n-check.test.ts`, `scripts/i18n-check.ts` (speed only), `docs/tasks/TASK-637.md`, the TASK-637 row.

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
