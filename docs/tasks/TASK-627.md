# TASK-627 — Product page: card message first, no buttons without a date, message carried to checkout

Row: `TASKS.md` → TASK-627. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-627`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in - 2026-12-10: source done (start route `cardMessage`, `/api/product/select`, card fieldset in the buy form, purchase controls only with a date, bar rules); unit tests for AC-39/40/41/109 green with mutation reds; integration test `checkout-card-carried` written (DB, CI). Next: e2e (T-46, T-47, T-48, T-109) and the e2e specs that pressed "Add to basket" in preview.

## Result and stop.

#### BUILD-1: product page buttons, card message field and carry into checkout (specs 009 -10d/-10k, 010 -10e, 004 -10f; boards of PR 836)
- Build exactly the boards `wireframes/product-desktop`, `product-mobile`, `checkout-desktop`, `checkout-mobile` (`d1210` blocks): card message above Add to basket, phone sticky bar keeps the buy action, no buy buttons when no date can be picked with the next-date line, demo kept on preview, the message carried into checkout's card step by POST (never in a URL), "Use this date" posts with a 303. New copy `product.card.carried` is approved (orchestrator, delegated 2026-12-10); record it with the repo's approval ledger.

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the product page and checkout card-step files the boards name, their message keys and meta, their tests and baselines, `docs/tasks/TASK-627.md`, the TASK-627 row.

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

- 2026-12-10: worktree `../fo-wt-627` on `task/TASK-627-pdp-message-buttons`; BUILD-1 re-proved on main (`ProductPage.tsx`: the textarea has no `name` and sits after the buy buttons outside the form; preview renders "Add to basket"; the form is GET). Next: start route `cardMessage`, select route, page order, tests.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
