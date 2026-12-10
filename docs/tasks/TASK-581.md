# TASK-581 — A placed but unpaid purchase cannot be paid after its delivery date's cutoff: re-check each date before confirming a retry

Row: `TASKS.md` → TASK-581. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-581`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### MONEY-4: A placed but unpaid basket can be paid after its delivery date's cutoff
- Severity: P2
- Persona: buyer
- Where: `src/modules/checkout/pay.ts:255-300` (`runPay`: `purchaseId !== null` skips `placeBasket` and its date checks and goes straight to `confirm`); `src/config/payments.ts:18` (`UNPAID_PURCHASE_TIMEOUT_MINUTES = 120`)
- Owning spec and AC: specs/010 AC-19/AC-60 (a date past its cutoff is refused) and specs/013 §5.2 (retry after a decline confirms the same purchase)
- What happens: the cutoff is checked only at placement. A buyer places a same-day order in Warsaw at 13:58 (cutoff 14:00), the card is declined, and they retry at 15:30: the same purchase is charged for today's delivery 90 minutes after the cutoff, with the routing deadline (cutoff + 2 h) 30 minutes away. A new placement at 15:30 would have been refused that date. The likely outcome is a charge followed by an automatic refund.
- Proof: in `runPay` only `if (purchaseId === null)` calls `placeBasket`; the placed path goes to `step.confirm(purchaseId)` with no `lineDateStatus` call; closing unpaid purchases waits 120 minutes.
- Fix: before `confirm` on an already placed purchase, re-check each order's delivery date at `now` (`lineDateStatus`) and close the purchase (send the buyer back to step 1 with the next date) when a date is gone.
- Confidence: medium (the code path is certain; the harm depends on routing timing)

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/checkout/pay.ts` and the date-status helper it calls, their tests, a step-1 return message key if one is missing, `docs/tasks/TASK-581.md`, the TASK-581 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer (2026-12-10), left for a new row:**
  - **Express retry has the same hole.** `runPayExpress` (`src/modules/checkout/express.ts:317`) skips placement for a placed purchase and confirms with no date re-check. Outside this task's "Only touch"; the fix is the same two lines over `placedDateRefusal` (move it to `dates.ts` and share it).
  - **The purchase is not closed at once.** A gone date confirms nothing and tells the buyer to start again; sweep (b) closes the purchase at `UNPAID_PURCHASE_TIMEOUT_MINUTES` (cancelling any intent first). Closing now needs an `end` method on `CheckoutPaymentStep` backed by `endPaymentAttempts` in `modules/payments`, outside this task. "Back to step 1 with the next date" is not possible as written: a placed draft is read-only (spec 010 AC-52) and step 1 of a placed draft redirects to `/checkout/done`; the buyer starts a new basket from the product page (the start route replaces a placed draft).
  - **No test pins the island allowlist line** for `checkout.error.dateGone` in `PayStep.tsx` `MESSAGE_KEYS`; removing it would show `payments.error.generic` instead.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: finding re-proved on main d53319c39 (`runPay` placed path goes straight to `step.confirm`). Red test (8 of 9 red), fix in `pay.ts` + `dates.ts`, copy key, island allowlist line; gates green; PR #773.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

MONEY-4 was real on main d53319c39: `runPay`'s placed path (`purchaseId !== null`) skipped `placeBasket` and its date checks and confirmed the same purchase at any time. PR [#773](https://github.com/itsahmeds/flowers-overseas/pull/773): before `confirm`, `runPay` now re-reads each order's delivery date at `now` with step 1's own rule (`dateRefusalReason`, the TASK-600 rule) over `placedOrderFacts` (the calendar rows without capacity, since the placed order already holds its place). A gone date confirms nothing: a purchase paid meanwhile goes to `/checkout/done`, one whose attempts ended to step 4, otherwise the island shows `checkout.error.dateGone` ("The delivery date you chose is no longer available. Please start again and choose another date."; de/pl machine drafts). Tests: unit `tests/unit/checkout/pay-retry-date.test.ts`, 9 cases (8 red before the fix): 13:58 confirms, 15:30 and 14:01 refused, yesterday refused, a two-order purchase with one gone date refused, Warsaw cutoff on both sides of the October DST change, capacity not read, paid-meanwhile and attempts-ended outcomes. One file outside "Only touch": `src/app/[locale]/(checkout)/_views/PayStep.tsx`, one allowlist line so the island shows the new key rather than the generic decline text. No schema change, no dependency, no build run locally. Carry-forwards above (express path, immediate close).
