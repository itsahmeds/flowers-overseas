# TASK-487 — Referral admin, terms and edge: `/admin/referrals` (settings, readiness, metrics per currency, list, void, disable code), spec 030b's finance lines, `content/legal/{en,en-gb,de,pl}/referral.md`, the cookies page rows and privacy section, the Cloudflare invite rate limit and cache bypass

Row: `TASKS.md` → TASK-487. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-487`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 050 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- **ACs owned:** AC-10, AC-37, AC-38, AC-39, AC-40 (page half), AC-44.
- **Admin** `/admin/referrals` (admin only): settings, switch readiness with the count of delivered live orders, metrics per currency for a date range (no figure adds two currencies; at most 6 queries), the referral list with signals, void a pending referral (reason of at least 10 characters), disable a code. No control creates a grant.
- **Spec 030b's finance view** gains the reduction lines, referral cost, margin per referred order and store credit outstanding (AC-39). Spec 030b is approved with no row on main; if its finance view is not merged when this task starts, ship the rest and leave AC-39 as a carry-forward in this brief.
- **Terms page** `content/legal/{en,en-gb,de,pl}/referral.md` under spec 041's `LegalDocumentSchema` with the sections AC-44 lists, `noindex, follow`, self-canonical, no hreflang, amounts table read from `referral_setting`. Cookies page rows and the privacy section.
- **Edge (AC-10):** the Cloudflare rate limit (30 per 10 minutes per IP on `/*/invite/*`) and cache bypass are set by the founder in the dashboard (or in the founder's Chrome); write the exact rule in `docs/runbooks/referrals.md` and verify on staging.

## Read

- `specs/050-referrals.md`: `## 0. Index` first, then §2.7; §5.3; §6; §8; §9 AC-10, AC-37 to AC-40, AC-44; §12 task 5 and 6
- `docs/codebase-map.md`: where everything lives
- `docs/design/wireframes/admin-referrals-{desktop,mobile}.dc.html`
- `specs/030b-admin-finance-crm.md` (finance view), spec 041's legal document loader, `src/app/admin/`

## Carry-forwards

One dated bullet per `/review`, newest last.

- **2026-12-01 (implementer): AC-39 not built.** Spec 030b's finance view is merged, but it has no
  reduction lines at all yet (`src/modules/admin/finance/margin.ts` computes from the order's
  totals). Owed: the Money panel's "List price" and the two reduction lines above Gross, the
  overview's "Referral cost" and "Store credit outstanding" per currency (the outstanding figure is
  `referralMetrics(...).creditOutstandingMinor`'s query), the order list's "Referred" filter and the
  CSV's two reduction columns. A follow-up row should own it. **Closed 2026-12-01 by PR #582.**
- **2026-12-01 (implementer, PR #582): the overview's referral lines ignore the country and
  florist filters.** "Referral cost" and "Store credit outstanding" are the programme's figures for
  the range (the card says so), as `/admin/referrals` shows them; a per-country split would need a
  spec line. The "Referred" filter means the order's purchase has a referral row of any status.
- **2026-12-01 (implementer): AC-10 is a founder step.** The Cloudflare cache bypass and the
  30-per-10-minutes rate rule on `/*/invite/*` are written in `docs/runbooks/referrals.md` "Invite
  links at the edge", with the staging verification; nothing was set in any dashboard.
- **2026-12-01 (implementer): the terms are drafts pending the lawyer.** `content/legal/*/referral.md`
  ship `inForce: false`, `lawyerReviewed: false`, `reviewed: false` (de, pl `source: machine`), so
  `referralSwitchReadiness` reports `terms_unpublished` and the switch stays refused. Founder: send
  the four drafts with the legal set; the lawyer signs; then `inForce: true`, `effectiveFrom`,
  `lawyerReviewed: true` per locale, and the native de/pl review.
- **2026-12-01 (implementer): the terms' amounts table after a deploy.** No build role reads
  referral data (§5.1 RLS), so the prebuilt terms page prints its "current amounts are shown in your
  account and at checkout" line until its first runtime revalidation (the segment's 3 600 s, or the
  next settings save, which invalidates `referrals:settings`). A post-deploy invalidation of that tag
  would close the gap.
- **2026-12-01 (implementer): readiness counts every registry currency.** `settings_currency` needs a
  `referral_setting` row for all 11 registry currencies (TASK-484's reading of "every currency in
  the currency registry"); the admin can now add the first row for a currency ("not set", **Save**),
  which needs that currency's row in the `currency` table (seeded by `seed/plan.ts`).
- **2026-12-01 (implementer): no admin customer page exists,** so the referral list links the
  friend's first order only, not the customer.

## Escalations

One dated bullet per escalation: the question, who it went to, the answer or `open`.

_None recorded._

## Progress

One line per coherent step, newest last, written by the agent doing the work and pushed with
the commit: what is done, what is next, anything a replacement agent must know. A finisher starts
here.

- 2026-12-01: admin reads and writes (`src/modules/referrals/admin.ts`), settings view, readiness
  wired to the committed terms, the `referral` legal page in four locales with the `[[amounts]]`
  table, `noindex, follow`, no hreflang, the `referrals:settings` tag.
- 2026-12-01: `/admin/referrals` page and actions, nav entry, admin strings; the flags page's
  confirmation for `referrals.enabled`.
- 2026-12-01: integration suite on scratch PG16 and the terms unit suite; privacy sections and the
  cookie notice change log; the credit life follows the setting; terms links use each locale's
  path; runbook edge rules.

- 2026-12-01 (PR #582): AC-39 built: `orderMargin` carries list price and the two reductions,
  the Money panel, the overview's Referrals card (`referralFinance`, one statement over
  `referralMetrics`' own queries, overview at 7 statements), the "Referred" filter, the CSV's
  `friend_offer` and `store_credit` columns, the `referralVat` banner question; the db:check
  snapshot regenerated for 0056. Left: AC-10 (founder's Cloudflare step) and the lawyer on AC-44.

## Result

What shipped, in one paragraph: the PR, the tests added per layer, the numbers a reviewer needs
(budgets, counts), and anything handed to a later task.

PR https://github.com/itsahmeds/flowers-overseas/pull/579. `/admin/referrals` (admin only through
`referrals.view`/`referrals.manage`): the switch with its readiness checklist and delivered-order
count (spec 012's typed-key toggle, refused `not_ready` with the missing items), amounts per
currency (a currency without amounts can be set), the five programme integers, metrics per
currency for a range (3 statements) and the referral list (1 statement), void a waiting referral
with a 10+ character reason kept as the audit reason, disable a code; no control creates credit.
The programme terms `content/legal/{en,en-gb,de,pl}/referral.md` as lawyer-pending drafts, with an
amounts table and three programme rules read from the database at render; `noindex, follow`,
self-canonical, no hreflang, never in a sitemap. The privacy notice's referral section (four
locales, version 0.4.0) and the cookie notice change log (0.3.0). Carry-forwards: TASK-486's two
(the credit life now follows `credit_valid_months`; the share block and B1 terms links now use
each locale's terms path, so `/de` and `/pl` no longer 404). Tests: integration
`tests/integration/referrals-admin.test.ts` (4: AC-37 figures per currency, 4 statements for 12
and 600 referrals, AC-38 void/refusals/audit row/disable/no order change, first amounts for a
currency); unit `tests/unit/referrals-terms.test.tsx` (15: AC-44 sections per locale, AC-40 head,
hreflang, tag paths, the amounts table, no build read, AC-3 drafts not published); the share block
months test in `tests/unit/referral-surfaces.test.tsx`; count updates in
`tests/unit/info-pages-drafts.test.tsx`. Not built: AC-39 (carry-forward above). One clean-env
`next build` in the build slot before ready (the work order's build check).

PR https://github.com/itsahmeds/flowers-overseas/pull/582 (AC-39 and the db:check snapshot):
unit `tests/unit/finance-margin.test.ts` +4 (list price 3000 / offer 333 / gross 2667, nothing
changes from gross down, zero case, CSV columns in GBP and HUF exponents); integration
`tests/integration/referrals-finance.test.ts` (4: T-39 Money figures, overview lines equal to
AC-37's per currency with an expired grant excluded, the Referred filter, 7 statements).
`tests/integration/payments-a7.test.ts` passes on a database migrated to 0056. One clean-env
`next build` in the build slot before ready (the work order's build check).
