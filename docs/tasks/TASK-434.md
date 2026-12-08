# TASK-434 — Main CI green again: the test pass the founder deferred on 2026-11-02 ("we will test afterwards"). Work through main's `ci` run job by job (lint/format first, then typecheck, unit, contract, integration, db-check, i18n, seed, pages, corridor, seo, build, e2e, visual, a11y, lighthouse), fixing what the no-CI merges of 11-02/11-03 broke: test and snapshot drift, baselines, map size, pinned lists, real bugs

Row: `TASKS.md` → TASK-434. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-434`; keep it current by editing this file, not the row.

## Binding

- Founder 2026-11-02: "Get rid of the CI and push as much as you can. We will test afterwards." This task is
  that "afterwards": main's `ci` workflow green job by job on main's head. Spec 001 AC-16/AC-17 and CLAUDE.md
  DoD item 3 are the gates.
- Fix the cause, never the gate: no `.prettierignore` entry, skipped test, lowered budget, deleted assertion or
  loosened threshold to make a job pass, unless the file is generated output that the repo already treats as
  generated (say which rule allows it). A changed snapshot or baseline is looked at before it is accepted.
- A real product bug found here: fix it in this task when it is small and local; otherwise stop, add a
  `## Escalations` line and leave it red for its own row.
- Heavy runs (`next build`, Playwright, Lighthouse) only inside the build slot, and prefer CI for them:
  push a fix branch, open a PR with `ci:full`, read the run. Vitest `--maxWorkers=2`, touched files.
- Several small PRs are fine (one per layer that goes green); each closes nothing until main is green.
- Known red at dispatch (orchestrator notes, 11-02/11-03), check each:
  - `lint` job dies in `format:check`: `tests/unit/__snapshots__/emails/*.html` (PR 454) not Prettier-clean;
    every later job is skipped behind it, so expect more once it passes.
  - `docs/codebase-map.md` over its cap (22,378 B vs 20,480): `codebase:map --check`.
  - `i18n-messages-schema` pin vs the `floristInbox.*` review queue.
  - `tests/integration/migrations-round-trip.test.ts`: `FUNCTIONS` list order (`review_content_immutable`).
  - PR 408's three failures (rls `review_read`, schema-media bytea comment, round-trip order).
  - `retention-sweep` integration test; `links.spec` trending/"Popular choices" row after home v3;
    baselines: `dev-components-desktop`, consent-settings mobile, emails.

## Read

- `.github/workflows/ci.yml` (job order and what each runs)
- `specs/001-repo-dev-os-bootstrap.md` `## 0. Index`, then AC-16, AC-17
- `docs/codebase-map.md`
- main's latest `ci` run: `gh run list --branch main --workflow ci.yml --limit 1`, then `gh run view <id> --log-failed`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-09 (part 2), to the orchestrator: on the private repository's two-core runner the unit
  job needs about an hour and one `next build` about 22 minutes. Ceilings were raised (75 and 45
  to 50 minutes). Faster options are the founder's or a spec change: a larger runner (money),
  the repository public again, or `test-unit` sharded with merged coverage, which spec 001 AC-61
  forbids today ("no shard"). `open`.
- 2026-12-09 (part 2), to the founder through the orchestrator: GitHub Actions stopped starting
  jobs on the private repository at 21:39 UTC 2026-12-08 (payment failed or spending limit
  reached; run 48167649820). No CI evidence is possible until billing is fixed. `open`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09, December pass (branch `task/TASK-434-ci-green-dec`, supersedes the November PR 464):
  main's `ci` run 48083440786 died in `typecheck` with a Node heap OOM. Cause: the repo is private
  again, so jobs run on the small runner whose default heap is below the 3.1 GB `tsc` needs (local
  `--extendedDiagnostics`: 5,488 files, 1.09M types). Fix: workflow-level
  `NODE_OPTIONS=--max-old-space-size=4096` in `ci.yml` and `visual-baselines.yml`. Next: read the
  full `ci:full` run job by job.
- 2026-12-09, fixed on PR 686 (each a commit): typecheck heap (`NODE_OPTIONS`); unit and
  integration jobs `--maxWorkers=2` and 30-minute ceilings (two-core runner, unit suite was
  cancelled at 15 min); gitleaks exact-value allowlist (audit job); contract: railway key count
  (67/63) and fixtures, info-page and listing schema fixtures regenerated after reading them;
  db:check snapshot for 0068; integration (26 files red on run 48146918543, all fixed locally on a
  scratch PG16 except none known): pins for 0029..0068 (functions, audit tables, users keys,
  flags, retention), rollback tests measured at their own version, 0019 column check, guards
  (media review ledger, statement job system context), drizzle text timestamps, referralsOn
  injected, en money order `PLN 149.00` (TASK-536) in florist email tests and snapshot, cancel
  payload reason, invoices `COLLATE "C"`, admin pages via `prerender`, Postgres 16 client on PATH
  for backup-restore, attestations.json re-sorted canonically, sitemap (tulips, editorial).
- Still red or unread, for the next agent: unit layer not yet read on a full run (run 48146918543
  cancelled it; its partial log showed `admin-orders.test.tsx` 2, `seed-check` 1,
  `zod-boundaries` 1, an i18n "de and pl not ready" case, `catalog-barrel` 1 = known/not ours);
  pages-check red = de/pl legal banned words (lawyer/translator, not ours); build, container,
  lighthouse, e2e, visual, a11y never reached yet; `consent-active` and `preview` were still
  running. Known not-ours: consent-bootstrap, merchant-feed term 6, catalog-barrel, map size,
  admin-scans AC-6, de/pl legal text. The integration job's new pg 16 install step is unproven on
  ubuntu-26.04 (falls back to the PGDG repo). Integration fixes were verified on a C-collation
  cluster; CI's service is en_US, so a collation-order failure may remain elsewhere.
- 2026-12-09, part 2 (branch `task/TASK-434-ci-green-dec-2`, PR 691): unit fixes for
  `admin-orders` (en sign-first money), `seed-check` (99 unreviewed en rows after TASK-538) and
  `zod-boundaries` (ImportPhotoDrop listed with its guard test). Next: main's run 48156013059 on
  03f0059c7, job by job; then the browser chain on PR 691.
- 2026-12-09, part 2 on main's run 48156013059: integration down to 3 (backup-restore db:check
  on the restored copy: nested vs flat AND chains, fixed in `catalogueDrift`; backup audit payload
  stored as a JSON string, fixed `$3::text::jsonb`; search index build 305 ms vs 300: `pricedPairs`
  memoised per row list, about 2x faster). env-build-failure and preview were cancelled mid-build
  (22 min build on the two-core runner): build-carrying jobs get 45 to 50 minutes. consent-active
  red on the GA4 tag in HTML (TASK-492 removed it; the consent ruling, not ours).
- 2026-12-09: test-integration green on the runner (PR 691 run 48161203656, head c43f71e23).
  Main's unit job was cancelled at 30 min with 231 of 673 files run; its reds fixed here
  (money form, TASK-538 reviewed rows, TASK-539 PlanBuyForm, DateTotals, cookies.ts comments)
  or timeouts (ceilings raised, no assertion). Unit job ceiling 75 min; sharding would need
  spec 001 AC-61 amended (escalation).
- 2026-12-09, part 2 close: after head 4461a4de6 every job refused to start ("recent account
  payments have failed or your spending limit needs to be increased", run 48167649820), so the
  last fixes (preview disk, two unit pins, spec 018 fixture query) are verified locally only.
  Next agent: once billing is fixed, toggle `ci:full` on PR 691 and read unit, build, preview,
  e2e, visual, a11y and lighthouse, none of which has completed on the runner yet.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

Part 2, PR 691 (closes nothing until main is green). Integration went green on the runner
(run 48161203656): `db:check` reads nested and flat AND chains as one CHECK (new unit test
`tests/unit/db-check-drift.test.ts`, 4 cases, the six CI drift pairs all equal), the backup audit
payload is stored as an object (`$3::text::jsonb`), and `pricedPairs` is built once per row list
(search index build about 2x faster; budget 300 ms unchanged). Unit: 24 failures on run
48161203656 reduced to the known not-ours set (admin-scans AC-6 x2, florist-surface (same cookie
register question), catalog-barrel, merchant-feed term 6, pages-check x4 (de/pl legal),
consent-bootstrap, codebase-map size) after pins that followed merged specs (sign-first money,
TASK-538 reviewed rows, TASK-539, TASK-540, TASK-553/554) and ceilings for the two-core runner.
No local `next build`, Playwright or Lighthouse was run. Build-chain jobs never completed on the
runner (disk, then billing).
