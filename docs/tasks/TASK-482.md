# TASK-482 — Plan page and plan checkout: `/{locale}/{country}/flower-subscription` (sizes, lengths, first-date grid, per-delivery and total prices, JSON-LD, indexability rules), the subscription draft on the four-step checkout (no add-on row, no express, every date and the plan pre-contract block on step 4), `planReadiness()` and `closed` for a plan in `demo`

Row: `TASKS.md` → TASK-482. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-482`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 049 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-1, AC-2, AC-3, AC-4, AC-6, AC-7, AC-8, AC-29.
- **§15 A-orchestrator-2026-10-25 is binding:** a plan runs the four-step checkout (step 1 recipient with `canServe`, step 2 card message with no add-on row, step 3 buyer details with no express panel, step 4 "Check and pay" with every date, per-delivery price, the one total, VAT by rate and the plan pre-contract block above the pay button). Plans are sold only on the plan page; no product page offers a plan choice and the plan page has no express panel.
- **The plan page** `/{locale}/{country}/flower-subscription` (`blumen-abo`, `subskrypcja-kwiatow`, §13 Q13): sizes, lengths 3, 6, 12, a first-date grid of standard dates at least 2 days ahead, prices from `planPriceProjection` only (TASK-481), "Paid once. No automatic renewal." beside every price (§13 Q15); 404 with `subscriptions.open` off; indexable only when the country is `live`, the flag on and the prose reviewed.
- **Mode:** a subscription draft is never `demo` (`closed` instead); `live` also needs `planReadiness()` (terms and cancellation `covers[]` list `subscription`, `checkout.legal.plan.*` reviewed, flag on).
- **Gates:** axe in four locales, Lighthouse on `/en-gb/poland/flower-subscription` at the PDP budgets, visual baselines in `en-gb`, `pl`, `de`, `/ar-XB` for the page and the checkout plan steps.

## Read

- `specs/049-gift-subscriptions.md`: `## 0. Index` first, then §2 "Price shown = price charged", "Dates and cutoffs", "Buying a plan"; §5.3; §6; §7; §9 AC-1 to AC-4, AC-6 to AC-8, AC-29; §15; Appendix A
- `docs/codebase-map.md`: where everything lives
- `docs/design/wireframes/plan-page-{desktop,mobile}.dc.html`, `checkout-plan-{desktop,mobile}.dc.html`, `docs/design/flows/monthly-flowers.dc.html`
- `specs/010-checkout.md` §14 A-founder-2026-10-25a (four steps), `src/modules/checkout/`, the product page date grid of spec 009

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

### Carry-forwards (TASK-482)

- AC-6, AC-7: built in PR 581 (the Result below); the start route no longer answers a plan's Continue with `plan_checkout_closed` unless the plan is closed.
- AC-3: JSON-LD `Offer` and sitemap entries wait for reviewed plan prose (`content/pages/{locale}/plan.md`); the page is noindex today by `pageIndexability` (reviewed: false).
- AC-29: axe, visual baselines and Lighthouse for the plan page not run (CI's browser jobs).
- `PLAN_PRODUCT_SKU` in `src/config/plans.ts` stands in for a dataset `planEligible` field; country page slot links to the plan page are not added.
- Pre-existing on main (TASK-479/480, not this PR): `tests/unit/seo-indexability.test.ts` lacks `business-sent`/`business`, and `tests/unit/i18n-messages-schema.test.ts`'s namespace list lacks `business`; both fail on origin/main too.

### Carry-forwards (PR 581)

- AC-29, T-07: no e2e, axe or visual baselines for the checkout plan states yet (CI's browser jobs, with the plan page's).
- A plan length with a discount (`PLAN_DISCOUNT_BP` above 0) is refused at start and at step 4: the line's signed quote cannot carry the discount, so `planPriceFor` answers `null` until spec 005's quote does (every length is 0 today).
- A `live` plan is refused at placement (`plan_terms_version_missing`): `subscription.terms_version` needs the version of terms with the plan sections, which do not exist yet; `planReadiness()` keeps `live` closed anyway.
- Spec 021's pay-step pre-check (`prePayCheck`) is purchase-based and does not run for a plan's payment; the 5-attempt cap does not close a plan (an unpaid plan expires through `subscription.expire_unpaid`).
- The plan start replaces the `fo_checkout` cookie: an open basket stays in the database but the browser now holds the plan draft. Spec 049 is silent; a way back to the basket is a later choice.
- A paid plan lands on `/{locale}/plan/{token}` (TASK-483's page), not on `/checkout/done`; no GA4 `purchase` context is stored for a plan (TASK-481's AC-25 escalation stands).
- Pre-existing on main, not this PR: `tests/unit/i18n-messages-schema.test.ts` fails on referrals' `account.credit.*`/`checkout.credit.*` queue entries and the `business` namespace.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: one feature PR with TASK-483 (branch `task/TASK-482-plan-pages`). Started: rows in progress.
- 2026-12-01: plan page (route, view model, buy form island), readiness, start-route closed branch, robots, runbook, de/pl drafts, merge of origin/main; PR 575 ready.
- 2026-12-01 (plan checkout, branch `task/TASK-482-plan-checkout`, PR 581): plan start creates a subscription draft; steps, assessment and screen read the plan's mode, first date and price; Pay places the plan through `subscriptionService.create` and charges `subscription.total_minor` through the Stripe step's `confirmPlan`/`syncPlan`.
- 2026-12-01: step 4 for a plan (every date, per-delivery price, total, VAT by rate, the plan pre-contract block above "Pay {amount} and order"), 12 keys `reviewed: false`; integration suite (7 cases) green on a scratch PG16.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/575 (one feature PR with TASK-483). `/{locale}/{country}/flower-subscription` (`blumen-abo`, `subskrypcja-kwiatow`) is server-rendered behind `subscriptions.open` (404 when off or unreadable): sizes, 3/6/12 lengths offered only when every start has a schedule, the first-date grid (standard days, at least 2 days ahead), total and per-delivery prices with VAT and delivery included, the schedule list, a price line in an `aria-live` region; `planPageModel` in `src/modules/catalog/plan-view.ts:137`. `planReadiness()`/`planCheckoutMode()` in `src/modules/subscriptions/readiness.ts:69,85` (demo becomes closed). Tests: unit plan-page (7), plan-readiness (8), plan-copy (every plan text x en/de/pl), catalog-routes and seo-indexability updated. New buyer copy ships `reviewed: false`; `.claude/state/record-approval-482.py --check` exits 0 (53 keys). No migration. Clean-env build and `budget:client-js` ran in the build slot (see PR). Runbook `docs/runbooks/monthly-flowers.md`.

### Result (PR 581, the plan checkout: AC-6, AC-7)

PR https://github.com/itsahmeds/flowers-overseas/pull/581. The plan page's Continue (`kind: 'subscription'`) now starts a subscription draft (`checkout_draft.kind`, `plan_deliveries`; no migration) and runs spec 010's four steps: step 1 with the plan calendar (standard dates, 2 days ahead, a schedule `planSchedule` accepts), step 2 with no add-on row (none offered, a posted one refused), step 3 (the checkout has no express panel), step 4 with every date, the per-delivery price, the one total, VAT by rate and the plan pre-contract block (what, total and each, how long and no renewal, cancelling, seller, terms and cancel links) above "Pay {amount} and order". The plan's money is the line's signed quote times the deliveries and must equal `planPriceProjection()` (`src/modules/checkout/plan.ts` `planPriceFor`), so step 4, the plan row and the charge read one number. Pay: `subscriptionService.create` under the draft's row lock (`src/modules/subscriptions/checkout.ts`), then the Stripe step's `confirmPlan` (one intent for `subscription.total_minor`, automatic capture); a decline and the return route reconcile the plan's payment (`syncPlanPayment`), and a paid plan lands on its plan page. The web loads `@/modules/subscriptions` through `ensurePlanCheckout()` on the checkout page, the pay actions and the return route (TASK-481's carry-forward). `planReadiness`/`planCheckoutMode` moved to `src/modules/checkout/plan-mode.ts` (the subscriptions barrel re-exports them) with `currentPlanCheckoutMode` (flag off means closed, in `test` too). Tests: integration `tests/integration/plan-checkout.test.ts` (7: money equality, no add-on row, a replayed webhook, a declined card, two tabs, AC-6, the flag off), unit `tests/unit/pay-step.test.tsx` (+1, the plan's block); neighbours pay-step, subscriptions, checkout-basket, plan-readiness, plan-page green. Copy: 12 keys `reviewed: false`; `.claude/state/record-approval-482b.py --check` exits 0 for the 5 `checkout.plan.*` keys; the 7 `checkout.legal.plan.*` keys wait for the lawyer (spec 049 §8, §12; `planReadiness()` reads them).
