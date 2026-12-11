# TASK-652 — Card preview font swap moves nothing in the buy form

Row: `TASKS.md` → TASK-652. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-652`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### FLAKE-1: invoice-email T-37 fails when the random order reference contains "149"
- Severity: P3 (CI flake)
- Where: `tests/integration/invoice-email.test.ts:827` `expect(text).not.toContain("149")` means "the credit note does not show the full 149 PLN amount", but the email also prints the random order reference, which sometimes contains "149" (seen in TASK-620's run).
- Fix: assert the absence of the formatted full amount (`formatMoney({ amountMinor: 14900, currency: "PLN" }, "en-gb")`, normalised the same way as the line above) instead of the bare digits; a planted full amount must still fail.
- Found by: TASK-620 fixer (PR 822).

Red on main. Never loosen the assertion to a tolerance.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: src/modules/ui/product/PrintedCardPreview.tsx and the buy form layout it sits in, tests/e2e/product-card-preview.spec.ts, `docs/tasks/TASK-652.md`, the TASK-652 row.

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

- 2026-12-11: diagnosed. The CI value 0.0000479 is identical on every red run, desktop and `/en` only, green at 22:16 UTC and red from 23:01 UTC on 12-10 (Polish midnight: the date row began to show `Tue, 15 Dec`). The card is below the fold at 1280 x 720 and on the phone, so the test never saw Caveat swap; the shift it counted is a date chip's Fraunces date re-breaking (centred, `text-wrap: balance`) from the metric-matched fallback. Test rewritten to hold Caveat at the network until the page settles with the card in view, then let it in and count from there. Evidence commit pushed with a mutation (`SAMPLE_BOX` emptied) and a temporary from-first-paint assertion; next: read that run, revert both, green run.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
