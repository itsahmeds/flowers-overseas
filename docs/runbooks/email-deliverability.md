# Runbook: email deliverability

| Field | Value |
|---|---|
| Severity | P2 (`email.bounce_rate`, `notifications.florist_bounce`, `auth.buyer.link_cap`, `webhook.dead` for Resend), P3 to P2 (`email.complaint`) |
| Detect | `alerts.monitor` over `notification_delivery`; spec 016's bounce handling; the buyer sign-in cap |
| Owner | founder (on-call) |
| Spec | 016 §11, 025 §5.7 row 10 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="email-bounce-rate"></a>**`email.bounce_rate`** (P2): hard bounces above 4 % of at least 25 sends in 24 hours.
- <a id="email-complaint"></a>**`email.complaint`** (P3, P2 at the second in 24 hours): someone marked one of our emails as spam.
- <a id="notifications-florist-bounce"></a>**`notifications.florist_bounce`** (P2): an order email to a florist bounced; that florist cannot be reached by email until the address is fixed. Context: `delivery_id`, `partner_id`.
- <a id="auth-buyer-provider-errors"></a>**`auth.buyer.provider_errors`** (P2): more than 10 Google or Apple sign-in errors other than a refused consent in an hour: a provider outage or a wrong key. Check the provider's status page and the `AUTH_GOOGLE_*` and `AUTH_APPLE_*` keys; email sign-in still works.
- <a id="auth-buyer-link-cap"></a>**`auth.buyer.link_cap`** (P2): buyer sign-in emails are near the hourly cap: either real demand or someone requesting links in a loop.
- `webhook.dead` with provider Resend: see `payment-webhook-down.md#webhook-dead`; a Resend delivery row keeps the status it had.

## Check

1. Resend dashboard: deliveries, bounces and complaints for the last day.
2. DMARC aggregate reports for the sending domain.
3. `notification_delivery` by status for the last day, read-only, ids and statuses only.
4. For a florist bounce: the florist's partner page in admin.

## Fix

1. A florist bounce: phone the florist; for an offer, tell them the order is waiting in their inbox.
   Correct the member's sign-in email in admin, then remove the address from Resend's suppression list.
   If the offer is time-critical and they cannot be reached, let it time out: the cascade moves on.
2. A bounce-rate rise: find the template and the domain; pause the sender that caused it (its flag in
   `/admin/flags`) until the list is cleaned.
3. A complaint: pause any marketing sender (for example `marketing.basket_reminder`) and read
   `basket-reminders.md`.
4. The link cap: if it is a loop from one address, nothing to do (the cap holds); if it is real demand,
   open a task to raise the cap.
5. Re-send a missed order email by hand from the order page (Resend).

## Contact

Resend support (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
