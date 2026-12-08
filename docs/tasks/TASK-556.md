# TASK-556 — Checkout defects found by TASK-208: every step overflows a 390 px screen at 200 % zoom (15 px on step 1 to 76 px on the confirmation; AC-37's zoom case is `test.fail`); the de and pl basket note is still English (`messages/{de,pl}.json` L497); the closed state puts `closed` and `product` in the URL against AC-34's `step`/`line`-only rule; and `deferred-set` is red because `DateTotals.tsx` is not listed

Row: `TASKS.md` → TASK-556. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-556`; keep it current by editing this file, not the row.

## Binding

Four defects in merged checkout work, found by TASK-208 (PR 694, `docs/tasks/TASK-208.md` Result). (1) AC-37: at 200 % zoom on a 390 px screen every checkout step is wider than the screen (15 px on step 1 up to 76 px on the confirmation); find each widening element and fix its cause (min-content widths, fixed sizes, long unbroken strings), never `overflow-x: hidden` on a wrapper; turn the `test.fail` zoom case in `tests/e2e/checkout-gates.spec.ts` into a pass. (2) `messages/de.json` and `messages/pl.json` line 497, the basket summary note, is still English ("Each price includes VAT and delivery to its address."): write de and pl drafts with `reviewed: false` (machine drafts are allowed for non-legal UI copy; this is a price-display line, so keep the meaning exact). (3) AC-34: the closed checkout state uses `?closed=` and `&product=`; only `step` and `line` may appear in a checkout URL, so carry that state another way (server state, a cookie already allowed, or the path) and keep the closed message working with JS off. (4) `deferred-set` is red because `DateTotals.tsx` (PR 685/688) is not in the listed set; list it or load it the way the set requires, reading the test first. Work order `.claude/state/wo-1208.md`. CI is down (GitHub billing): prove locally.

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

- 2026-12-09: (4) already fixed on main by PR 691 (TASK-434 lists `DateTotals.tsx` in
  `NOT_DEFERRED`); `deferred-set.test.tsx` 52/52 green on `origin/main`. (2) de/pl drafts written.
  (3) closed state moved to the `fo_checkout_echo` cookie. (1) causes found with a hide-one-element
  probe at 195 px against a DB-backed dev server and fixed; 0 px overflow on every screen in
  `en-gb`, `pl` and `de`.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

**PR 697.** (1) AC-37: the causes at a 195 px viewport were the footer wordmark (fixed 152 px
beside the mark), the add-on rows (price and an at-least-76 px button beside the name), the recap's
item row (84 px picture), term rows (70 px term) and "You pay" row (a 32 px unbreakable figure),
and long words in narrow columns (de, pl). Fixes: the wordmark shrinks as the header's does; the
rows wrap below `min(8rem,100%)`; `TOTAL_ROW`/`TOTAL_FIGURE` in `modules/ui/checkout/styles.ts`
(figure `clamp(20px,8.25vw,32px)`, 32 px from a 388 px viewport); `CHECKOUT_MAIN`
(`overflow-wrap:anywhere`) on the checkout and confirmation `<main>`. No `overflow-x: hidden`.
At 390 px the layout is unchanged. The zoom case's `test.fail` is gone. (2) de "Jeder Preis enthält
MwSt. und Lieferung an die jeweilige Adresse.", pl "Każda cena zawiera VAT i dostawę pod adres
danego bukietu." (`source: machine`, unreviewed). (3) AC-34: the start route answers a closed
destination with no basket by a 303 to `/{locale}/checkout` and the `fo_checkout_echo` cookie
(`closedEchoCookieHeader`: country code and SKU, `Path=/{locale}/checkout`, 300 s, HttpOnly);
the page draws it on the empty, expired or placed screen only, server-rendered (JS off). The query
schema is `{step, line}`; `url-pii` drops the two exemptions; cookie register prose updated.
(4) already green on main (PR 691). Local proof, no CI (Actions down): build exit 0;
`checkout-gates.spec.ts` against a DB-backed `next start` on 3100: 14 passed, 2 skipped, 4 failed
only as "snapshot doesn't exist" (no baselines committed, as TASK-208 left them), the zoom case
green on both projects; unit 774 passed in the touched files; integration `checkout-draft` and
`checkout-basket` 57 passed.

Carry-forwards:
- **Migration 0069 (TASK-555, on main)** has `SET LOCAL ROLE app_owner` with no `RESET ROLE`, so
  `db:migrate` on a fresh database fails ("permission denied for table schema_migrations") and
  every integration suite that migrates is red. Ran locally with `RESET ROLE;` appended, not
  committed. Wants its own row.
- **`url-pii.test.ts` "twenty-one dynamic segments"** is red on main: `[surface]` under
  `src/app/(dev)/dev/components/spec-018/` is not in its list. Not this task's.
- **`consent.cookies.checkoutEcho.purpose`** speaks of a refused form only; it does not mention the
  closed state. Copy change left to the orchestrator.
- Linux baselines for the checkout, as TASK-208 says.
