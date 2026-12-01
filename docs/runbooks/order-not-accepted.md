# Runbook: order not accepted yet

| Field | Value |
|---|---|
| Severity | P2, rising to P1 three hours before the routing deadline |
| Detect | `order.not_accepted` from `alerts.monitor` (every minute): a routed order with no accepted assignment two hours after its first offer (one hour for same-day) |
| Owner | founder (on-call) |
| Spec | 025 §5.7 row 4 (`sla-breach-vendor.md` points here) |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="order-not-accepted"></a>**`order.not_accepted`** (P2, then P1): a paid order was offered and nobody has said yes. The act-by is the routing deadline.

## Check

1. The order in admin: Assignments, who was offered and when, and the answer-by times.
2. The offered florist's contact on the admin partner page (phone or WhatsApp; the number lives there,
   never in the repo).
3. Is the delivery date today? Then also read `delivery-at-risk.md`.

## Fix

1. Phone or message the offered florist: ask them to accept in their inbox, or to say no now.
2. If they cannot, use Reroute on the order page (spec 020a) with a florist who agreed on the phone.
3. Before the routing deadline decide: reroute, or cancel and refund in full from the order page. The
   buyer gets spec 016's B5 email with the cancel; write nothing else to them.
4. The alert resolves itself when the order is accepted or cancelled.

## Contact

The florist, from the admin partner page.

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
