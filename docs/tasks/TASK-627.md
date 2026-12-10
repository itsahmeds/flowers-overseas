# TASK-627 — Product page: card message first, no buttons without a date, message carried to checkout

Row: `TASKS.md` → TASK-627. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-627`; keep it current by editing this file, not the row.

## Binding

Founder, 2026-12-10 overnight: "test everything... check for bugs... fix them" and "log all the issues, you will also fix them as well". The orchestrator wrote this row from the sweep finding(s) below under the blanket approval of 2026-10-31 (recorded as delegated). Re-prove each finding on current main first; if it is not real, say so in ## Result and stop.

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

- 2026-12-10: the approval ledger entry for the new key `product.card.carried` (en, hash `6e37b483f274cfeb01fc47a332da7ce6a03ee7aeb65332003d2f544b2f806683`) was not written: the session's permission check refused the implementer's run of the `record-approval-608.py`-style script. To the orchestrator: run `python3 /private/tmp/claude-501/s/715755155712/scratchpad/record-approval-627.py` from the worktree root, then `pnpm review:index` and prettier on `seed/data/attestations.json`, and push to this branch. **Answered 2026-12-10 by the orchestrator:** no retry and no script run; `product.card.carried` stays in `AWAITING_FOUNDER_REVIEW` and ships unreviewed (the founder's copy queue).
- 2026-12-10: **spec conflict, to the orchestrator.** Spec 004 AC-46 (product half, T-51 in `tests/e2e/product-v3.spec.ts`) requires the primary action inside the viewport at 1280 x 800, 1440 x 900 and 1512 x 945. Spec 009 -10d clause 3 / AC-40 put the card fieldset (200 px printed card above a 152 px field) before the buttons, and the `d1210` desktop board's drawn choice (3) says "the buttons move down by the fieldset (about 370 px)". Both cannot hold: the CI baseline shows the first button below the fold at 1440 x 900 (`product-desktop-first.png`). Built to the board; T-51's desktop "action in view" assertion is left as written and is expected red. Options: (a) amend AC-46's product half to "H1, price, sizes" on desktop; (b) a side-by-side card row on desktop (still about 260 px, the button still misses 800 and 900). **Ruled 2026-12-10 by the orchestrator:** spec 004 A-orchestrator-2026-12-10o (merged on main). On desktop the first screen holds the H1, price and size control plus the top edge of the next buy-column control. T-51 asserts that.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-10: worktree `../fo-wt-627` on `task/TASK-627-pdp-message-buttons`; BUILD-1 re-proved on main (`ProductPage.tsx`: the textarea has no `name` and sits after the buy buttons outside the form; preview renders "Add to basket"; the form is GET). Next: start route `cardMessage`, select route, page order, tests.
- 2026-12-10: source done (start route `cardMessage`, `/api/product/select`, card fieldset in the buy form, purchase controls only with a date, bar rules); unit tests for AC-39/40/41/109 green with mutation reds; integration test `checkout-card-carried` written (DB, CI).
- 2026-12-10: visual baselines run 48554937420 (`visual:baselines` label) looked at; the seven product images this change moves are committed (`product-desktop-first`, `-ar-XB`, `-addons`, `-summary`, `product-mobile-bar`, `-addons`, `-summary`); 29 other images differ by sub-pixel noise or by main's de/pl translations (TASK-625) and are not this task's.
- 2026-12-10: e2e `pdp-card-carried.spec.ts` (T-46, T-47, T-48 preview, T-109) and the five e2e specs that pressed "Add to basket" in preview or expected the card below the buy section brought to the new page; rebased on main; cheap gates green.
- 2026-12-10: CI run 48559254637 read; fixed what was this task's (select route parsed whole for the zod scan; island back under its 160 B growth by fixing four rows; barrel, utility and review-queue lists; the integration test completes each line's step 2 before the next; two e2e specs drawn on the old card layout; commit headers). Rebased on main after TASK-628; baselines run 48569184050 viewed, `product-desktop-ar-XB` re-committed on the new header.
- 2026-12-10: CI run 48572913523 read. The only red case that is this task's is T-51's desktop action-in-view (the escalated AC-46 conflict). Everything else red also fails on TASK-638's run 48572298074 on the same main (de/pl visuals, picker row, consent `/de`, pl checkout screenshots, `admin-scans`, i18n crawl on the florist page, header notice bar), or is the morph LCP timing that PR 847 addresses.
- 2026-12-10: rebased on main with A-orchestrator-2026-12-10o; T-51 now asserts the H1, price and sizes in view plus the top edge of the date control (or the card field) on desktop.

## Result

PR [#838](https://github.com/itsahmeds/flowers-overseas/pull/838). The product page's card message is a named field inside the buy form, between the date picker and the buy buttons, with `product.card.carried` under it; the form posts (never GET): the buy buttons to `/api/checkout/start`, which now reads `cardMessage` (NFC, 200 graphemes, control characters refused, blank = none) into the new basket line's `card`, so step 2 opens with it filled; "Update" to the new `/api/product/select`, which answers 303 to the product page with `?tier` and `?date` only. Buy buttons appear only with a date to pick: preview shows "Try a demo order" alone (flow and bar, with the price); live with nothing selectable shows no buttons and the next-date line (60-day cap); the phone bar keeps the action in the first screen. Tests: unit 27 new (`pdp-buy-controls` 13, `checkout-start-card` 10, `product-select` 4) plus 7 updated unit files; integration 2 cases x locales (`checkout-card-carried`, PG16 in CI); e2e `pdp-card-carried` (T-46/T-109 in en-gb and pl, JavaScript on and off, flow and bar; T-47 at 390 and 1440; T-48 preview) and 5 e2e specs updated. No local build or Playwright (work order): CI and the `visual:baselines` run are the browser proof. Notes for a reviewer: (1) the desktop "more" grid now has the add-ons beside an empty cell where the card section was (literal board reading); (2) a live page whose dates are closed for a reason other than capacity keeps the calendar's own notice, and the next-date line shows only for "all booked"; (3) `product.card.carried` ships unreviewed in the founder's copy queue (`AWAITING_FOUNDER_REVIEW`), as the orchestrator ruled; (4) T-51 asserts spec 004 A-orchestrator-2026-12-10o (AC-46's desktop clause as amended to settle this task's escalation).
