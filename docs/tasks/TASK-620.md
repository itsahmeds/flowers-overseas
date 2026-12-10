# TASK-620 — Polish label and nav overflow, checkout error summary refresh, baseline runbook

Row: `TASKS.md` → TASK-620. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-620`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### UI-9: Polish layout and checkout error-summary faults seen in the new baselines
- Severity: P2
- Where: pl confirmation label "ODBIORCA" breaks inside the word; at 390 px the pl account nav's "Wyloguj się" runs off the right edge; on the checkout card and details steps the error summary stays after the field is corrected, until the next submit (it should update when the field becomes valid, per the checkout spec's error-summary rule; if the spec says next submit, record that and leave it). Also document the new `e2e` and `e2e_grep` inputs in the visual-baselines runbook.
- Found by: TASK-618 fixer (PR 818), carry-forwards.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the confirmation label, account nav and checkout error-summary components, their tests and baselines, `docs/runbooks/` visual-baselines runbook, `docs/tasks/TASK-620.md`, the TASK-620 row.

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

- 2026-12-10: re-proved on main from the TASK-618 baselines (`checkout-pl-confirmation` shows "ODBIORC / A"; `sign-in-pl-details-emails-mobile` shows "Wyloguj / się" clipped). Tests first in `c9bbf85` (e2e: recap labels one line; new `tests/e2e/account-nav-fit.spec.ts`), red run 48506304536 dispatched on that commit. Fix, runbook §1.2 and §2.1 next; then a baseline run with the fix.
- 2026-12-10: red run 48506304536 (on `c9bbf85`): both new tests fail on both e2e projects ("Odbiorca: 2 lines"; "Twoje dane"/"Wyloguj się", "Your details"/"Sign out": 2 lines). Fix `650d565`, green run 48509467421. Its images showed the board's fixed 96 px term column pushed the pl phone address to an extra line and split "00-|001"; `7f2a1b2` makes the terms one shared max-content column instead (green run 48512500811). Its `sign-in-*-details-emails-mobile` images showed the cards running past the right edge (the chips' min-content widened the phone grid column): test `5e2ad8f` asserts no page overflow (red run 48515060246), fix `3f6b4f0` (`min-w-0` on the nav). Green run 48517305400 on `3f6b4f0`; 37 baselines committed in `c12e60b`. Next: rebase, ready, `ci:full`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR 822. Re-proved first on the TASK-618 baselines and then by red runs of the new tests on the
unfixed code.

- **pl "ODBIORCA" split.** Cause: the checkout's `<main>` sets `overflow-wrap: anywhere`
  (`CHECKOUT_MAIN`), and `ConfirmationRecap` drew its terms in a fixed 70 px column, about 2 px
  narrower than "ODBIORCA", so the word broke as "ODBIORC / A". Fix: the recap's `<dl>` is a grid
  whose first column is `max-content` (as wide as the widest term) and each row a subgrid, terms
  with `overflow-wrap: normal`; under 20 rem of screen (390 px at 200 % zoom) it is one column.
  The board's `.s10-rcpt` draws a fixed 96 px column: tried first (`650d565`), it cost the value
  26 px on a phone, put the pl address on an extra line and split its postcode "00- / 001", so the
  shared column keeps the shipped look instead (deviation, in the PR). It also moves the
  `PaymentConfirmation` recap (spec 013), which uses the same component.
- **pl account nav at 390 px.** Cause: the list items could shrink, so the chips wrapped ("Twoje /
  dane", "Wyloguj / się") and the last one was cut at the edge. Fix: the board's phone row
  (`.M .ac-nav ul`): items `flex-none`, chips `nowrap`, the list scrolls with the gutter as padding
  and no scrollbar, and `min-w-0` on the nav so the chips' width stays out of the grid column. In pl
  the row is wider than 390 px, so "Wyloguj się" sits past the edge at rest and scrolls fully into
  view; en-gb and ar-XB fit. Showing every chip without scrolling would need the board to wrap the row.
- **Error summary after a correction (card and details steps): recorded, nothing changed.** Spec
  010 ties the summary to the submit: AC-14 "A submit with errors renders an error summary", §5.3
  "validation on submit always and on blur when the island is present", and errors "collected in an
  `ErrorSummary`". No clause says the summary updates on blur. The summary lists the server's
  messages, and the on-blur island deliberately leaves server messages alone until the next submit
  (`FieldMessages.tsx` header, `validation.ts` rule 2) because only the server can judge a phone, a
  postcode or a grapheme count. Clearing the summary on blur while the field's server message stays
  would make the two disagree. The baselines show it because `walk` fills the field and photographs
  without a submit.
- **Runbook.** `docs/runbooks/visual-baselines.md` §1.2 documents the `update`, `e2e` and `e2e_grep`
  inputs, the e2e origin and the `e2e-baselines-linux` artifact; new §2.1 covers downloading,
  `shasum -a 256 -c` and committing the list.

Tests (e2e, both projects): `checkout-gates.spec.ts` "pl: every label of the confirmation's recap
sits on one line" (red run 48506304536: "Odbiorca: 2 lines"); new `tests/e2e/account-nav-fit.spec.ts`,
en-gb and pl at 390 px: each item on one line (red run 48506304536), Sign out fully inside the row
when scrolled to the end, and no page overflow (red run 48515060246: 10 px en-gb, 95 px pl, against
the intermediate `7f2a1b2`). Green on run 48517305400 (10 passed e2e, 145 visual). Baselines: 37
images looked at and committed (4 e2e confirmation shots, 30 `payment-*` recap shots, 3
`sign-in-*-details-emails-mobile`), `shasum -a 256 -c` 52 OK, `visual:baselines --verify` 306 match.
`footer-de-mobile` came back different on one run only (sticky header caught mid-page); not committed.
No local build or Playwright: CI and the baseline workflow were the browser proof. Gates:
typecheck 0, lint 0, format:check 0, i18n:check 0, check:no-db 0, codebase:map --check 0; unit files
that render the recap (`checkout-ui-components`, `peak-fee-line`, `checkout-discounts`) 131 passed.
No new copy keys.
