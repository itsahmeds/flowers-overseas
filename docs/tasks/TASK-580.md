# TASK-580 — Invoices and refund suggestions use what the buyer paid: invoice lines and VAT on paid amounts with discount and reduction lines (no INVOICE_TOTAL_MISMATCH), add-on refund suggestion at the paid price

Row: `TASKS.md` → TASK-580. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-580`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MONEY-2: No invoice can be issued for an order that carries a discount or referral reduction
- Severity: P1
- Persona: buyer, owner
- Where: `src/modules/invoices/issue.ts:180-193` (`readLines` never selects `discount_minor`), `:243-256`, `:278-287`; `src/modules/invoices/vat.ts:127-149` (`invoiceByRate` sums `unitRetailMinor * qty`)
- Owning spec and AC: specs/018 AC-17 (invoice figures), specs/047 §12 and line 360 ("spec 018 renders the discount line from `order_discount` and VAT from `vat_breakdown`"), specs/050 §5.2 item 5 (reduction lines on the invoice)
- What happens: checkout writes each line at its list price with its `discount_minor` share, and `buyer_total_minor` and `vat_breakdown` on the paid amounts. The invoice adds up the list prices only, so for any discounted order the lines exceed `buyer_total_minor` and `vat_breakdown`, and `invoiceByRate` throws `INVOICE_TOTAL_MISMATCH`. The invoice delivery retries and dies; the buyer of every discounted (or credit-reduced) live order gets no invoice, and no credit note can follow a refund of it. `linePaidAmounts` (spec 047 §5.2, written for spec 018's invoice) exists in `modules/orders` but nothing outside that module calls it.
- Proof: scratch test of the real `invoiceByRate` with what checkout writes for a 199 zł bouquet and a 10 % code (line 19 900, buyer total 17 910, breakdown gross 17 910 at 800 bp): `RESULT "INVOICE_TOTAL_MISMATCH: order 00000000-0000-4000-8000-000000000001"`.
- Fix: read `discount_minor` (or call `linePaidAmounts`) in `readLines`, group VAT on the paid amounts, and print the discount and reduction lines from `order_discount` / `order_reduction` as spec 047 and 050 ask.
- Confidence: high

#### MONEY-3: Admin "add-on missing" refund suggestion offers the list price, not what the buyer paid
- Severity: P2
- Persona: staff
- Where: `src/modules/admin/order-actions/suggested.ts:66-75` (`lineTotalMinor` = `qty × unitRetailMinor`); `:76-79` the same for the 30 % substitution base
- Owning spec and AC: specs/020a §5.2 "Suggested partial amounts" (AC-22) read with specs/047 line 173 (`linePaidAmounts` is "spec 020's refund page" source)
- What happens: on an order with a discount, friend offer or store credit, the add-on line's suggestion is its full list price and the substitution suggestion is 30 % of the undiscounted bouquet. Example: chocolates 25 zł on an order with a 50 % code; the buyer paid 12.50 zł for them, the prefill offers 25 zł. Staff who accept the prefill refund more than was paid for that item (still capped by the order's remaining balance, so it is over-refund of the line, not of the order).
- Proof: `amountMinor: lineTotalMinor(line)` with `lineTotalMinor = BigInt(line.qty) * line.unitRetailMinor`; `SuggestionLine` has no discount field.
- Fix: base the suggestions on each line's paid amount (`unit_retail_minor × qty − discount_minor`, i.e. `linePaidAmounts`).
- Confidence: high

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/invoices/**`, the admin refund suggestion file named in MONEY-3, `src/modules/orders` exports of `linePaidAmounts` if needed, their tests, invoice email/PDF copy keys if a new line label is needed (en and en-gb; de/pl as machine drafts), `docs/tasks/TASK-580.md`, the TASK-580 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.
- **From the implementer (2026-12-10):** `docs/design/wireframes/invoice-pdf.dc.html` draws no discounted invoice. The PDF prints the code and each referral reduction as an unnumbered row below the lines (description and negative gross, the per-rate rows' style). The designer should add a discounted state to the board, and the renderer follows it if it differs.
- **From the implementer (2026-12-10):** the accountant's open question in spec 047 §8 (how the invoice shows a discount) still stands. The document prints lines at list price, the reductions as negative rows and VAT per rate on what was paid. That follows Art. 79(b), but the accountant has not confirmed it.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10 (paused, battery): MONEY-2 server side written, untested: `vat.ts` `invoiceByRate` groups VAT on paid amounts (`discountMinor` per line, new `reducedMinor` input, mismatch when line shares differ from it); `snapshot.ts` optional `reductions` (discount_code with code, referral_friend, store_credit; negative gross); `issue.ts` reads `discount_minor` and `order_discount`/`order_reduction`. Next: red/green unit tests in `tests/unit/invoices-vat.test.ts` (199 zl 10 % proof, one line of several, remainder 680/130, code plus credit, line shares mismatch), renderer rows in `pdf/render.ts` labelled with the existing keys `checkout.discount.line` and `checkout.reduction.*` (spec 050 §5.2 item 5; load the `checkout` namespace in `pdf/labels.ts`, so no new copy), a discounted case in `tests/integration/invoices.test.ts` (no local Postgres here: CI only), then MONEY-3: `SuggestionLine` takes `paidMinor`, `actions-data.ts` reads `linePaidAmounts`, update `tests/unit/admin-order-action-suggested.test.ts` and the three `OrderActionsData` test helpers. No typecheck or test run yet.
- 2026-12-10 (resumed): rebased on main after PR 767. It changed only the FX band in `place.ts`; `discount_minor`, `vat_breakdown` and `buyer_total_minor` are written as before, so nothing this fix reads moved. Unit tests added (red on main, then green), PDF reduction rows, a CI-only integration case and MONEY-3 done. Gates were run one at a time: typecheck 0, i18n:check 0, check:no-db 0, codebase:map --check 0. Under load 30 to 80 from other agents I ran eslint and prettier --check on the touched files only (both 0) and left the whole-tree runs to CI. Next: ready the PR with `ci:full`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR #764. Both findings were re-proved on main. MONEY-2: `invoiceByRate` on what checkout writes for a 199 zl bouquet with a 10 % code throws `INVOICE_TOTAL_MISMATCH` (7 new cases red on main's `vat.ts`). MONEY-3: `suggestedRefunds` reads `qty × unit_retail_minor`.

**MONEY-2 fix.** `invoiceByRate` (`src/modules/invoices/vat.ts`) now groups VAT on each line's paid amount (`unit_retail_minor × qty − discount_minor`). It refuses when the lines' shares differ from the order's discount plus its reductions. `issueInvoice` (`issue.ts`) reads `discount_minor`, `order_discount` and `order_reduction`. The snapshot gains an optional `reductions` array: negative gross, the code from `code_snapshot`, and absent when the order has none, so an undiscounted invoice's snapshot is unchanged and `SNAPSHOT_VERSION` stays 1. The PDF prints each reduction as a row below the lines, labelled with the basket's existing keys `checkout.discount.line`, `checkout.reduction.friendOffer` and `checkout.reduction.storeCredit` (spec 050 §5.2 item 5). The invoice translator now also loads the `checkout` namespace. **No new copy keys**, so no en, en-gb, de or pl strings needed approval.

**MONEY-3 fix.** `SuggestionLine` carries `paidMinor` and no longer has a list price. The order page's actions data reads it from `linePaidAmounts` (spec 047 §5.2: "spec 020's refund page"). The change outside "Only touch" is the one caller this fix needs: `src/app/admin/(signed-in)/orders/[id]/actions-data.ts` and `actions-panel.tsx`, plus the three test helpers that build `OrderActionsData`. One more file outside "Only touch": `src/modules/i18n/review-scope.ts`. The PDF reading `checkout.reduction.*` needs that subtree's scope entry to list `src/modules/invoices/pdf/**`; without it `i18n:check` check 11 fails. `tests/unit/i18n-review-scope.test.ts` pins the new path.

**Tests.**
- Unit `invoices-vat.test.ts`: 8 new cases, 25/25.
- Unit `invoices-pdf.test.ts`: 3 new cases, 20/20.
- Unit `admin-order-action-suggested.test.ts`: 3 new cases, fixtures moved to paid amounts, 21/21.
- Unit `admin-order-refund-dialog.test.tsx`: 1 new case, 31/31.
- `admin-order-panel-control-set` 32/32 and `admin-order-actions-panel` 10/10.
- Unit `i18n-review-scope.test.ts`: 16/16.
- Integration `invoices.test.ts`: 1 new case (code plus store credit, then a full refund). There is no local Postgres on this machine, so it runs in CI only.

No migration and no new dependency.
