# TASK-582 — Confirmation recap shows friend-offer and store-credit reduction lines under the discount line

Row: `TASKS.md` → TASK-582. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-582`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MONEY-5: The confirmation recap shows a discount code line but no friend offer or store credit line
- Severity: P2
- Persona: buyer
- Where: `src/modules/checkout/confirmation.ts:131-146` (joins `order_discount` only, never `order_reduction`), `:226-236`; `src/app/[locale]/(checkout)/_views/ConfirmationView.tsx:259-272`
- Owning spec and AC: specs/050 §5.2 item 5 ("Each reduction line carries a buyer label key ... for the basket, step 3, the confirmation recap, the B1 email and the invoice")
- What happens: an order paid partly with store credit or the friend's offer shows the reduced total on the confirmation with no line saying why it is lower; a code discount on the same page does get its line.
- Proof: the confirmation query selects `od.code_snapshot, od.amount_minor` from `order_discount` and nothing from `order_reduction`; no file under `src/modules/checkout` or `src/modules/notifications` renders `checkout.reduction.*` outside step 4 and the basket.
- Fix: read the order's `order_reduction` rows in `readConfirmation` and render them with their label keys under the discount line.
- Confidence: medium (TASK-486, still `in_review` in TASKS.md, may have meant to cover it; on main it is absent)

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/checkout/confirmation.ts`, `src/app/[locale]/(checkout)/_views/ConfirmationView.tsx`, their tests, `docs/tasks/TASK-582.md`, the TASK-582 row.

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

- 2026-12-10: finding re-proved on main (`confirmationFor` joined `order_discount` only; no recap drew `checkout.reduction.*`). Fix, unit tests (red then green) and an integration assertion committed; next: gates, PR.
- 2026-12-10: cheap gates 0, PR #774 opened, row in_review.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

The finding was real on main (d53319c39): `confirmationFor` joined `order_discount` only and no recap drew `checkout.reduction.*`. PR #774 reads each delivery's `order_reduction` rows (`confirmedReductions`, friend's offer then credit, label keys from spec 050 §5.2 item 5, integer minor units in the order's currency) and draws them under the discount line in the demo and paid recaps through a new `reductionLines` prop on `ConfirmationRecap`. Declared deviation from Only touch: `PaymentConfirmation.tsx` (one spread) and `src/modules/ui/checkout/ConfirmationRecap.tsx` (the prop), because the live recap is drawn there; plus one assertion in `tests/integration/checkout-referrals.test.ts`. Tests: unit 4 cases in `checkout-confirmation.test.ts`, 3 in `payment-confirmation.test.tsx` (red before, green after; 5 mutations each red); integration 1 assertion (CI, no local DB). No new copy keys, no migration. Not built here, left as they were: the multi-delivery confirmation cards draw no discount or reduction line (only each delivery's amount), matching today's discount behaviour; the B1 email's reduction line is outside this brief.
