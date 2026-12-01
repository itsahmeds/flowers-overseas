# Runbook: routing exhausted or never routed

| Field | Value |
|---|---|
| Severity | P1 |
| Detect | `routing.no_partner` (spec 016) and `payment.paid_not_routed` (spec 013) |
| Owner | founder (on-call) |
| Spec | 016 §11, 025 §5.7 row 5 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="routing-no-partner"></a>**`routing.no_partner`** (P1): no florist took a paid order: every candidate declined or timed out, none covers the address, or the routing deadline passed. The order is `no_partner_available`; the context's `reason` says why (`no_candidate`, `max_offers`, `deadline`, `routing_auto_off`).
- <a id="payment-paid-not-routed"></a>**`payment.paid_not_routed`** (P1): an order was paid but never entered routing.

## Check

1. The order in admin: the offer table (who was asked, what they answered, decline reasons) and
   `graceEnd`, the time the order cancels itself.
2. Coverage and capacity for the city and the date (`/admin/coverage`, the florist's calendar).
3. For `paid_not_routed`, the outbox row of the order and whether `routing.auto` is on for the country
   (`/admin/flags`).

## Fix

1. Phone florists who cover the city. When one agrees, use Reroute on the order page: the order goes
   back into the cascade with that florist first.
2. If nobody can, do nothing or press Cancel: at `graceEnd` (two hours for an order due today, else
   10:00 destination time the next morning, never past the routing deadline) the order is cancelled and
   refunded in full, and the buyer gets the B5 email. Write nothing else to the buyer.
3. For `paid_not_routed`, fix the cause, then Reroute from the order page.
4. Afterwards widen coverage or capacity for that city in admin so it does not happen again.

## Contact

Florists in the city, from the admin partner pages.

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
