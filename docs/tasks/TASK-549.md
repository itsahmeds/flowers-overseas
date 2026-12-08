# TASK-549 — Main's last fixable red checks: `client-message-graph` on `ImportPhotoDrop.tsx`, `admin-scans` (3 cases), `seed-copy` (1 case), and the integration cases `catalog-cms` T-19 (ICU money text "PLN 229.00") and `seed-insert-only` AC-13 (approval ledger); fix the code each names, or stop with the spec text when a check is wrong

Row: `TASKS.md` → TASK-549. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-549`; keep it current by editing this file, not the row.

## Binding

Red on main after tonight's merges, found by TASK-546, TASK-547 and TASK-548: unit `client-message-graph` (fails on `ImportPhotoDrop.tsx`), `admin-scans` (3 cases), `seed-copy` (1 case); integration `catalog-cms` T-19 (expects a money string ICU now renders as "PLN 229.00"; check spec 003 A-orchestrator-2026-12-08a for the en format rule) and `seed-insert-only` AC-13 (approval ledger). For each, run it alone first, read the spec it cites, fix the code. If the check is wrong against its spec, stop that item and report the spec text; never weaken a check. Out of scope, waiting on the founder: `consent-bootstrap`, `merchant-feed` term 6, `catalog-barrel`, the codebase map size, de/pl legal text. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, the checks below are wrong against their spec; stopped, not edited (to the
  orchestrator): open.**
  - `catalog-cms` T-19 (`tests/integration/catalog-cms.test.ts:784`) expects `"229.00 PLN"`. Spec
    003 A-orchestrator-2026-12-08a: "an alphabetic code keeps a no-break space before the digits
    ("£39.24", "US$50.96", "PLN 207.77")". The code prints `PLN 229.00`, as the spec says.
  - `seed-copy` (`tests/unit/seed-copy.test.ts:510`) pins `reviewedBy` to `^founder, <day>: ran
    record-approval-242.py ...$`. Spec 003 A-founder-2026-10-31a clause 2: "`reviewedBy` reads
    `founder (delegated), <day>: recorded by the orchestrator with record-approval-<task>.py under
    the founder's blanket approval of 2026-10-31 ...`". The `romance` row has the delegated form,
    though without "with record-approval-<task>.py".
  - `admin-scans` AC-7 "ships every key unreviewed" (`tests/unit/admin-scans.test.ts:666`): no spec
    says admin keys stay unreviewed. Spec 012 says only that the admin catalogue is "excluded from
    public reviewed shares". TASK-538 approved 65 admin keys under A-founder-2026-10-31a.
  - `admin-scans` AC-6, both source cases (`:313`, `:320`): `src/config/cookies.ts` names
    `__Secure-fo-admin.*` and `Path=/admin` (TASK-537). Spec 004 AC-22: "Every cookie the
    application sets appears in `src/config/cookies.ts`". Spec 012 AC-6 covers only robots,
    sitemaps and built-HTML `href`s. Spec 012 AC-3 says "no public response sets or names an
    Auth.js cookie", but the public cookie page now names them. TASK-537's open lawyer question
    (a) asks whether staff cookies belong on the public notice.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: `client-message-graph` green (ImportPhotoDrop guard, no zod). `seed-insert-only`
  AC-13 green (ledger order and blog fixture). The other four checks are stopped (Escalations).

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #675. Two checks fixed in code:
- **`client-message-graph`**: `src/modules/ui/admin/ImportPhotoDrop.tsx` now reads the photo
  route's answer through `isPhotoAnswer`, a plain guard, so zod is no longer in a client graph.
  New `tests/unit/import-photo-drop-answer.test.ts` has 2 cases.
- **`seed-insert-only` AC-13**: `readImportedLedger` in `scripts/attestations-import.ts` now
  sorts with `COLLATE "C"` and leaves out the blog fixture's approval. That fixture's id is random
  in every database (spec 044 §5.1); TASK-322 broke AC-13 with it. The rows TASK-538 and TASK-548
  added by hand were out of order, so `pnpm attestations:import --only=catalogue,media` rewrote
  `seed/data/attestations.json`: 0 created, the same 1650 rows in order.
- **Integration on a scratch PG16 (en_US.UTF-8)**: `seed-insert-only` 5/5,
  `attestations-import`, `translations-queue` and `review-file-heads` 12/12.

Four checks are left: `catalog-cms` T-19, `seed-copy` and `admin-scans` (3 cases). Each is wrong
against its spec (see Escalations), and none was edited.

Carry-forward: `i18n-check` and `i18n-check-scope` time out at 5 s on this Mac, because
`i18n:check` takes about 10 s here, on main as well. A staging build ran in the build slot
because `src/` changed.
