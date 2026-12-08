# TASK-542 — Peak fee line follow-ups

Row: `TASKS.md` → TASK-542. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-542`; keep it current by editing this file, not the row.

## Binding

Peak fee line follow-ups: a peak order's florist payout is flagged `unpriced_lines` since the fee became its own `surcharge` line (PR 650), and admin refund suggestions ignore `surcharge` lines; both must count the fee exactly. Also the buyer emails still print the old en money format ("45.90 £") that PR 637 changed on pages. Specs: the payouts spec (030b), the admin refund spec (020a), `specs/003-i18n-foundation.md` A-orchestrator-2026-12-08a; money. Found by TASK-540; payouts and refunds must equal what the buyer paid for the fee, to the minor unit. See `docs/tasks/TASK-540.md` carry-forwards. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, to the orchestrator (founder decision): who gets the peak fee in a payout.** The
  row asks that a peak order stop being flagged `unpriced_lines`. Spec 030a §2.4, §13 Q3 and AC-10
  (T-10's mutation names the surcharge variant) require any `addon` or `surcharge` line to add no
  amount and to flag the order for the founder's review; spec 024 §1 puts a florist peak uplift in
  030 and says a florist never sees our surcharge. 030b says nothing on it. No spec shares the fee,
  so PR 657 keeps the rule and pins it: a peak order pays the bouquet's mapping amount, flagged.
  Exempting date surcharges from the flag (the fee stays ours) or paying a share needs a 030a
  amendment to AC-10. `open`.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: refund base includes `surcharge` lines; 8 stale `en` email snapshots updated (emails
  already used `formatMoney`); peak payout pinned to AC-10 and escalated. PR 657.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

[PR 657](https://github.com/itsahmeds/flowers-overseas/pull/657). Refunds (spec 020a AC-22):
`suggestedRefunds` takes the `substitution_complaint` 30 % of the bouquet lines, now `product` plus
date `surcharge` lines, so a peak order (4090 + 500 GBP) is suggested 1377, the same as the one-line
order before TASK-540; the full refund was already the captured amount, fee included. Emails (spec
003 A-orchestrator-2026-12-08a): the buyer templates already format through the pages'
`formatMoney`; the 8 `en` snapshots were stale since PR 637 (red on main) and now read `£45.90`.
Payouts: no change, see Escalations. Tests (unit only): `admin-order-action-suggested` +3 and one
value changed (600 to 750, the T-23 surcharge case), `payouts-amount` +2, `email-buyer` +1,
`peak-fee-line` +2; the refund tests go red with `surcharge` removed from the set. Clean-env staging
build run in the slot because the work order's finish sequence names it. Carry-forward: the payout
flag question (Escalations); other `en` money strings in tests outside the buyer emails were not
audited here.
