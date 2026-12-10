# TASK-595 — Admin confirmations: Offboard and Pause a florist need a confirm dialog with a reason and show (or refuse on) open accepted orders; single payout Mark paid needs a confirm

Row: `TASKS.md` → TASK-595. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-595`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### ADM-4: Offboarding a florist is one click, cannot be undone, and does not check the florist's open orders
- Severity: P1
- Persona: owner, staff
- Where: `src/app/admin/(signed-in)/partners/[code]/page.tsx:417-436`; `src/modules/partners/admin/schemas.ts:550-554`; `src/modules/partners/admin/commands.ts:636-662`; `db/migrations/0039_finance_crm_030b.sql:11-12,177`
- Owning spec and AC: specs/012 AC-16 (status graph); specs/030b AC-32, AC-33 (`offboarded_at`, retention)
- What happens: each status move is a bare `<form action={setPartnerStatusAction}>` with a red "Offboard" button, with no dialog and no reason field.
  - In the status graph `offboarded: []`, so nothing can move the florist back.
  - A trigger sets `offboarded_at` once, which starts the 24-month deletion clock for notes and the contact log.
  - `setPartnerStatus` locks the row, checks the edge and runs `UPDATE ... SET status`. It never looks at orders this florist has already accepted for today or tomorrow.
- Proof: `{moves.map((to) => (<form key={to} action={setPartnerStatusAction}> ... <input type="hidden" name="to" value={to} /> <AdminButton tone={... "danger" ...}>`; graph `demo: ["offboarded"], offboarded: [],`
- Fix: put Offboard (and ideally Pause) behind the ConfirmDialog that cancel-export and contract-withdraw already use. Show the count of the florist's open accepted orders and require a reason, or refuse while any are open.
- Confidence: high on the missing confirmation and the irreversibility. Medium on the open-orders effect, because order routing was outside this sweep.

#### ADM-5: "Mark paid" on a single payout has no confirmation, and paid is final
- Severity: P2
- Persona: owner, finance
- Where: `src/app/admin/(signed-in)/payouts/[id]/page.tsx:463-467`; `src/app/admin/(signed-in)/payouts/exports/[id]/page.tsx:81-99`; `src/modules/partners/payouts/export.ts:381-416`; `db/migrations/0035_payouts_030a.sql:162`
- Owning spec and AC: specs/030a AC-28
- What happens: "Mark all paid" uses `ConfirmDialog id="mark-all"`, but the per-payout "Mark paid" is a one-click `ButtonForm` on the payout page and on each export row. The database guard allows only `statement_sent -> paid`, so a mis-click cannot be reversed. Once any payout in an export is paid, the export can no longer be cancelled. The record then says a florist was paid when Wise was never run.
- Proof: `<ButtonForm action={markPaidAction} fields={{ payoutId: payout.id, from: "detail" }} label={adminT("admin.payouts.detail.markPaid")} />`
- Fix: put the single mark-paid behind the same ConfirmDialog, naming the statement number and amount.
- Confidence: high

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/app/admin/(signed-in)/partners/[code]/page.tsx`, `src/modules/partners/admin/**`, the payouts page and action, their tests, `docs/tasks/TASK-595.md`, the TASK-595 row.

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

- 2026-12-10: both findings re-proved on main 575af558f; red tests first (7 failing), then the confirm checks and dialogs; gates green; PR #792.

## Carry-forwards (from this task)

- **2026-12-10, ADM-4 remainder:** the count of the florist's open accepted orders in the
  Offboard dialog, and a reason field, are not built. The count needs an `order_assignment` read
  that can only be proved against a database. The reason has no column or audit field to go into
  without a schema change. Both need their own row.
- **2026-12-10:** `messages/admin/en.meta.json` lacks records for TASK-594's 5 keys and has 6
  stale hashes from it, so `tests/unit/admin-scans.test.ts:440` is red on main. Not fixed here.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #792. Both findings were real on main. Pause and Offboard now open the admin's
`AdminActionDialog`. The Offboard dialog says the move cannot be undone and that the 24-month
deletion clock starts, and asks you to check for accepted orders still to deliver.
`setPartnerStatus` refuses either move without `confirm=yes` before any transaction opens. One
payout's Mark paid, on the detail page and on each export row, opens a dialog that names the
statement and amount. `markPaidAction` refuses a post without `confirm=yes` and runs no command.
Unit tests: 7 new in `tests/unit/partner-status-confirm.test.ts` and 4 new in
`tests/unit/payouts-admin-actions.test.ts`. All 11 cover refusals or the confirmed path, and the
7 refusal tests were red before the fix. No browser gate was run locally. Ten new admin copy keys
are listed in the PR.
