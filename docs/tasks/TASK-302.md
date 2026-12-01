# TASK-302 — Spec 012b slice B file-review import and cutover

Row: `TASKS.md` → TASK-302. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 012b §12 slice B task 10. Founder approval 2026-10-20, "all defaults, keep going" (every §13 default; Q16: C2 yes, C1 in part, C3 no).
- **ACs owned:** AC-30, AC-31, AC-32; tests T-30 to T-32.
- **Slice B: not dispatchable before the first real order** (spec 012b §13 Q15, founder default). Listed so every AC of spec 012b has an owner; the orchestrator re-reads the spec and refreshes this brief before dispatch.
- **Review class: keeps the breaker** (CLAUDE.md DoD 4): review authority, indexability, dates or VAT.
- New admin strings go in `messages/admin/en.json` only (the `admin` surface does not count toward spec 003 A17's share) and ship `reviewed: false`; the 012b artboards' `[slot]`s are proposed wording the founder approves as one batch. No public catalogue or meta file changes (AC-27).
- Migrations are numbered at implementation after the last one merged, each with a `.down.sql` the round-trip test runs (§12). Integration tests run on a throwaway local Postgres 16 only, never `.env.local`'s `DATABASE_URL` (Neon production).

## Read

- `specs/012b-cms.md`: `## 0. Index`, then §2, §5 and §9/§10 for the ACs below, and §14
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-01 (implementer, PR #580): **AC-31's `seed/data/copy/**` clause is not built.** The 38
  category and occasion copy approvals still live in `seed/data/copy/en*/categories.json` and
  `occasions.json`, and `seed:check` still accepts the fields. Moving them needs slice B migration 4
  (`review_attestation_files`: the guard on `category_translation`, `occasion_translation`,
  `addon_translation`) and those subjects' database hash, which belong with AC-37's task; the import
  (`attestations:import`) and the parity proof extend to them by adding a planner beside
  `scripts/attestations-files.ts`.
- 2026-12-01 (implementer): `attest()`'s admin channel answers `unknown_subject` for a `message`,
  `corridor_file` or `info_page_file` subject, because the database cannot hash repository text.
  TASK-303's queue must pass the hash the deployment serves (the index's `fileTextHash`) through a
  file-subject path of `attest()`.
- 2026-12-01 (implementer): `pages:check` reports 9 `banned-words` problems in
  `content/legal/pl/privacy.md` and `content/legal/de/cancellation.md`; they are on main already and
  untouched here (this PR removed only the `reviewed` line from those files).

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-01, to the orchestrator: after this PR the `record-approval-*.py` scripts cannot record an
  approval (the `reviewed` fields are refused) and the admin queue (TASK-303) is not built yet. Until
  it is, is a delegated approval recorded as an `import`-channel row appended to
  `seed/data/attestations.json` (then `pnpm review:index`, and `db:seed --insert-only` in each
  database), or does this PR wait for TASK-303? **Answered by the orchestrator, 2026-12-01: merge
  now; until TASK-303 lands, a delegated approval is an import row in `seed/data/attestations.json`
  plus `pnpm review:index`.**

**Procedure until TASK-303:** to record a delegated approval, append an `import` row (subject kind,
key or repo path, locale, `fileTextHash` of the exact text, source hash, `approved`, name, time) to
`seed/data/attestations.json`, then run `pnpm review:index`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: started on branch `task/TASK-302-cms-slice-b` (one feature PR for TASK-302 and TASK-303); TASK-302 first.
- 2026-12-01: file subjects in the ledger, `attestations:import --only=files` with its parity proof (empty on the real tree), migration 0057 `review_file_heads()`, `pnpm review:index` and the build step; the import ran on a scratch PG16 and wrote 1364 rows (1348 strings, 14 guides, 2 pages) into `seed/data/attestations.json`; 67 files lost their review fields.
- 2026-12-01: the build step falls back to the committed ledger file when `review_file_heads()` is missing (SQLSTATE 42883: Railway migrates after the build); any other read error fails the build.
- 2026-12-01: runtime cut over (review.ts, the corridor and info loaders, i18n:check, i18n:draft, pages:check, corridor:check); tests moved to the ledger (`tests/unit/support/approval.ts`, `fixture-review.ts`, `review-index-mock.ts`); no unit failure beyond main's own over the 112 affected files. TASK-303 not started.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #580. Review authority for UI strings, corridor guides and info and legal pages moved to the
review ledger: 1364 recorded approvals imported verbatim (`channel = 'import'`), the parity proof
empty (every rendered subject reviewed after exactly as before, so the indexable set and the
sitemap `lastmod` are unchanged), the files stripped, and the three gates refusing the fields by
name. The render path reads `src/modules/i18n/file-review.generated.json`, rebuilt from the
database by `pnpm build` where it reads one (migration 0057). Tests: unit
`tests/unit/file-review-cutover.test.ts` (T-30, T-31, T-32, 17 tests), integration
`tests/integration/review-file-heads.test.ts` (2) and the round-trip list; about 40 existing unit
files moved from manifest flags to the ledger. The clean-env build ran in the build slot (the
CLAUDE.md build check of the work order). Handed on: the seed copy clause of AC-31 and the admin
attest path for file subjects (carry-forwards above), TASK-303 whole.
