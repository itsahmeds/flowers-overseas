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

- 2026-12-10: re-proved on main dcdc43c00 (CI never finished test-unit on main since PR 835, every run cancelled by the next push; contract run 48558360400 red on info-pages de/pl; PR runs 48551875833 and 48553494005 red on email-buyer, seed-diff, site-footer; local run of the six files on main: 42 red). Regenerated with the repo's own mechanisms, fixed the footer case and the i18n-check budgets; six files 264/264 green. PR 850.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #850. All of I18N-6 was real on main dcdc43c00: 42 failing cases in six files (local run; CI agrees for the contract and unit halves it finished). Regenerated, never hand-edited: `WRITE_SEO_FIXTURES=1` rewrote `tests/fixtures/seo/schema/info-pages-{de,pl}.json` (one FAQ question and answer each, now in German and Polish; the clusters fixture was unchanged); `pnpm seed:diff --write` rewrote `seed/snapshot/product_translation.json` (36 rows, 18 de and 18 pl, only `description_md`, `seo_title`, `seo_description`; no row key, name or slug moved); `vitest -u` rewrote the 22 de/pl buyer email snapshots (in each one text node changed, the colophon lead-in "Operated by" became "Betrieben von" or "Operatorem serwisu jest"; every tag is identical). `tests/unit/site-footer.test.tsx` has no snapshot: its colophon case pinned the English lead-in for every locale, so it now pins each locale's own lead-in (a test edit, named as a deviation from "Only touch" in the PR). `tests/unit/i18n-check.test.ts`: the nine committed-tree cases take about 9 s locally and timed out at the 5 s local default (CI already gives the unit project 90 s); each now carries 90 000 ms, the CI budget, so it never undercuts CI; no assertion changed, `scripts/i18n-check.ts` untouched. `sitemap-fixtures` is green on main and was not touched. Still red on main and out of scope: `admin-scans` (2 cases, `src/config/cookies.ts`, lawyer-held per the brief); `post-purchase-block` integration was red on the TASK-631 branch run and is not verified on main (needs Postgres). No local build or browser gate ran: none was needed for fixture and test files.
