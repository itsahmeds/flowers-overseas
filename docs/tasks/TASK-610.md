# TASK-610 — Card message direction and wrap on summary, florist printout and admin

Row: `TASKS.md` → TASK-610. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-610`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SITE-4b: card message direction and wrapping on the remaining surfaces
- Severity: P2 (P1 for the florist printout: the florist copies the message onto the card)
- Persona: buyer, florist, staff
- Where: `src/modules/ui/checkout/OrderSummaryPanel.tsx:183` (no wrap); `src/modules/partners/ui/inbox/parts.tsx:370` florist printout (no wrap, no `dir="auto"`); admin order page `src/app/admin/(signed-in)/orders/[...]/page.tsx:221` (neither); `src/app/[locale]/(account)/account/orders/[reference]/OrderDetailView.tsx:212` recipient name and address (no wrap).
- Owning spec: 010, 011, 012
- Fix: the same as PR 786 (TASK-586): `dir="auto"` on every element showing the buyer's message, `[overflow-wrap:anywhere]` on message, name and address cells. Reuse 586's test pattern (`tests/unit/card-message-direction-wrap.test.tsx`).
- Found by: TASK-586 fixer, carry-forward.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `src/modules/ui/checkout/OrderSummaryPanel.tsx`, `src/modules/partners/ui/inbox/**`, `src/app/admin/(signed-in)/orders/**`, `src/app/[locale]/(account)/account/orders/[reference]/OrderDetailView.tsx`, `tests/unit/card-message-direction-wrap.test.tsx`, `docs/tasks/TASK-610.md`, the TASK-610 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer (2026-12-10), outside this task:** `tests/unit/admin-orders.test.tsx`'s four `/admin/orders/[id]` cases fail locally on main without a database env: `readOrderActionsData` calls `linePaidAmounts`, which the suite does not mock (this task's test mocks it). Needs its own row if CI shows the same.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: re-proved on main `9f4d75046` by reading the code and the ancestors (`overflow-wrap` inherits): florist card block (neither guard), florist name and address cells, account recipient cell, admin card `dir` are real; the summary panel's card line wraps today only through checkout's `<main>` (`CHECKOUT_MAIN`), the admin card through `AdminKeyValues`' `<dd>`. Tests in `tests/unit/card-message-direction-wrap.test.tsx`: 5 new, 5 red before, 11/11 green after. Next: gates, PR.
- 2026-12-10: gates exit 0 one by one, map regenerated (test imports), PR #790 ready with `ci:full`, row in_review.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#790](https://github.com/itsahmeds/flowers-overseas/pull/790). Re-proved on main `9f4d75046`, reading each element and its ancestors (`overflow-wrap` is inherited): the florist printout's card `<blockquote>` had neither guard and its recipient name and address `<dd>`s no wrap (real); the account order page's recipient `<dd>` had no wrap (real); the admin card `<span>` had no `dir` (real) but already wrapped through `AdminKeyValues`' `<dd>` (`AdminRecord.tsx:254`), so only `dir="auto"` was added; the summary panel's card `<p>` wraps in the live checkout only through `CHECKOUT_MAIN` on `<main>`, so the guard was added on the component itself, as its product name already carries it (AC-37), and the dev gallery renders it without that `<main>`. Unit: 5 new cases in `tests/unit/card-message-direction-wrap.test.tsx` (5 red before, 11/11 green after) over Arabic, Hebrew, 200 ZWJ emoji and 200 unbroken graphemes. Gates: typecheck, lint, format:check, i18n:check, check:no-db, codebase:map --check all exit 0. No build, e2e or Playwright locally (work order). No new copy keys. Carry-forward above.
