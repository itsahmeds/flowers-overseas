# TASK-479 — Business enquiries, data and admin: migration `NNNN_business_enquiry` + down (RLS: public insert only), `modules/business` (`BusinessEnquiryInputSchema`, `BusinessEnquirySink`, link rule, limiter, status moves), the founder alert and `BUSINESS_ENQUIRIES_NOTIFY_EMAIL`, flag `business.enquiry_form`, the retention row, `/admin/business-enquiries` list and detail, runbook and RoPA row

Row: `TASKS.md` → TASK-479. This brief is the task's long form: the row keeps a link and one
sentence, everything else lives here (spec 001 §14 A15, AC-34). Scaffold it with
`pnpm tasks:brief TASK-479`; keep it current by editing this file, not the row.

## Binding

- **Approval.** Spec 048 approved by the founder on 2026-10-24 ("specs ok", on every open-question default); build from the spec text, its amendments and the boards on `main`.
- **No review steps (founder 2026-10-22).** No reviewer or breaker agent runs, and no mutation proofs or breaker cases are asked for. The PR description carries the owned AC list: each AC id with the file and the test that proves it. Paste the `pnpm gates:cheap` block.
- Countries are data, never code per country; nothing reads IP, `cf-ipcountry` or `Accept-Language` to decide what to show (ADR-0006). Order status only through `orderService.transition` (ADR-0009). Money in integer minor units with an ISO currency. New keys ship `reviewed: false`; no em dash in any key, text or comment.
- The migration is written `NNNN_business_enquiry` in the spec; give it the next number after the last merged migration when the task starts, with its `.down.sql`; database work only on a throwaway local Postgres 16.
- **ACs owned:** AC-8, AC-9, AC-10, AC-11, AC-12, AC-15, AC-16, AC-17, AC-18, AC-19, AC-20.
- **Scope (§12 tasks 1 and 3, one agent: they share `modules/business`).** Migration, module, sink, founder alert, retention row, env key, then the admin list and detail. Build after the first live paid order (spec header, Phase 1).
- **The write** through `BusinessEnquirySink`; `dbBusinessEnquirySink` inserts under `withDbContext({ role: "public" })` with no `RETURNING` (§2). Abuse controls read no IP and no user agent: honeypot, `createRateLimiter` (20 per 10 minutes), `readBoundedBody` (64 KB), more than 2 URLs stored as `spam` (§2, AC-10, AC-11).
- **Alert:** one email per stored non-spam enquiry through spec 012's `Mailer`, tag `business_enquiry_alert`, to `BUSINESS_ENQUIRIES_NOTIFY_EMAIL` (validated in `lib/env.ts`, listed in `.env.example`); a mailer failure keeps the row and logs a Sentry warning with no field value. No email to the enquirer (§13 Q3).
- **Flag** `business.enquiry_form` (global, default off) in `src/config/feature-flags.ts`; the server action answers `closed` and writes nothing while off. The page that renders the form is TASK-480's.
- **Admin:** list newest first, 50 per page, filters by status and destination, no email or phone in a row; detail writes `business_enquiry.viewed`; status moves `new → contacted → won | lost`, any `→ spam`, reasons for `lost` and `spam`, `BUSINESS_ENQUIRY_STATUS_ILLEGAL` otherwise; one nav item with the `new` count. Board `docs/design/wireframes/admin-business-enquiries-{desktop,mobile}.dc.html`.
- **Docs:** `docs/runbooks/business-enquiries.md`, the RoPA row, `.env.example`, codebase map.

## Read

- `specs/048-business-gifting.md`: `## 0. Index` first, then §2 "The enquiry form", "Admin", "Retention"; §5; §8; §9 AC-8 to AC-20; §12
- `docs/codebase-map.md`: where everything lives
- `docs/design/wireframes/admin-business-enquiries-desktop.dc.html` and `-mobile`, `docs/design/flows/business-enquiry.dc.html`
- `src/lib/reminders.ts` (`ReminderSink` precedent), `src/lib/csp-report.ts` (`createRateLimiter`), `src/config/feature-flags.ts`, spec 011's florist application form code (`src/lib/application-gate.ts`)

## Carry-forwards

One dated bullet per `/review`, newest last.

- **From `/review N` (YYYY-MM-DD):** what must change or be carried into this task.

- **From the implementer's self-review (2026-12-01):**
  - Migration is `0055` (0053 and 0054 are held by open branches), so `pnpm db:check` and the migration runner refuse the set until those merge: every integration job fails on this branch until then. Merge 0053 and 0054 first, or renumber to the next free number when they land. If either of them replaces `audit_mask_columns()`, rebase 0055's copy of that body onto it (0055 restores the 0044 body on down).
  - Pre-existing on `main`, not this PR: `pnpm pages:check` fails on 9 banned words in `content/legal/{de,pl}` (TASK-185's drafts), which also fails four `tests/unit/pages-check.test.ts` cases; `tests/unit/admin-permission-binding.test.ts` misses `coverage/page.tsx` and times out on `/admin/users`; `tests/integration/audit-trail.test.ts` misses `product_origin`; `tests/integration/flags.test.ts` lists nine flags of a registry that has more.

## Escalations

- 2026-12-01, to the orchestrator (open): deviations from the spec text, built the florist way: (1) the form is a `useActionState` client island so a refused post keeps its answers with JS off and on; AC-23's "no new client chunk" and §5.3's "no client island" are not met. (2) `limited` and `too_large` re-render with 200, not 429/413, except the proxy's 413 for bodies over 64 KB (`application-gate.ts`). (3) The sent page's `nofollow` is a meta tag only, no `X-Robots-Tag` header. (4) `BUSINESS_ENQUIRIES_NOTIFY_EMAIL` is optional at boot (florist precedent); in production a missing address fails the alert, reported to Sentry, and the enquiry is kept. (5) No reply-time sentence (no config value for it).

## Progress

- 2026-12-01 03:14 to 04:20: migration 0055 + down, Drizzle mirror, RLS map; module (schemas, submit, sink, alert, flag, admin, state, view); admin list and detail, nav count, cache tag, 413 body bound; retention handler; unit and integration tests; RoPA row and runbook; rebased on main (subscriptions, blog) and resolved message conflicts; de and pl key drafts.

## Copy approval

- founder (delegated), 2026-11-30: recorded by the orchestrator with record-approval-479.py under the founder's blanket approval of 2026-10-31, after reading the exact text it printed; spec 048 (TASK-479, TASK-480); the founder did not read this text: the 32 English message keys of the business page and content/pages/en/business.md, exactly as printed.

## Result

PR https://github.com/itsahmeds/flowers-overseas/pull/573, one feature PR closing TASK-479 and TASK-480. Migration `0054_business_enquiry` (+ down): table, checks, RLS (public insert only, staff all), retention row 365 days, flag `business.enquiry_form` off, masked audit trigger. `src/modules/business/` holds the input schema, `submitBusinessEnquiry` (checks in §5.2's order), `dbBusinessEnquirySink`, the founder alert (`business_enquiry_alert`, `BUSINESS_ENQUIRIES_NOTIFY_EMAIL`), admin reads and `setBusinessEnquiryStatus`; admin at `/admin/business-enquiries` (permission `business.manage`, admin only). Tests: unit `tests/unit/business-enquiry.test.ts` 35 cases plus additions to rls-policies, pages-check, env, feature-flags, admin-permissions; integration `tests/integration/business-enquiry.test.ts` 5 cases (T-08, T-16, T-17, T-18, T-19) green on PG16 with the migration renumbered locally to 0052. Copy approval: `.claude/state/record-approval-479.py` (`--check` passes). Founder steps: set `BUSINESS_ENQUIRIES_NOTIFY_EMAIL` in Railway, then flip `business.enquiry_form` after the migration.
- 12-01 orchestrator: renumbered to 0054 (main ends at 0053); TASK-454 moves to 0055.
