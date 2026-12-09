# TASK-571 — Main integration and contract reds from run 48226293873: invoices AC-20 refusal shape, schema-notifications-ops flag count 85 vs 84, seed-insert-only attestations ledger, info-pages schema fixtures stale in four locales

Row: `TASKS.md` → TASK-571. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-571`; keep it current by editing this file, not the row.

## Binding

Make the three integration tests and the info-pages contract fixtures in the row pass on main. Read each failure with `gh run view 48226293873 --log-failed` (save it in your scratchpad, grep it; never print it whole). For each: find the merge that caused it (`git log -S`), decide whether the code or the expectation is wrong against the spec, fix it, and show the test red before and green after. Never weaken an assertion to pass; never touch catalog-barrel, admin-scans, codebase-map size or legal markdown. A copy key that is missing in en is restored from the merge that removed or renamed it, never invented. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From TASK-571 (2026-12-09):** the orchestrator's `record-approval-*.py` scripts append rows to the end of `seed/data/attestations.json`; three merges did (TASK-406 #705, TASK-269 #707, TASK-324 #709) and broke spec 012b AC-13's integration test. The scripts should write the file through the ledger's order (`formatAttestationsFile` over rows sorted as `readImportedLedger` sorts), or a cheap unit check should hold the file's order, so the next approval does not go red only in the integration job. Not done here: the scripts are outside this task's scope and `tests/unit` is TASK-570's.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-09: info-pages fixtures regenerated (TASK-559's registered company in `Organization`); invoices AC-20, flag count and attestations order fixed; the three integration files green on a scratch Postgres 16.16 (23/23), the contract file 9/9. Next: gates, PR ready.

## Result

PR #737 fixes four reds of run 48226293873 on main; no application code changed, each cause is a merged change the tests or data had not followed. (1) `tests/integration/invoices.test.ts` AC-20: the `INVOICE_ISSUER_INCOMPLETE` case passed the committed `COMPANY`, which TASK-559 (#710) registered, so issuing succeeded as spec 018 §8 allows once `registered = true`; the case now passes a schema-parsed company with `registered: false` (expectation fixture, not code). (2) `tests/integration/schema-notifications-ops.test.ts` §12: `0069_account_link_switch` (TASK-555, #695) seeds `link.account`, a registered flag (registry now 75), so the table holds 85 rows; the literal and its comment moved. (3) `tests/integration/seed-insert-only.test.ts` AC-13: four rows appended out of order by #705, #707, #709; the file is put back in the ledger's canonical order (same 1,719 rows, multiset unchanged). (4) `tests/contract/info-pages-seo-fixtures.test.ts`: the four fixtures regenerated with `WRITE_SEO_FIXTURES=1`; the only change is `Organization.legalName` and `address`, TASK-559's intended change (#710). Red before and green after for each, on a scratch Postgres 16.16. Carry-forward above.
