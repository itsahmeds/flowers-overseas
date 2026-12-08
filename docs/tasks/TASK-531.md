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

PR 634 (https://github.com/itsahmeds/flowers-overseas/pull/634). QA-05: a start for a `closed` destination with no open basket answers 303 to `/{locale}/checkout?closed={ISO}&product={SKU}` (`closedEntryPath`, `src/modules/checkout/screen.ts`); the page re-reads the mode (`closedEntryScreen`) and draws the closed state the checkout boards already draw ("We are not taking orders for {country} yet.", "Ordering opens soon.", "Back to the flowers" to the product page); with a basket the refusal still goes to the basket. The PDP form is a plain post, so JS-off works and the buy box needed no change. No new key. QA-26: `recipientStepSchemaFor` builds its shape in the form's order, so the summary reads name, address (format order), phone, place, date. Copy: `checkout.referral.firstOrderOnly` and `oneOffer` say "discount" (en; de/pl drafts `source: machine`); both stay in the unreviewed queue for the delegated approval. Tests: unit `checkout-closed-entry.test.tsx` (6, new), `checkout-referral-copy.test.ts` (5, new), `checkout-address.test.ts` (+2, red on main), `checkout-start-never-500.test.ts` (1 updated), `url-pii.test.ts` (2 keys registered); integration `checkout-draft` and `checkout-basket` (exact Location; 57/57 on a scratch PG16). Carry-forward: `tests/unit/url-pii.test.ts` is red on main (5 cases: about 160 unregistered query keys and new dynamic segments from other tasks), not this task's.
