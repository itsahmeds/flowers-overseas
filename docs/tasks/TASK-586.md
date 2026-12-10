# TASK-586 — Card message: dir=auto on the product page field and long unbroken messages wrap on the review step and account order page

Row: `TASKS.md` → TASK-586. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-586`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

#### SITE-4: The product page card field has no `dir="auto"`, unlike checkout's
- Severity: P2
- Persona: buyer
- Where: `src/modules/ui/product/CardMessageField.tsx:96-114`; compare `src/modules/ui/checkout/TextAreaWithCounter.tsx:112` (`dir="auto"`) and `src/modules/ui/product/PrintedCardPreview.tsx:109` (`<bdi dir="auto">`)
- Owning spec and AC: spec 003 (RTL), spec 004 §14 A21 clause 5
- What happens: a buyer typing an Arabic or Hebrew message on an LTR page gets the field laid out left
  to right (start-aligned left, trailing punctuation on the wrong side, caret jumps), while the card
  preview beside it renders the same words right to left. Checkout's card field gets this right.
- Proof: `grep -c 'dir=' src/modules/ui/product/CardMessageField.tsx` returns 0.
- Fix: add `dir="auto"` to the `<textarea>` in `CardMessageField`.
- Confidence: high

#### SITE-5: A long unbroken card message overflows its row on the review step and the account order page
- Severity: P2
- Persona: buyer
- Where: `src/app/[locale]/(checkout)/_views/CheckoutView.tsx:982` and `:1134` (`<bdi className="whitespace-pre-line">`); `src/app/[locale]/(account)/account/orders/[reference]/OrderDetailView.tsx:233`
- Owning spec and AC: spec 010 (review step), spec 018 (order detail); spec 003 long-text and RTL handling
- What happens: a card message of up to 200 graphemes with no break opportunity (a long URL, a
  repeated word with no spaces, a run of emoji) cannot wrap: the review row's value cell is
  `minmax(0,1fr)` and no ancestor sets `overflow-wrap`, so the text runs past the cell, over the
  "Change" link and off a 390 px screen (horizontal scroll). The confirmation recap and the PDP preview
  already guard against this with `[overflow-wrap:anywhere]` / `wrap-anywhere`
  (`ConfirmationRecap.tsx:74`, `PrintedCardPreview.tsx:69`); these three places do not.
- Proof: `grep -n "overflow-wrap\|word-break\|wrap-anywhere\|break-word" src/app/globals.css` returns
  nothing; the three elements above carry only `whitespace-pre-line`. Not checked in a browser (no
  build slot for this audit).
- Fix: add `[overflow-wrap:anywhere]` to those three elements (and to the review rows' recipient name
  and address values, which share the row class).
- Confidence: medium

Each fix gets a test that is red before and green after. Work order `.claude/state/wo-1208.md`. Only touch: the product page card field component, the review step and account order view files named, their tests, `docs/tasks/TASK-586.md`, the TASK-586 row.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — the index of where everything lives; then only the area file the task touches
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From the implementer's self-review (2026-12-10), outside this task's Only touch list, same bug class (each needs its own row):**
  the checkout summary panel's card `<p>` has no wrap guard (`src/modules/ui/checkout/OrderSummaryPanel.tsx:183`); the
  florist printout blockquote has `<bdi>` but neither a wrap guard nor `dir="auto"` on the block
  (`src/modules/partners/ui/inbox/parts.tsx:370`); the admin order page's card `<span>` has neither
  (`src/app/admin/(signed-in)/orders/[id]/page.tsx:221`); the account order page's recipient name/address `<dd>` has no
  wrap guard (`OrderDetailView.tsx:212`). The confirmation recap is already guarded; tracking and the emails do not render
  the card message. Not checked in a browser (no build slot under the work order); CI `visual`/`a11y` are the browser check.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: both findings re-proved on main by reading the code; test `tests/unit/card-message-direction-wrap.test.tsx` written (6 red), fix in the three files (6 green). Next: cheap gates one by one, PR.
- 2026-12-10: gates green, map regenerated, draft PR #786 opened, row in_review.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#786](https://github.com/itsahmeds/flowers-overseas/pull/786). Both findings are real on main (`ace0bebb4`): the PDP
`<textarea>` had no `dir`, and the review step's card `<bdi>` (one bouquet and plan) and the account order card `<dd>` carried
only `whitespace-pre-line`. Fix: `dir="auto"` on the PDP textarea, the review card `<bdi>` and the account card `<dd>`;
`[overflow-wrap:anywhere]` on the review card `<bdi>`, the review recipient `<dd>` (both lists) and the account card `<dd>`.
Unit: `tests/unit/card-message-direction-wrap.test.tsx`, 6 cases (6 red before, 6 green after) over Arabic, Hebrew, 200
ZWJ family emoji and 200 unbroken graphemes; `tests/unit/product-card-preview.test.tsx` 14/14. Gates: typecheck, lint,
format:check, i18n:check, check:no-db, codebase:map --check all exit 0. No build, e2e or Playwright run locally (work order).
No new copy keys. Carry-forwards above.
