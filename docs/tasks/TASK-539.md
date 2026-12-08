# TASK-539 — Tonight's leftover defects

Row: `TASKS.md` → TASK-539. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-539`; keep it current by editing this file, not the row.

## Binding

Tonight's leftover defects: PayStep.tsx:632's second executable inline script (CSP hash), PlanBuyForm.tsx client code inside `src/modules/catalog` (spec 005 AC-3 boundary), the 9 routes with no `@header` page (plan, business sent, reviews), the dead sentence-picker and `OccasionTiles` files and keys, the waitlist email copy outside `messages/en.json`, the email address in `docs/runbooks/local-setup.md:149,158`, `capacity/rows.tsx`'s duplicate occasion-name lookup, the de/pl guarantee-link test expecting English, and the date-row chip test at a 2027-03-24 clock. Specs: `specs/004-design-system-layout.md`, `specs/005-catalogue-pricing-module.md` AC-3, `specs/013` CSP; bugs in merged work. Collected from TASK-522 parts 5 and 6, TASK-398, TASK-432 and TASK-530 reports (2026-12-08); each fix gets a test that fails on main. File:line detail is in `docs/tasks/TASK-522.md` (Result, parts 5 and 6), `TASK-398.md`, `TASK-432.md` and `TASK-530.md` carry-forwards. Work order `.claude/state/wo-1208.md`.

## Read

- `specs/NNN-*.md` — read `## 0. Index` first, then only the sections the ACs name
- `docs/codebase-map.md` — where everything lives
- (the two or three files the deliverable actually touches)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

- **2026-12-08, item 1 (`PayStep.tsx:632`, CSP), to the orchestrator and the founder: open.** Neither
  route the order names works as written. (a) **An external file** (`public/scripts/wallet-slots.js`,
  nonced, flags from a `data-` attribute) was built and green in unit, but `@next/next/no-sync-scripts`
  refuses a parser-blocking `<script src>`, and lint rules may not be disabled; `async` makes React 19
  hoist it into `<head>` (the sibling CSS and `document.currentScript` break) and `defer` runs it after
  parsing, so the first paint can come first and TASK-422's measured CLS (0.258, 557 px) returns.
  (b) **The consent bootstrap** would then probe `ApplePaySession.canMakePayments()` and the Payment
  Request API on every page, before any consent, to serve one checkout step: a payment-capability
  probe in a default-denied consent script is a fingerprinting surface, and the CSS would need a
  ten-rule capability-by-flag matrix. Recommended: amend spec 004 §5.2 (A2's "exactly one application
  inline script") to allow step 3's nonced pre-paint probe, with its body made constant (flags read
  from its own `data-` attribute, as the external file did) so `consent-bootstrap.test.tsx`'s walk can
  list it by name. Nothing for item 1 is in this PR; `consent-bootstrap` stays red until the ruling.

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-08: items 2, 3, 6, 7 fixed with unit tests red on main; items 8 and 9 proved in the slot
  against a build and `next start` pinned to 2027-03-24 09:00 UTC (scratch `--import` preload, not
  committed); item 1 escalated; item 4 left as a carry-forward (size); item 5 found already done.

## Result

PR [#649](https://github.com/itsahmeds/flowers-overseas/pull/649).

| Item | Verdict | Proof |
|---|---|---|
| 1 `PayStep.tsx:632` second inline script | **escalated**, not changed | see Escalations; `consent-bootstrap` still red |
| 2 `PlanBuyForm.tsx` in `modules/catalog` | fixed: `PlanPage` and `PlanBuyForm` move to `src/modules/ui/product/` beside `ProductPage`; the route imports the page by path | `catalog-barrel` (2 cases) red on main, green; `layout-client-graph`, `deferred-set`, `client-message-graph` green |
| 3 nine routes with no `@header` page | fixed: plan status and the three cancel pages draw the tracking header (`plan-status-*`, `plan-cancel-*` boards); the three business sent pages and both reviews routes the out-of-context header, as their siblings | `header-slot` T-03 red on main (38 vs 47), green (84) |
| 4 sentence picker and `OccasionTiles` | **carry-forward** (size) | below |
| 5 waitlist email copy | already done: the confirmation's 8 strings are `emails.waitlist.confirm.*` in `messages/en.json` since TASK-395 (PR 560); TASK-398 searched the spec's singular `email.` | no change |
| 6 `local-setup.md:149,158` address | fixed: the table says "an address you read", the script asks for it | `runbooks-alerts` red on main, green |
| 7 `capacity/rows.tsx` duplicate lookup | fixed: `adminOccasionName()` | new case in `admin-occasion-name.test.ts` (only `occasion-name.ts` reads a `labelKey` under admin) red on main's `rows.tsx`, green |
| 8 de/pl guarantee link expects English | fixed: the case reads the locale's `product.trust.freshness.title` | slot run: main's copy de, pl red; this copy 4/4 green |
| 9 date row "never cuts" at 2027-03-24 | cause: the occasion tag's box bleeds 12 px past its chip (the boards' `.day .tag`), so with Easter on the fifth chip the clipped box failed while "Easter" showed whole (screenshot at 1440); the case now measures the words' text extent | slot run pinned to 2027-03-24: main's copy red at 390/1024/1280/1440 ("Easter"), this copy green twice over; mutation (row width formula removed) red with "Sun 28 Mar", "Mon 29 Mar" |

Gates, one by one: typecheck 0, lint 0, format:check 0, i18n:check 0, check:no-db 0,
codebase:map --check 0; the touched unit files green with `--maxWorkers=2`; clean-env staging
`pnpm build` 0 in the build slot. A second build, pinned to 2027-03-24, ran in the slot for items 8
and 9 (an e2e clock case can only be judged on a served build).

Carry-forwards:
- **Item 4 (sentence picker, `OccasionTiles`), not started: larger than a leftover.** 37 files: the
  four `src/modules/ui/home/` files; the interaction-island chunk that holds only the sentence
  (`deferred/lazyIslands.ts`, `InteractionLoaders.tsx`, the `home-sentence` row of `deferredSet.ts`,
  AC-55's pins in `deferred-set.test.tsx`, `layout-client-graph.test.ts`, `client-js-budget.test.ts`,
  `tests/e2e/deferred-chunks.spec.ts`); the `/api/send/{locale}` route and `api-send-route.test.ts`;
  the ui barrel; the dev gallery (`page.tsx`, `catalog.ts`, `dev-components` e2e and visual);
  `home.sentence.who` in `src/config/honesty.ts` and `voice.ts`; `home.sentence.*` (5 keys) in four
  catalogues, their meta and `file-review.generated.json` (keep `home.occasions.eyebrow`, reused);
  about 12 unit files and `tests/e2e/home.spec.ts`. One task, with a build.
- **Item 5's launch email:** spec 004's `email.waitlist.launch.*` email (one email when a country goes
  live, then `notified_at`) is not built; that is a sender and a job, not a copy move.
- **Seen in the item 9 run, outside this fence:** at 390 the product page scrolled sideways to 752 px
  until the gallery photographs loaded: an unloaded image's alt text widens the gallery
  (`[data-fo-pdp-gallery]`); once loaded, 390. A slow or failed image does the same for a buyer.
