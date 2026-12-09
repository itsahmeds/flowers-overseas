# TASK-572 — Orchestrator copy records owed from TASK-570: three en keys from TASK-559 (`infoPages.company.register`, `infoPages.legal.representativeEu`, `infoPages.legal.representativeUk`) and the en-gb `occasion:apology` row re-pinned to the current en source so `body-dash-scan` passes; approval script inserts in ledger order

Row: `TASKS.md` → TASK-572. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-572`; keep it current by editing this file, not the row.

## Binding

Decision (orchestrator, 2026-12-09, under the founder's blanket approval of 2026-10-31; the founder did not read these texts): approved en `infoPages.company.register` = "Register: {registryName}", `infoPages.legal.representativeEu` = "Our representative in the European Union", `infoPages.legal.representativeUk` = "Our representative in the United Kingdom"; and the reviewed en-gb `occasion:apology` row (text starting "When you are apologising, quiet beats grand") stays approved against the current en source after TASK-269. Write `.claude/state/record-approval-572.py` in the shape of `record-approval-550.py`: refuse any key whose text on disk differs from the quoted text; attesterName/reviewedBy in clause 2's form naming record-approval-572.py; for the apology row update only `sourceHash` (to what `body-dash-scan` and the seed check expect) and `reviewedBy`, leaving the text. Insert ledger rows in the order `scripts/attestations-import.ts` exports (never a plain append), so `tests/integration/seed-insert-only.test.ts` AC-13 stays green; then `pnpm review:index` and prettier. Prove: body-dash-scan, i18n-messages-schema and seed-insert-only green; the three keys leave `AWAITING_FOUNDER_REVIEW`. Change no copy text. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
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

- 2026-12-09: `.claude/state/record-approval-572.py` (main checkout, uncommitted folder) ran from the worktree root: 3 en `import` rows inserted in `readImportedLedger` order, en-gb `occasion:apology` `sourceHash` re-pinned to 6068e8ab… and `reviewedBy` re-recorded; `review:index` + prettier; the three keys left `AWAITING_FOUNDER_REVIEW`. Gates green, PR #740 ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #740. `.claude/state/record-approval-572.py` (main checkout) recorded the orchestrator's delegated approval of 2026-12-09: 3 en `import` ledger rows (`infoPages.company.register`, `infoPages.legal.representativeEu`, `infoPages.legal.representativeUk`) inserted in `readImportedLedger` order, `file-review.generated.json` regenerated; en-gb `occasion:apology` `sourceHash` re-pinned to the en row's 6068e8ab… with `reviewedBy` naming record-approval-572.py, text unchanged. Tests: unit `body-dash-scan` (54 with i18n-messages-schema) red on main, green after; `i18n-messages-schema` queue lost the three keys (red before that edit, green after); integration `seed-insert-only` 5/5 green on a scratch PG16, AC-13 red when the rows are appended instead. Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check all exit 0. No build run. No carry-forwards.
