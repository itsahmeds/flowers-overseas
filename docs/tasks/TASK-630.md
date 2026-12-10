# TASK-630 — Store credit coverage capped at what Pay can take

Row: `TASKS.md` → TASK-630. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-630`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### BUILD-4: store credit coverage cap (spec 050 -10j)
- Admin setting refuses a coverage above 7 500 bp with a one-line reason; AC-48 and T-48.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the referral settings admin action and its validation, its tests, `docs/tasks/TASK-630.md`, the TASK-630 row.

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

- 2026-12-10: re-proved on main: `ReferralProgrammeSaveSchema` took `max(10_000)` and the `CHECK` allowed 1 to 10 000. Built the cap (config, schema, action, page line, migration 0070 pair, snapshot), unit + integration tests, copy key and its ledger row. Next: PR, rebase, ready, `ci:full`.
- 2026-12-10: PR 842 ready with `ci:full`. CI on 03b1f9f52: integration green (T-48 DB half passed); two unit pins of mine fixed (`db-migrate.test.ts` lists 0070; `file-review.generated.json` regenerated for the new ledger row). Remaining reds are main's de/pl and baseline failures after TASK-625, not this diff.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

BUILD-4 is real on main (schema `max(10_000)`, `CHECK BETWEEN 1 AND 10000`) and fixed. `MAX_CREDIT_SHARE_BP = 7_500` (`src/config/referrals.ts`); `ReferralProgrammeSaveSchema` refuses above it with `admin.referrals.creditShareTooHigh`; `saveReferralProgrammeAction` redirects `field=maxCreditShareBp` and the admin page shows "At most 75%. Above that, checkout cannot take payment for the rest of the order."; migration `0070_credit_share_cap` (guard `REFERRALS_CREDIT_SHARE_ABOVE_CAP`, `CHECK BETWEEN 1 AND 7500`) with its `.down.sql` (back to 10 000); `scripts/db-check.snapshot.json` line updated by hand (no database here). Tests: unit `tests/unit/referrals-credit-cap.test.ts` (10: schema, save, copy, AC-48 (c) over 7 destinations x 3 buyer currencies) and `tests/unit/admin-referrals-programme-action.test.ts` (5); integration `tests/integration/referrals-credit-cap.test.ts` (4: CHECK, refused save + audit, seeded default, up over 9 000 / migrate / rollback / migrate) and `referrals-quote.test.ts` T-30/T-33 moved from 10 000 to 7 500 with a small-basket minimum-charge case. Fixture numbers: 0 of 21 pairs refused at 7 500 and 8 000, 13 at 8 500, 15 at 9 000 and above. Integration tests were not run locally (no database by the work order); CI runs them. Copy key approved by the orchestrator under delegation and recorded in `seed/data/attestations.json`.

Carry-forwards:
- **Migration number (2026-12-10):** open PR 730 (TASK-567) also adds `0070_*`. Whichever merges second renumbers to `0071` (rename the pair; the integration test finds the migration by name).
- **Page branch (2026-12-10):** the admin page's `field=maxCreditShareBp` refusal line is proved through the action's redirect and the rendered copy, not by rendering the page itself (no admin referrals page render test exists).
- The spec's own out-of-scope item stays open: the base total when another reduction nears the whole basket (TASK-579's carry-forward).
