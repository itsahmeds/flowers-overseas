# TASK-623 — Invoice email credit-note test no longer flakes on the order reference

Row: `TASKS.md` → TASK-623. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-623`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### FLAKE-1: invoice-email T-37 fails when the random order reference contains "149"
- Severity: P3 (CI flake)
- Where: `tests/integration/invoice-email.test.ts:827` `expect(text).not.toContain("149")` means "the credit note does not show the full 149 PLN amount", but the email also prints the random order reference, which sometimes contains "149" (seen in TASK-620's run).
- Fix: assert the absence of the formatted full amount (`formatMoney({ amountMinor: 14900, currency: "PLN" }, "en-gb")`, normalised the same way as the line above) instead of the bare digits; a planted full amount must still fail.
- Found by: TASK-620 fixer (PR 822).

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: `tests/integration/invoice-email.test.ts`, `docs/tasks/TASK-623.md`, the TASK-623 row.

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

- 2026-12-10: assertion narrowed to the formatted full amount, cheap gates green, PR #829 open; next is CI on the head.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#829](https://github.com/itsahmeds/flowers-overseas/pull/829). FLAKE-1 is real: T-37 in `tests/integration/invoice-email.test.ts` asserted `not.toContain("149")`, and the email also prints the random order reference (eight Crockford digits from a UUID), which sometimes contains those digits (red in PR 822). The assertion now checks that `formatMoney({ amountMinor: 14900, currency: "PLN" }, "en-gb")` is absent, normalised (NBSP/NNBSP to space) the same way as the 50 PLN `toContain` above it. A planted full amount renders through the same formatter and locale, so it still fails. A throwaway unit probe, deleted after it ran, showed the old check red and the new one green on a reference `FO-1490-…`, and the new check red on a planted `PLN 149.00`. Tests added: none (one integration assertion narrowed). Integration not run locally (no DB, by work order); CI runs it. typecheck, lint and format:check all exit 0. No build slot taken. Nothing handed on.
