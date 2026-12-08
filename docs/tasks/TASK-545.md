# TASK-545 — Public client boundaries and two stale tests: hand-written type guards (no zod) for `SearchSuggest.tsx:138`, `remembered-country.ts:153` and `analytics/location.ts:47` with the AC-53 scan exempting them by name; the `checkout-referrals` AC-20 test asserts the rendered price-changed notice; `catalog-barrel` and `referral-surfaces` red on main fixed

Row: `TASKS.md` → TASK-545. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-545`; keep it current by editing this file, not the row.

## Binding

Ruling `docs/decisions/2026-12-08-zod-public-client.md` (orchestrator, delegated): spec 004 AC-25 keeps zod out of public bundles, so the three public client reads TASK-544 left (`src/modules/ui/search/SearchSuggest.tsx:138`, `src/modules/ui/shop/remembered-country.ts:153`, `src/modules/analytics/location.ts:47`) get small hand-written type guards, each with a unit test that feeds it bad input; the AC-53 scan exempts those three files by name, with the decision path in a comment. Spec 050 AC-20 binds: change the TASK-484 `checkout-referrals` test to assert the rendered notice `{ status: "reductions_changed", old, new }` with both totals. Also fix `catalog-barrel` and `referral-surfaces`, red on main (read why first; fix code, not the check). Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, `catalog-barrel` (orchestrator, open):** red because TASK-540 (PR #650) added
  `dateSurchargeLabelKey` to `src/modules/catalog/index.ts`, read through the barrel by
  `src/modules/checkout/confirmation.ts` and `src/modules/notifications/emails/buyer-facts.ts`;
  the test's pinned "documented surface" list was not extended. Spec 005 AC-1 names no list (the
  list is the test's own). No code fix exists without breaking those two callers; the fix is one
  line, `"dateSurchargeLabelKey"` after `"dateSurcharges"` in the test's list. Not edited: the
  order says fix code, not the check. Ruling needed.
- **2026-12-08, `referral-surfaces` AC-41 (orchestrator, open):** red because TASK-538 (PR #645)
  recorded delegated approvals for en `checkout.referral.firstOrderOnly` and
  `checkout.referral.oneOffer`; the test pins `reviewed === false`. Spec 050 AC-41: "Every new
  buyer key exists in en, en-gb, de and pl with `reviewed: false`". The sibling tests use
  `unreviewedOrDelegated` (`tests/unit/support/approval.ts`), but its `DELEGATED` pattern wants
  "with record-approval-NNN.py", which TASK-538's 71 rows do not carry. Options: switch the test
  to `unreviewedOrDelegated` and accept TASK-538's wording in `DELEGATED`, or re-record the two
  rows in the script wording. Both change the check or the approval record. Ruling needed.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: guards and `PUBLIC_CLIENT` scan list done; AC-20 test amended and green on scratch
  PG16; map regenerated; staging build 0. `catalog-barrel` and `referral-surfaces` escalated.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR [#666](https://github.com/itsahmeds/flowers-overseas/pull/666). Three hand-written guards, no
zod, no `as`: `isSuggestItem` (`SearchSuggest.tsx`, every row before it renders; kind, non-empty
label, same-origin path href with no query), `isPricesDocument` (`remembered-country.ts`, the
whole prices document before `applyPrices`), `isAllowedQueryKey` (`analytics/location.ts`). The
AC-53 scan gains a third list, `PUBLIC_CLIENT`, naming exactly those three files with the ruling's
path; it fails on a listed file that is gone or has no raw input left (two fixture cases).
`zod-boundaries` 1 red to green (3 raw to 3 exempt). New `tests/unit/public-client-guards.test.ts`
(41 cases, each bad input one fault at a time, plus the live prices route through the guard);
`search-suggest` asserts every route row passes the guard; `remembered-country` asserts a
malformed 200 leaves the page as served. `checkout-referrals` AC-20 now asserts
`{ kind: "render", state: { status: "reductions_changed", old, new } }` with 144.00 and 149.00 PLN
derived from the seen total (4/4 green on a scratch PG16). Bundle (esbuild + Brotli, per file):
SearchSuggest +127 B, remembered-country +180 B, location +23 B; `budget:client-js` 0 after the
clean-env staging build (0, in the build slot). `catalog-barrel` and `referral-surfaces`
escalated above, not changed. `codebase-map` size case red as on main.
