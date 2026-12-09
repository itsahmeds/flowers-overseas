# TASK-564 — Main reds after the 12-09 merges, second pass: the checkout-config key-count test and the admin-records test fail on main; and the florist payout PDF joins the company address in the old order instead of `formatAddressLine()` (TASK-559)

Row: `TASKS.md` → TASK-564. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-564`; keep it current by editing this file, not the row.

## Binding

Make the checkout-config key-count test and the admin-records test green on main by fixing what they find (find the cause in the 12-09 merges: TASK-556, 559, 562), never by weakening the check. Make the florist payout statement PDF print the company address with `formatAddressLine()` like every other surface (TASK-559). Do not touch consent-bootstrap, merchant-feed, catalog-barrel or pages:check de/pl: those wait on founder rulings. No copy changes. Work order `.claude/state/wo-1208.md`.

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

- 2026-12-09: PDF address test red (en, pl, de), then `parties()` through `formatAddressLine()`;
  the two count tests updated to the keys and sections their causing tasks added. PR 721.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/721. The florist payout statement PDF's
sender block prints the registered address through `formatAddressLine()` in the florist's
language ("30 N Gould St Ste R, Sheridan, WY 82801, United States"; pl "Stany Zjednoczone", de
"Vereinigte Staaten"), where it printed "30 N Gould St Ste R, 82801, Sheridan"; three unit cases
in `tests/unit/payouts-statement-document.test.ts` (red before the fix). The two main reds were
not caused by PRs 697, 710 or 716: the checkout-config count (218 -> 221) is TASK-555's three
`confirmation.postPurchase.accountNudge*` keys (PR 695, spec 018 AC-52), and the admin-records
heading list gains TASK-362's five order-action sections (PR 703, spec 020a AC-33); both stay
exact-value assertions. No copy, key or dependency change; no build run (unit-only change).
Carry-forward: none.
