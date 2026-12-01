# Runbook: delivery at risk

| Field | Value |
|---|---|
| Severity | P2 to P1 (`order.dispatch_at_risk`), P1 (`order.not_delivered`), P3 to P2 (`order.photo_missing`) |
| Detect | `alerts.monitor`, in the destination's own time zone |
| Owner | founder (on-call) |
| Spec | 025 §5.7 row 6 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="order-dispatch-at-risk"></a>**`order.dispatch_at_risk`** (P2 at 13:00, P1 at 16:00 destination time): the delivery is today and the order is still `accepted` or `in_production`.
- <a id="order-not-delivered"></a>**`order.not_delivered`** (P1): 20:00 destination time on the delivery day and the order is not delivered.
- <a id="order-photo-missing"></a>**`order.photo_missing`** (P3 after 2 hours, P2 after 24 hours): the order is delivered but has no delivery photo.

## Check

1. The order in admin: status, timeline and the florist who accepted.
2. The florist's contact on the admin partner page.

## Fix

1. Phone the florist; agree a delivery time; record what they said as a note on the order.
2. When the florist sends the photo by message, upload it on the order page (spec 002 row 25).
3. If the delivery is missed, follow the guarantee page: refund from the order page; the buyer emails
   come from the system. No message to a buyer mentions a florist or a partner.
4. The alert resolves itself when the order moves on (out for delivery, delivered, photo uploaded) or is
   cancelled.

## Contact

The florist, from the admin partner page.

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
