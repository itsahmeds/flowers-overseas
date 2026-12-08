# TASK-538 — Record the 2026-12-08 delegated copy approvals in the review ledger

Row: `TASKS.md` → TASK-538. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-538`; keep it current by editing this file, not the row.

## Binding

Record the 2026-12-08 delegated copy approvals in the review ledger: every en key and seed row approved by the orchestrator under the founder's delegation tonight (TASK-416, 304, 305, 522, 531, 534, 535), as `import` rows in `seed/data/attestations.json` with `fileTextHash` of the exact text, then `pnpm review:index`. Specs: `specs/012b-cms.md` AC-30..33 (ledger); `specs/003-i18n-foundation.md`. Delegated, not founder words: reviewedBy says "founder (delegated)"; de/pl drafts stay unreviewed for the translations page. Work order `.claude/state/wo-1208.md`; the key and row list for TASK-538 is in `.claude/state/orch-state.md` (12-08 lines with 'Copy batch').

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

- 2026-12-08 (implementer): 110 ledger rows appended (71 en message keys, 39 product copy rows), 7 category and occasion seed flags set, `pnpm review:index` run, sitemap fixtures regenerated. Next: gates, PR ready.
- 2026-12-08 (implementer): pinned queue updated, gates run, PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#645](https://github.com/itsahmeds/flowers-overseas/pull/645). 117 items recorded, all under the founder's delegation of 2026-10-31 (`founder (delegated)`, "the founder did not read this text"). 110 `import` rows appended to `seed/data/attestations.json`: 71 en message keys (`fileTextHash` of main's text: 1 `account.emails.addedOn`, 5 `admin.flags.*`, 42 `admin.countries.edit.*`, 17 `admin.alerts.name.*` plus `admin.search.window.option`, 2 `checkout.referral.*`, 2 `product.seo.*`, 1 `product.excludes`) and 39 `product_translation` rows (en FO-BQ-001..008, 015..018, 023..038, FO-GS-001..004, 006, 007, 009..012; en-gb FO-GS-006; hash from the importer's own `planImport`, so it covers the attached photos' alt text). The 7 category and occasion rows (en categories romance, roses, lilies, sunflowers, gerberas, mixed; en occasion romance) are recorded through their seed flags in `seed/data/copy/en/`, because slice B has no ledger subject for them yet (TASK-302 carry-forward). `pnpm review:index` was regenerated, the sitemap fixtures were regenerated, and the six public en keys were dropped from the pinned queue in `tests/unit/i18n-messages-schema.test.ts`. Every text on main matched what its PR merged, so nothing was skipped for a mismatch. Indexable again in en and en-gb: `/flowers/sunflowers`, `/flowers/gerberas`, `/flowers/mixed-flowers`, `/occasions/love-and-romance`. Newly indexable: `/flowers/roses`, `/flowers/romantic-flowers`, `/flowers/lilies`.

Carry-forwards:
- `content/pages/en/business.md` (corporate copy, PR #637) was not on the list, so it is not recorded. `/en/corporate-flowers` and `/en-gb/corporate-flowers` stay noindex, and `sitemap-fixtures` "lists every info page the engine serves noindex" still fails (44 against 42) until it is approved.
- `i18n-check.test.ts` and `i18n-check-scope.test.ts` time out at vitest's 5 s default on this machine: `pnpm i18n:check` takes 12 to 14 s here, on main too.
