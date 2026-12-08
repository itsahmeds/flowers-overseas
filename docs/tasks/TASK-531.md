# TASK-531 — A closed checkout says so

Row: `TASKS.md` → TASK-531. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-531`; keep it current by editing this file, not the row.

## Binding

Fix the defects named in the row, each exactly as `docs/audits/qa-2026-12-08.md` records it (evidence, URL, viewport, owning file). Specs: `specs/010-checkout.md`, `specs/009-product-page-date-picker.md`; bug in merged work. Blocker for buying (QA-05): the buy box does nothing on a seeded Poland; no partner or florist language in the message. Each fixed QA id gets a test that fails on main and passes after the fix. Founder request 2026-12-08: "each and every bug is gone". Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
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

- 2026-12-08 (FIX531): QA-05: a closed start with no open basket now answers 303 to `/{locale}/checkout?closed={ISO}&product={SKU}` (`closedEntryPath`), and the page draws the existing closed state ("We are not taking orders for {country} yet.", "Ordering opens soon.", "Back to the flowers") after re-reading the mode (`closedEntryScreen`), so a stale URL for an open country draws nothing. No new key. QA-26: step 1's schema shape now follows the form (format fields with name and phone where the format puts them, then place, note, date), so the summary lists errors in form order. Referral notes reworded to "discount" (en, de/pl drafts). Next: gates, build in the slot, PR ready.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
