# TASK-303 — Spec 012b slice B translations queue

Row: `TASKS.md` → TASK-303. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34).

## Binding

Spec 012b §12 slice B task 11. Founder approval 2026-10-20, "all defaults, keep going" (every §13 default; Q16: C2 yes, C1 in part, C3 no).
- **ACs owned:** AC-33; test T-33.
- **Slice B: not dispatchable before the first real order** (spec 012b §13 Q15, founder default). Listed so every AC of spec 012b has an owner; the orchestrator re-reads the spec and refreshes this brief before dispatch.
- **Review class: keeps the breaker** (CLAUDE.md DoD 4): review authority, indexability, dates or VAT.
- New admin strings go in `messages/admin/en.json` only (the `admin` surface does not count toward spec 003 A17's share) and ship `reviewed: false`; the 012b artboards' `[slot]`s are proposed wording the founder approves as one batch. No public catalogue or meta file changes (AC-27).
- Migrations are numbered at implementation after the last one merged, each with a `.down.sql` the round-trip test runs (§12). Integration tests run on a throwaway local Postgres 16 only, never `.env.local`'s `DATABASE_URL` (Neon production).

## Read

- `specs/012b-cms.md`: `## 0. Index`, then §2, §5 and §9/§10 for the ACs below, and §14
- `docs/codebase-map.md`

## Carry-forwards

One dated bullet per `/review`, newest last.

- 2026-12-01 (implementer of PR #580): not built; the session's budget went to TASK-302's cutover.
  Start from TASK-302's brief: the ledger already holds `message`, `corridor_file` and
  `info_page_file` subjects, `getFileReviewIndex().state()` gives reviewed, stale, edited and
  imported-not-re-read per subject, and `attest()` needs a file-subject path that takes the hash the
  deployment serves (the database cannot hash repository text).
- 2026-12-01 (implementer of PR #586, self-review): left for later tasks, none of them in AC-33's text:
  (a) **glossary terms highlighted** (§2.9 prose): the glossaries are markdown under
  `content/i18n/` with no machine-readable term list and are not in the bundle; needs a generated
  term index first. (b) **database text editable in place** (§2.9 prose): the only database subjects
  are product copy (edited and approved in the product editor, slice A) and category, add-on and
  occasion copy, whose subjects arrive with AC-37's task; the queue lists repository subjects only.
  (c) **T-33 is specified as e2e**; it is covered by unit (`tests/unit/translation-queue.test.ts`)
  and integration (`tests/integration/translations-queue.test.ts`, real `withAdminContext` and
  `attest()` on PG16). No admin e2e harness with a signed-in database session exists to run it in.
  (d) Admin strings (`messages/admin/**`) are not listed: they sit outside every public share (spec
  003 A17) and ship unreviewed by the founder's rule. (e) The founder holds `en` and `en-gb`; to
  approve `de` and `pl` they need `pnpm admin:grant --email <address> --locale de` / `pl`.
- 2026-12-01 (board fixes, branch `task/TASK-303-board-fixes`): align `/admin/translations` with the
  boards drawn after PR #586 (`docs/design/wireframes/admin-translations-*`, "Implementation
  differs" 1, 2, 3 and 6): scrolling text boxes focusable and labelled, the key once as the card's
  heading, "Imported, not re-read" in the warn tone, "Machine draft" in the plain tone. Differs 4
  (glossary marks) and 5 (database text in place) stay open as carry-forwards (a) and (b): AC-33's
  text names neither.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- 2026-12-01, recorded by the implementer, not blocking: the spec's `admin-translations` and
  `admin-translation-review` artboards (§5.3) are **not drawn** in `docs/design/`, and CLAUDE.md
  says no page is built from a description alone. Under the founder's blanket approval and the
  dispatch ("work alone, never ask"), the page was built from the v2 admin system of
  `admin-media-review` and `admin-reviews` (tabs, chips, cards, pager). `open`: the designer draws
  the two artboards and the page is aligned to them in a follow-up row.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: started on branch `task/TASK-302-cms-slice-b` (one feature PR for TASK-302 and TASK-303); TASK-302 first.
- 2026-12-01: own branch `task/TASK-303-translations-queue`, PR #586. Queue (pure `src/modules/i18n/translation-queue.ts`, reads and command `src/modules/admin/translations.ts`), page and action under `src/app/admin/(signed-in)/translations/`, nav entry, admin copy, `attest()` repository path (`repositoryText` lookup), `pnpm i18n:requests`. **No migration** (0060 was offered after the renumbering; not needed).

- 2026-12-01: board fixes on `task/TASK-303-board-fixes`, PR #593: text boxes are labelled keyboard stops, key once as the card's `h3`, chip tones as drawn; new test `tests/unit/admin-translations-page.test.tsx`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #586. `/admin/translations` lists, per language (en, en-gb, de, pl) and kind (UI strings,
corridor guides, info and legal pages), every subject that is unreviewed, stale (English changed),
change-requested or imported-not-re-read, source beside draft, machine drafts marked, 25 per page,
with Approve and Request change (note required, suggested text optional) for a reviewer holding the
language. Decisions go through `attest()`, which now hashes a repository subject from the text the
deployment serves (`fileTextHash`) and refuses a text changed since it was read (`stale_hash`) or
no longer served (`unknown_subject`); the row is audited by `0044`'s trigger. An approval reaches
pages at the next build (`review_file_heads()`, 0057), and the page says so. `pnpm i18n:requests`
prints open requests (still on the requested text) and counts applied ones. Tests: unit
`tests/unit/translation-queue.test.ts` (26, with the admin copy formatting), integration `tests/integration/translations-queue.test.ts`
(6, PG16) plus `review-ledger` and `review-file-heads` re-run green; 8 mutations each turned a test
red. The i18n barrel pins the seven new functions (`tests/unit/i18n-barrel.test.ts`). The clean-env build ran in the build slot. No migration, no new dependency. Carry-forwards above.

PR #593 (board fixes): `/admin/translations` matches `admin-translations-*` (differs 1, 2, 3, 6); unit `tests/unit/admin-translations-page.test.tsx` (3); differs 4 and 5 stay carry-forwards (a) and (b). No build: no client bundle change.
