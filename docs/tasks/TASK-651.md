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
- 2026-12-11: cheap gates green (typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check, tasks:check all exit 0); PR 875 ready with `ci:full`.
- 2026-12-11: CI run 48689508832 (head 9e85938d6): `test-unit` red in `seed-no-db-seam.test.ts`, which finds the container's build step by the text "docker build" and my scope comment named it. Comment reworded; all 12 unit files that read `ci.yml` green locally (785 tests). `e2e` shard 2 red on FLAKE-1 (`product-card-preview.spec.ts:121`), already red on main.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 875. CI-1 was real on main 09a9d1e33. The `container` scope list (`.github/workflows/ci.yml`, the `scope` step) named `src/lib` and `src/app/api/health` but not `scripts/` (`pnpm build` is `node scripts/build.ts`), `seed/`, `db/` (the Dockerfile copies `db/migrations` and three `scripts/db-*.ts` by name), `content/`, `messages/`, `public/`, `types/`, `tsconfig.json`, `pnpm-workspace.yaml`, `postcss.config.mjs`, or the root `*.ts` files that `next build` type-checks. The list is now the build context minus `.dockerignore` and minus 21 named root entries the build never reads (lint, format and commit tooling, Lighthouse, Renovate, Vercel, prose). Unit tests: 6 new in `tests/unit/ci-workflow.test.ts` ("container job rebuild scope"). Three were red on the old list, and each mutation (drop `scripts`, `db` or the workflow, or move a TypeScript entry to the unread list) turned at least one red. Cost: a pull request that touches `src/` now builds the image too (it skipped before), so the job's §14 A14 spend grows. Docs, specs, tests and tooling-only PRs still skip it. No build, Docker or Playwright ran locally.
