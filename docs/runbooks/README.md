# Runbooks

Operational procedures for the top incidents and the setup steps that are done rarely and must not
be improvised. Each runbook is tested at the Phase 1 gate (`plan/09`) and after any change to its
area. `tests/unit/docs.test.ts` fails if a runbook exists but is not listed here.

| Runbook | For |
|---|---|
| [local-setup](local-setup.md) | Clean clone to a running app in under 15 minutes; verifying the task guard; common failures |
| [vercel-setup](vercel-setup.md) | Linking the Vercel project, region `fra1`, Deployment Protection, env vars |
| [railway-cloudflare-setup](railway-cloudflare-setup.md) | Standing the Railway `web` service up on `staging`: config-as-code, the 24 pasted variables, the `STAGING_BASIC_AUTH` wall, the health checks, `pnpm railway:check`, and what is still to verify against the live URL (ADR-0018) |
| [branch-protection](branch-protection.md) | Required checks, merge method and review policy on `main`, and the verifier |
| [payment-fallback](payment-fallback.md) | Switching a destination to Airwallex and back, what stays on each processor, Stripe closure, Airwallex outage, the sandbox proof (spec 014) |
| [payment-webhook-down](payment-webhook-down.md) | Stripe, Mollie or Resend webhooks failing, dead or silent: `webhook.dead`, `webhook.error_rate`, `webhook.silent_24h` |
| [alerts](alerts.md) | The alert index: every alert the app raises with its severity, meaning and runbook, plus the heartbeat and the Sentry rule |
| [alerts-setup](alerts-setup.md) | Founder alert setup (Pushover, aliases, healthchecks.io, Sentry rule, Railway variables), the test alert and the go-live gate, a failed alert channel |
| [contacts](contacts.md) | Vendor support routes as public URLs; florist contacts live in admin |
| [site-down](site-down.md) | The site or a key page failing, a Sentry spike, slow search |
| [search](search.md) | Site search: reading `/admin/search`, a failed insights flush, turning the margin preference off, the Cloudflare cache-bypass and rate-limit rules, when to switch the engine, adding a locale's stop words |
| [payments](payments.md) | Payment alerts: outbox step dead, amount mismatch, refund failed, disputes, unexpected payment states |
| [order-not-accepted](order-not-accepted.md) | A paid order with no florist yes |
| [routing-exhausted](routing-exhausted.md) | No florist left for an order, or a paid order never routed |
| [delivery-at-risk](delivery-at-risk.md) | Delivery day: not out by the afternoon, not delivered by evening, no photo |
| [jobs-stuck](jobs-stuck.md) | Background jobs stuck or failing, an offer past its answer-by time, the heartbeat lost, the close backlog |
| [database](database.md) | Connecting, migrating and rolling back one migration, the nightly backup and its restore check, restoring a dump, Neon branches, the compute cap, cold starts, which write invalidates which cache tag |
| [database-limits](database-limits.md) | Neon usage high, backup not verified, a Neon outage |
| [fx-stale](fx-stale.md) | Exchange rates aging or stale |
| [email-deliverability](email-deliverability.md) | Bounces, spam complaints, a florist unreachable by email, the sign-in email cap |
| [payouts](payouts.md) | A delivered order with no florist payout line |
| [discount-codes](discount-codes.md) | Creating a code, the below-cost and reduction-claim warnings, announcing it, disabling it, reading its cost, what the lawyer and the accountant confirm |
| [finance](finance.md) | Reading the finance overview and a florist's Money tab, what each reason means, backfilling fees, confirming a tax question with its evidence file, what the CSV is and is not, and the florist Relationship record |
| [invoices](invoices.md) | An invoice refused, a stuck render, a hash mismatch, re-issuing, the year's series, the backfill |
| [florist-declines-peak](florist-declines-peak.md) | A partner declines during a peak day |
| [whatsapp-phase1](whatsapp-phase1.md) | Pasting the offer and stop messages of a WhatsApp florist from the founder email (spec 016 W) |
| [csp-enforce](csp-enforce.md) | Enforcing the Content-Security-Policy: what `CSP_REPORT_ONLY=false` enforces and where, reading the Report-Only evidence with the flight-block noise filtered, the per-instance rate-limit caveat, the staging-first flip and the rollback with a Cloudflare purge |
| [analytics-consent](analytics-consent.md) | Turning GA4 on: the consent plumbing, the RoPA-affecting env variable, the verification order, turning it off again |
| [imagery](imagery.md) | Generating, reviewing, deriving and committing product imagery: the Phase-0 ladder and its byte caps, the 2026-09-18 review record, the C2PA carry-forward, replacing an image |
| [monthly-flowers](monthly-flowers.md) | Monthly flowers: the flip preconditions, cancelling a plan, what each plan alert means |
| [seed-catalogue](seed-catalogue.md) | Editing a product, adding a destination's prices, running `seed:check`, reading a `seed:diff`, re-seeding a database safely, and what "never touch `source = 'real'`" means in practice |
| [qa-sweep](qa-sweep.md) | The QA sweep workflow (TASK-578): starting it by label or dispatch, what each job runs, the persona journeys, reading the failed-test summary and artifacts |
| [visual-baselines](visual-baselines.md) | Which platform's screenshots decide pass or fail, refreshing the Linux set from a Mac, the measured 0.1 % threshold, and how a reviewer judges a baseline commit |
| [design-system](design-system.md) | Adding a token or a component, the contrast manifest, `<bdi>` and `mirror-in-rtl`, the gallery, updating a visual baseline, reading the bundle table and a red Lighthouse job |
| [info-and-legal-pages](info-and-legal-pages.md) | Editing, approving and versioning the ten trust and legal pages, publishing a lawyer-reviewed version, the de/pl drafts, the trader-identity flip checklist (the gated pages' axe run and the imprint's baseline, the five legal risks), the go-live copy batch |
| [i18n-translations](i18n-translations.md) | Adding a message key, drafting a locale, reading the reviewed share, handing a locale to a native reviewer, what makes a locale indexable |
| [hreflang-regression](hreflang-regression.md) | Hreflang or canonical regression found in Search Console or the auditor |
| [sitemap-or-robots-broken](sitemap-or-robots-broken.md) | Sitemap or `robots.txt` serving the wrong thing |
| [sla-breach-vendor](sla-breach-vendor.md) | Delivery SLA breached by a fulfilment partner |
| [admin](admin.md) | Admin (spec 012): signing in, granting a role, deactivating a user, onboarding and activating a florist, answering applications, the checkout flags, reading the audit log, a toggle that did not show |
| [florists](florists.md) | The florist side (spec 011): demo members, a demo call, applications and their alert, what is kept and for how long, the Cloudflare rate limit on the form, moving the inbox's address |
| [buyer-sign-in](buyer-sign-in.md) | Sign in with Google and Apple (spec 018): the founder steps, the order of switching on, Cloudflare and the two callbacks, replacing a leaked Apple key, switching a provider off |
| [express-checkout](express-checkout.md) | Express checkout with Apple Pay, Google Pay and Link (spec 013): the Stripe dashboard steps, the lawyer's answer per locale, switching the panel on and off |
| [checkout](checkout.md) | Opening and closing the demo per country, production data before the first demo order, the daily cap, retention per environment, the refused-post echo cookie, what turning the guard off requires, rollback |
| [catalogue](catalogue.md) | The catalogue in admin (spec 012b): the founder setup before the first production edit (backups, the build login, the publish target and token, parity), putting a florist's bouquets on sale, publishing and its refusals, going live and back, the backup warning, reverting the cutover |
| [corridor-content](corridor-content.md) | The country guides and the all-destinations hub (spec 007): editing a guide, reading a `corridor:check` failure, publishing a destination as a data flip, going live in a country, the gates that hold the page, what is owed before the indexing flip |
| [shop-pages](shop-pages.md) | The shop pages (spec 008): how a category or an occasion becomes a page, how a country's shop goes live, reading an existence-rule failure, the listing counts in the CI step summary, the checks owed before go-live |
| [pricing](pricing.md) | Setting and superseding a price, reading a `PricePoint`, stale FX, the 30-day-lowest figure, the mutation → cache-tag map, the checklist for changing a band |
| [referrals](referrals.md) | Switching the referral programme on, voiding a suspicious referral, reading the credit figures, the monthly Search Console check for invite URLs |
| [delivery-calendar](delivery-calendar.md) | The product page's date picker (spec 009): the three picker states, turning a country's calendar on, holiday rows and the coverage runway, cutoffs and zones, peak fees and fully booked dates, what a cached page may say about time, the checks owed before go-live |
| [peak-day](peak-day.md) | Peak days: setting up a peak, what the A2 capacity and A3 readiness emails mean, raising capacity mid-day, closing a date, rerouting after a day off, the 1 Feb checklist |
| [rollback](rollback.md) | Reverting a deploy, a migration or a task |
| [host-failover](host-failover.md) | Moving off Vercel to the Railway + Cloudflare fallback (ADR-0012) |
| [data-breach](data-breach.md) | Personal-data breach: containment, assessment, 72-hour notification |
| [dsar](dsar.md) | Data-subject access, deletion or portability request |
| [basket-reminders](basket-reminders.md) | Basket reminder emails (spec 034): the founder checklist before production, the automatic pause, a buyer asking to stop, rotating `CONTACT_HMAC_SECRET` |
| [fraud-review](fraud-review.md) | Fraud pre-checks and review (spec 021): the pay-step checks, the card-testing pause, the gate before routing and the review queue |
| [reviews](reviews.md) | Reviews (spec 022a): moderating a review, the review alerts and takedown requests |
| [blog](blog.md) | The blog (spec 044): authors and their own-name confirmation, writing and linking, preview, approval, publishing and publishing changes, unpublishing and takedown, withdrawing an author |
| [business-enquiries](business-enquiries.md) | Business enquiries (spec 048): the founder steps before the form opens, reading and answering, spam, retention, rollback |
| [google-merchant-center](google-merchant-center.md) | Google Merchant Center (spec 046): setup, go-live, the weekly check, the feed check and rollback |
