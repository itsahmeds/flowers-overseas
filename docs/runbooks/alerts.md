# Runbook: the alert index

| Field | Value |
|---|---|
| Severity | P1, P2 and P3, per alert below |
| Detect | `raiseAlert` (spec 025): every alert has a row in `/admin/alerts`, a push by severity and an email |
| Owner | founder (on-call) |
| Spec | 025 §5.2, §5.7 (TASK-490); earlier detail of the routing alerts now lives in `routing-exhausted.md`, `jobs-stuck.md` and `email-deliverability.md` |
| Last tested | none yet (fill at the Phase 1 gate) |

One row per alert the app can raise (`ALERT_REGISTRY`, `src/modules/ops/registry.ts`), plus the two
that come from outside the app. **P1** pages now (Pushover emergency, repeats until acknowledged, and
email). **P2** tells you today (Pushover high, and email; held overnight in quiet hours unless an order
is at risk). **P3** waits for the daily summary. A test-mode order never goes above P2.
`tests/unit/runbooks-alerts.test.ts` fails when a registry name has no row here or a link below does
not resolve.

Open an alert from its push or email: `/admin/alerts/{alertId}` shows the context, every push and
email sent, the runbook link, and Acknowledge and Resolve. Setup and the test alert:
[alerts-setup](alerts-setup.md). Vendor contacts: [contacts](contacts.md).

## Alerts raised by the app

| Alert | Severity | What it means | Resolves | Runbook |
|---|---|---|---|---|
| `webhook.dead` | P1 (stripe), P1 (mollie), P2 (resend) | Payment or email webhook stopped processing | by hand in `/admin/alerts` | [payment-webhook-down.md#webhook-dead](payment-webhook-down.md#webhook-dead) |
| `webhook.error_rate` | P1 | Webhook errors above 2 % in 10 minutes | by the monitor after 2 clear runs | [payment-webhook-down.md#webhook-error-rate](payment-webhook-down.md#webhook-error-rate) |
| `webhook.silent_24h` | P1 | No Stripe webhook for 24 hours | by the monitor after 2 clear runs | [payment-webhook-down.md#webhook-silent-24h](payment-webhook-down.md#webhook-silent-24h) |
| `outbox.dead` | P1 | An order step failed for good | by hand in `/admin/alerts` | [payments.md#outbox-dead](payments.md#outbox-dead) |
| `payment.amount_mismatch` | P1 | Payment amount does not match the order | by hand in `/admin/alerts` | [payments.md#payment-amount-mismatch](payments.md#payment-amount-mismatch) |
| `payment.paid_not_routed` | P1 | Paid order not sent to a florist | when the order leaves the at-risk state | [routing-exhausted.md#payment-paid-not-routed](routing-exhausted.md#payment-paid-not-routed) |
| `payment.refund_failed` | P2 | Refund failed | by hand in `/admin/alerts` | [payments.md#payment-refund-failed](payments.md#payment-refund-failed) |
| `payment.provider_unavailable` | P1 | A payment processor keeps failing | by hand in `/admin/alerts` | [payments.md#payment-provider-unavailable](payments.md#payment-provider-unavailable) |
| `payment.ledger_mismatch` | P2 | Payments differ from the processor's records | by hand in `/admin/alerts` | [payments.md#payment-ledger-mismatch](payments.md#payment-ledger-mismatch) |
| `payment.dispute_opened` | P2 | Card dispute opened | by hand in `/admin/alerts` | [payments.md#payment-dispute-opened](payments.md#payment-dispute-opened) |
| `payment.unexpected_hold` | P2 | Payment held unexpectedly | by hand in `/admin/alerts` | [payments.md#payment-unexpected-hold](payments.md#payment-unexpected-hold) |
| `payment.unexpected_cancel` | P2 | Payment cancelled unexpectedly | by hand in `/admin/alerts` | [payments.md#payment-unexpected-cancel](payments.md#payment-unexpected-cancel) |
| `payment.captured_after_close` | P2 | Payment captured after the order closed | by hand in `/admin/alerts` | [payments.md#payment-captured-after-close](payments.md#payment-captured-after-close) |
| `payment.dispute_outside_machine` | P2 | Dispute on an order in an unexpected state | by hand in `/admin/alerts` | [payments.md#payment-dispute-outside-machine](payments.md#payment-dispute-outside-machine) |
| `payment.refund_state_mismatch` | P3 | Refund state does not match Stripe | by hand in `/admin/alerts` | [payments.md#payment-refund-state-mismatch](payments.md#payment-refund-state-mismatch) |
| `payment.refund_exceeds_captured` | P2 | Refund asked for more than was captured | by hand in `/admin/alerts` | [payments.md#payment-refund-exceeds-captured](payments.md#payment-refund-exceeds-captured) |
| `risk.card_testing_suspected` | P1 | Many declined card payments in 10 minutes; new payments paused for 30 minutes in live | by hand in `/admin/alerts` | [fraud-review.md#risk-card-testing-suspected](fraud-review.md#risk-card-testing-suspected) |
| `routing.no_partner` | P1 | No florist left for an order | when the order leaves the at-risk state | [routing-exhausted.md#routing-no-partner](routing-exhausted.md#routing-no-partner) |
| `routing.sla_overdue` | P1 | Florist offer overdue | when the order leaves the at-risk state | [jobs-stuck.md#routing-sla-overdue](jobs-stuck.md#routing-sla-overdue) |
| `notifications.florist_bounce` | P2 | Email to a florist bounced | by hand in `/admin/alerts` | [email-deliverability.md#notifications-florist-bounce](email-deliverability.md#notifications-florist-bounce) |
| `order.not_accepted` | P2 | Order not accepted by a florist yet | when the order leaves the at-risk state | [order-not-accepted.md#order-not-accepted](order-not-accepted.md#order-not-accepted) |
| `order.dispatch_at_risk` | P2 | Delivery today not out yet | when the order leaves the at-risk state | [delivery-at-risk.md#order-dispatch-at-risk](delivery-at-risk.md#order-dispatch-at-risk) |
| `order.not_delivered` | P1 | Delivery today not done by evening | when the order leaves the at-risk state | [delivery-at-risk.md#order-not-delivered](delivery-at-risk.md#order-not-delivered) |
| `order.photo_missing` | P3 | Delivered order has no photo | when the order leaves the at-risk state | [delivery-at-risk.md#order-photo-missing](delivery-at-risk.md#order-photo-missing) |
| `jobs.backlog` | P1 | Background jobs are stuck | by the monitor after 2 clear runs | [jobs-stuck.md#jobs-backlog](jobs-stuck.md#jobs-backlog) |
| `jobs.failed_spike` | P2 | Many background jobs failed | by the monitor after 2 clear runs | [jobs-stuck.md#jobs-failed-spike](jobs-stuck.md#jobs-failed-spike) |
| `site.down` | P1 | Site is down | by the monitor after 2 clear runs | [site-down.md#site-down](site-down.md#site-down) |
| `site.page_failing` | P2 | A key page is failing | by the monitor after 2 clear runs | [site-down.md#site-page-failing](site-down.md#site-page-failing) |
| `fx.stale` | P2 | Exchange rates are stale | by the monitor after 2 clear runs | [fx-stale.md#fx-stale](fx-stale.md#fx-stale) |
| `fx.aging` | P3 | Exchange rates will go stale soon | by the monitor after 2 clear runs | [fx-stale.md#fx-aging](fx-stale.md#fx-aging) |
| `email.bounce_rate` | P2 | Email hard bounces above 4 % | by the monitor after 2 clear runs | [email-deliverability.md#email-bounce-rate](email-deliverability.md#email-bounce-rate) |
| `email.complaint` | P3 | Email marked as spam | by hand in `/admin/alerts` | [email-deliverability.md#email-complaint](email-deliverability.md#email-complaint) |
| `db.usage_high` | P3 | Database usage is high | by the monitor after 2 clear runs | [database-limits.md#db-usage-high](database-limits.md#db-usage-high) |
| `db.backup_failed` | P2 | Database backup not verified | by the monitor after 2 clear runs | [database-limits.md#db-backup-failed](database-limits.md#db-backup-failed) |
| `alerts.channel_failed` | P1 | An alert channel failed | by the monitor after 2 clear runs | [alerts-setup.md#alerts-channel-failed](alerts-setup.md#alerts-channel-failed) |
| `alerts.test` | P1 | Test alert | by hand in `/admin/alerts` | [alerts-setup.md#alerts-test](alerts-setup.md#alerts-test) |
| `analytics.value_mismatch` | P2 | Order lines do not add up to the amount charged | by hand in `/admin/alerts` | [analytics-consent.md#analytics-value-mismatch](analytics-consent.md#analytics-value-mismatch) |
| `analytics.rejected` | P3 | Google Analytics refused a purchase or refund | by hand in `/admin/alerts` | [analytics-consent.md#analytics-rejected](analytics-consent.md#analytics-rejected) |
| `invoice.refused` | P2 | Invoice could not be issued | by hand in `/admin/alerts` | [invoices.md#invoice-refused](invoices.md#invoice-refused) |
| `invoice.nbp_failed` | P2 | NBP exchange rate unavailable for an invoice | by hand in `/admin/alerts` | [invoices.md#invoice-nbp-failed](invoices.md#invoice-nbp-failed) |
| `invoice.render_overdue` | P3 | Invoice PDF overdue | by hand in `/admin/alerts` | [invoices.md#invoice-render-overdue](invoices.md#invoice-render-overdue) |
| `invoice.render_dead` | P2 | Invoice PDF failed for good | by hand in `/admin/alerts` | [invoices.md#invoice-render-dead](invoices.md#invoice-render-dead) |
| `payouts.line_missing` | P2 | Florist payout line missing | by hand in `/admin/alerts` | [payouts.md#payouts-line-missing](payouts.md#payouts-line-missing) |
| `reviews.pending_overdue` | P3 | A review waiting more than 72 hours | by hand in `/admin/alerts` | [reviews.md#reviews-pending-overdue](reviews.md#reviews-pending-overdue) |
| `referrals.self_referral_payment` | P3 | A friend's referral paid with the referrer's own card; voided, no credit | by hand in `/admin/alerts` | [referrals.md#void-a-suspicious-referral](referrals.md#void-a-suspicious-referral) |
| `referrals.repeat_card` | P3 | A friend's referral paid with a card already used by another customer; voided, no credit | by hand in `/admin/alerts` | [referrals.md#void-a-suspicious-referral](referrals.md#void-a-suspicious-referral) |
| `partners.rating_low` | P3 | A florist's rating under 4.2 | by hand in `/admin/alerts` | [reviews.md#partners-rating-low](reviews.md#partners-rating-low) |
| `orders.close_backlog` | P3 | Orders waiting to close | by hand in `/admin/alerts` | [jobs-stuck.md#orders-close-backlog](jobs-stuck.md#orders-close-backlog) |
| `auth.buyer.link_cap` | P2 | Sign-in emails near the hourly cap | by hand in `/admin/alerts` | [email-deliverability.md#auth-buyer-link-cap](email-deliverability.md#auth-buyer-link-cap) |
| `search.slow` | P3 | Site search is slow | by hand in `/admin/alerts` | [site-down.md#search-slow](site-down.md#search-slow) |
| `search.insights_flush_failed` | P3 | Search insights are not being saved | by hand in `/admin/alerts` | [search.md#search-insights-flush-failed](search.md#search-insights-flush-failed) |
| `search.rank_signals_failed` | P3 | Ranking signals failed three runs for a country | by hand in `/admin/alerts` | [search.md#search-rank-signals-failed](search.md#search-rank-signals-failed) |
| `merchant.feed_check_failed` | P2 | Google feed check found a mismatch | by hand in `/admin/alerts` | [google-merchant-center.md#merchant-feed-check-failed](google-merchant-center.md#merchant-feed-check-failed) |
| `merchant.feed_empty` | P3 | Google feed served no products twice | by hand in `/admin/alerts` | [google-merchant-center.md#merchant-feed-empty](google-merchant-center.md#merchant-feed-empty) |
| `capacity.threshold_80` | P3 | A delivery date reached 80 % of capacity | by hand in `/admin/alerts` | [peak-day.md#capacity-threshold-80](peak-day.md#capacity-threshold-80) |
| `capacity.threshold_100` | P3 | A delivery date is fully booked | by hand in `/admin/alerts` | [peak-day.md#capacity-threshold-100](peak-day.md#capacity-threshold-100) |
| `risk.review_opened` | P2 | An order is held for a fraud review | by hand in `/admin/alerts` | [fraud-review.md#risk-review-opened](fraud-review.md#risk-review-opened) |
| `risk.review_due_soon` | P2 | A fraud review is due within the hour | by hand in `/admin/alerts` | [fraud-review.md#risk-review-due-soon](fraud-review.md#risk-review-due-soon) |
| `risk.review_auto_decided` | P3 | A fraud review was decided by its default | by hand in `/admin/alerts` | [fraud-review.md#risk-review-auto-decided](fraud-review.md#risk-review-auto-decided) |
| `risk.auto_cancelled` | P3 | An order was cancelled and refunded after a fraud warning | by hand in `/admin/alerts` | [fraud-review.md#risk-auto-cancelled](fraud-review.md#risk-auto-cancelled) |
| `risk.efw_after_routing` | P2 | Fraud warning on an order already being made | by hand in `/admin/alerts` | [fraud-review.md#risk-efw-after-routing](fraud-review.md#risk-efw-after-routing) |
| `risk.velocity_site` | P2 | Many paid orders from new email addresses in an hour | by hand in `/admin/alerts` | [fraud-review.md#risk-velocity-site](fraud-review.md#risk-velocity-site) |
| `payment.unmatched_plan` | P2 | A plan payment matches no plan | by hand in `/admin/alerts` | [payments.md#payment-unmatched-plan](payments.md#payment-unmatched-plan) |
| `payments.balance_fetch_dead` | P3 | Payment fees could not be read from Stripe | by hand in `/admin/alerts` | [finance.md#payments-balance-fetch-dead](finance.md#payments-balance-fetch-dead) |
| `payments.balance_unknown_category` | P3 | Stripe reported a fee of an unknown kind | by hand in `/admin/alerts` | [finance.md#payments-balance-unknown-category](finance.md#payments-balance-unknown-category) |
| `payments.fees_missing` | P3 | Payment fees missing after 24 hours | by hand in `/admin/alerts` | [finance.md#payments-fees-missing](finance.md#payments-fees-missing) |
| `partners.contract_checksum_mismatch` | P2 | A stored florist contract no longer matches its checksum | by hand in `/admin/alerts` | [finance.md#partners-contract-checksum-mismatch](finance.md#partners-contract-checksum-mismatch) |
| `partners.contract_purge_failed` | P3 | A florist contract file could not be deleted | by hand in `/admin/alerts` | [finance.md#partners-contract-purge-failed](finance.md#partners-contract-purge-failed) |
| `subscription.reschedule_refused` | P2 | A moved plan delivery could not be placed on its new date | by hand in `/admin/alerts` | [monthly-flowers.md#subscription-reschedule-refused](monthly-flowers.md#subscription-reschedule-refused) |
| `subscription.cancelled_email_failed` | P3 | A plan was cancelled but its email was not sent | by hand in `/admin/alerts` | [monthly-flowers.md#subscription-cancelled-email-failed](monthly-flowers.md#subscription-cancelled-email-failed) |
| `basket_reminders.send_failed` | P3 | A basket reminder email failed | by hand in `/admin/alerts` | [basket-reminders.md#basket-reminders-send-failed](basket-reminders.md#basket-reminders-send-failed) |
| `reminders.daily_failed` | P2 | The daily occasion reminder run failed | by hand in `/admin/alerts` | [jobs-stuck.md#reminders-daily-failed](jobs-stuck.md#reminders-daily-failed) |
| `auth.buyer.provider_errors` | P2 | Google or Apple sign-in errors above 10 in an hour | by hand in `/admin/alerts` | [email-deliverability.md#auth-buyer-provider-errors](email-deliverability.md#auth-buyer-provider-errors) |

## Alerts from outside the app

| Source | Severity | What it means | Resolves | Runbook |
|---|---|---|---|---|
| healthchecks.io heartbeat lost | P1 (Pushover emergency, set in healthchecks.io) | The minute tick stopped reaching the database, or the monitor stopped: our own alerts may be down too. No alert row. | when the pings resume | [jobs-stuck.md#heartbeat-lost](jobs-stuck.md#heartbeat-lost) |
| Sentry issue rule | P2 (email to the Pushover P2 alias) | Production errors seen more than 20 times in 5 minutes. No alert row. | in Sentry | [site-down.md#site-down](site-down.md#site-down) |

## Related runbooks, kept as they are

[peak-day](peak-day.md), [florist-declines-peak](florist-declines-peak.md), [rollback](rollback.md),
[host-failover](host-failover.md), [data-breach](data-breach.md), [dsar](dsar.md).
