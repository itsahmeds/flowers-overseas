# TASK-573 — Orchestrator rulings of 2026-12-09 on TASK-544 and TASK-539's open escalations, applied: merchant-feed term 6 (feed item at the surcharged total), checkout-referrals AC-20 (test asserts the price-changed notice), zod in public client code (AC-53 exemption with hand guards), PayStep's pre-paint wallet probe (spec 004 §5.2 A2 amended)

Row: `TASKS.md` → TASK-573. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-573`; keep it current by editing this file, not the row.

## Binding

The founder said "Yes, rule on them" on 2026-12-09. The orchestrator rules, under that word and the blanket approval of 2026-10-31. Add each ruling to its spec as a dated amendment (`A-orchestrator-2026-12-09x`, the founder's words quoted), using the words below, then make code and tests follow it. Each test must be red before and green after.

1. **Merchant feed, peak dates (spec 046 T-10 vs spec 024 AC-11).** Spec 024 AC-11 and the rule "price shown = price charged, schema price = visible price" win. A view whose preselected date carries a surcharge yields an item at the visible total including the surcharge, equal to `productOfferNode(view).offers.price`. It does not yield `no_offer`. Amend 046 T-10 and §8 to say so. Code unchanged; fix `tests/unit/merchant-feed.test.ts` term 6. The founder's open question (standard price instead of peak price in the feed, spec 046 Q8 / spec 009 by 1 February 2027) stays open and is noted in the amendment.
2. **Referral price change (spec 050 AC-20).** The code matches the spec. Amend the TASK-484 test so it asserts the rendered `reductions_changed` notice with both totals and no writes, not a redirect.
3. **Zod in public client code (spec 001 AC-53 vs spec 004 AC-25).** AC-25 wins: zod stays out of public client bundles. AC-53's scan gets a named exemption list for public client files. The three files are `SearchSuggest.tsx`, `remembered-country.ts` and `analytics/location.ts`. Each must parse with a small hand-written guard (typeof and shape checks, unknown input rejected) that has its own unit test. `zod/mini` is not used. Amend AC-53 to say so.
4. **PayStep wallet probe (spec 004 §5.2 A2).** Amend A2: "exactly one application inline script on every page, plus, on checkout step 3 only, one nonced pre-paint wallet probe whose body is constant and reads its flags from its own `data-` attribute". Payment-capability probing never runs in the consent bootstrap or on any other page. `tests/unit/consent-bootstrap.test.tsx` lists the probe by name and fails on any third script. Keep TASK-422's no-shift first paint.

Do not touch `catalog-barrel`, `admin-scans`, the codebase-map size limit or the legal markdown. Work order: `.claude/state/wo-1208.md`.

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

_Not started._

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

_Pending._
