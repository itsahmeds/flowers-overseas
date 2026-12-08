# TASK-136 — Chrome density pass: the home and every listing page spend **377 px** of a laptop viewport on navigation before `main` begins — a utility strip (44 px), the header block with the locale row, logo row and always-expanded search (132 px), and the category row (29 px), plus the finder. Compress the stack against the competitor benchmark in `plan/02` §1/§15 without losing a fact: fold four locale links + the currency chip into one control, collapse search to an icon that expands, and move the honest `datesPending` line out of the highest-value pixels while keeping it crawlable and on the page. **Artboards in `docs/design/` first** (CLAUDE.md, TASK-059) — no page is redrawn from a description. Founder review of the drawings before any code

Row: `TASKS.md` → TASK-136. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-136`; keep it current by editing this file, not the row.

## Binding

- **The measurement this task exists for**, taken 2026-09-18 on the running dev server at
  `/en`, laptop viewport: `main` begins **377 px** down the page. The stack, top to bottom:

  | Band | Height | What is in it |
  |---|---|---|
  | Utility strip | 44 px | `nav.utility.datesPending` ("Delivery dates are not open yet") · help and WhatsApp number |
  | Header block | 132 px | four locale links printed separately (`English`, `English (UK)`, `Deutsch Beta`, `Polski Beta`) + a currency chip · hamburger · wordmark · account · basket · an always-expanded search field |
  | Category row | 29 px | Our selection · Bouquets · Roses · Plants · Occasions |

  Competitor headers in the `plan/02` §1 and §15 study run at roughly half that. 42 % of a laptop's
  first screen is navigation before a visitor sees anything we sell.
- **What may not be lost.** Every fact currently in the chrome stays on the page and stays
  crawlable: the four locales and the currency remain reachable and server-rendered (spec 003, and
  `alternatesFor()` depends on nothing here), the honesty line stays (spec 004 §14 A19 / TASK-120 —
  it may **move**, it may not disappear, and it may not become a claim we cannot keep), and the
  category row's `our-selection` id is fixed by spec 008 AC-9. Nothing here weakens AC-15's ban on
  ratings, reviews, counts or partner names.
- **Three changes to draw and argue**, each optional if the drawing disproves it: fold the four
  locale links and the currency chip into **one** control; collapse the search field to an icon that
  expands (keeping a server-rendered form for no-JS and for crawlers); move the `datesPending` line
  out of the top band into the finder or the trust strip, where it answers a question the visitor is
  actually asking at that moment.
- **Artboards first, and the founder reviews the drawings before any code exists.** `CLAUDE.md`'s
  TASK-059 rule: `docs/design/` is the design source of truth and no page is built from a
  description. Draw the current state and the proposed state side by side so the founder is
  comparing, not imagining. Only after the founder picks does any component change.
- **Sequenced after TASK-080 on purpose.** Until the photographs are committed every image slot is a
  grey placeholder, which is doing a large share of the damage the founder is reacting to. Judging
  density against placeholders would over-correct the layout and then look sparse once the
  photographs land. Re-measure the 377 px with imagery in place and record the new number in
  `## Result` before changing anything.
- **Prove it did not cost anything.** Re-run the chrome honesty sweep across four locales; hold the
  client-JS budget (an expanding search must not ship a new island beyond its own toggle — measure
  it in Brotli bytes); keep axe clean including the focus order through whatever control replaces
  the locale row; keep CLS at 0 across the header (a collapsing search that reflows is worse than
  the field it replaced). Record the before and after pixel heights in `## Result`.

## Read

_None recorded._

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

- **2026-12-02, designer (design half).** Re-measured today's chrome from the code on `main`
  (`fc322f410`), not from a server: the band heights are fixed CSS, not content, and the e2e
  header suite pins the same numbers. No server was started.

| Band | Desktop 1440 x 900 (from `xl`) | Phone 390 x 844 (below `md`) | Source |
|---|---|---|---|
| Utility strip (`data-fo-header-band="utility"`) | **62 px**: 9 + 44 + 9, the 44 px link targets set it; the price claim and the promise, the help line, the four locale links, the currency | **0**: `max-md:hidden`, its contents are in the Menu | `SiteHeader.tsx` L324-404, `NoticeBar.tsx` (`md:py-[9px]`, links `min-h-(--target-min)`) |
| Masthead row | **64 px**: logo, search field (240 to 480 px, already inline, no row of its own), Sending to, end items, Basket | **64 px**: logo, Basket, Menu | `grid-rows-[64px_auto]` L423 |
| Search row | none on desktop | **57 px**: 1 px rule + 6 + 44 px field + 6 | L449 `min-h-[57px]`, `HeaderSearch.tsx` L72 `h-[44px]` |
| Rule + category row (six mega menu items) | **1 + 48 px** | none (in the Menu) | L464 `min-h-[48px] border-t` |
| Header rule (`border-b`) | **1 px** | **1 px** | L408 |
| **`main` begins at** | **176 px** (sticky header 114) | **122 px** | `HEADER_STICKY_HEIGHTS` in `header-model.ts`; `tests/e2e/header.spec.ts` L78-90 pins 62, 114, 122 |

  Against the dispatch's bar (`main` at 200 px or less on desktop, 150 px or less on a phone), the
  chrome already passes: 176 and 122, down from September's 377. The three drawn changes are
  mostly done or moot: the `datesPending` line is gone (spec 004 §14 A23 clause 12, TASK-193; the
  honesty now sits on the pages as N1 to N7), desktop search already sits in the masthead row, and
  the separate locale row is gone, with the four locales and the currency now in the one 62 px strip.
  **No boards drawn**, per the dispatch's stop rule. Possible further savings, not drawn and not
  proposed: folding the strip's four locales and currency into one control inside the masthead
  would remove the 62 px strip (desktop 114), and a phone search icon would save 57 px (phone 65);
  neither is needed to meet the target.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

**Design half closed with no boards (2026-12-02).** Today's chrome already meets the target: `main`
begins at **176 px** on desktop 1440 x 900 (utility strip 62 + sticky header 114: masthead 64,
rule 1, category row 48, rule 1) and at **122 px** on a phone 390 x 844 (masthead 64, search row 57,
rule 1; no strip, no category row), against September's 377 px. Band table and sources in
`## Progress`. Every "What may not be lost" fact still stands in today's code: the four locales and
the currency are server-rendered in the strip (desktop) and the Menu (phone), `our-selection` is
untouched, and the dates-pending line was removed by spec 004 §14 A23 clause 12, not by this task.
No component change follows from this task unless the founder asks for the optional savings named
in `## Progress`.
