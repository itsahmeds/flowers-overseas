# Runbook: payment alerts

| Field | Value |
|---|---|
| Severity | P1 (`outbox.dead`, `payment.amount_mismatch`), P2 (most), P3 (`payment.refund_state_mismatch`) |
| Detect | Raised by spec 013's payment code and outbox through `raiseAlert` |
| Owner | founder (on-call) |
| Spec | 013 §11, 025 §5.7 row 3 |
| Last tested | none yet (fill at the Phase 1 gate) |

Every alert opens `/admin/alerts/{alertId}` from its push or email. The alert page shows the
order reference or the component, the act-by time, the context and every push and email sent.
No alert carries a name, an address, a phone, an email or a card message: find a person through
the order in admin.

## Symptom

- <a id="outbox-dead"></a>**`outbox.dead`** (P1): an order step (routing, an email, a refund request) failed its last retry. The order may be stuck. Act before its routing deadline.
- <a id="payment-amount-mismatch"></a>**`payment.amount_mismatch`** (P1): the amount Stripe captured differs from the order's total.
- <a id="payment-refund-failed"></a>**`payment.refund_failed`** (P2): a refund we asked for failed at Stripe.
- <a id="payment-dispute-opened"></a>**`payment.dispute_opened`** (P2): a card dispute was opened; the act-by is the dispute's evidence deadline.
- <a id="payment-unexpected-hold"></a>**`payment.unexpected_hold`** (P2): a payment is held in a state our machine did not expect.
- <a id="payment-unexpected-cancel"></a>**`payment.unexpected_cancel`** (P2): a payment was cancelled outside our flow.
- <a id="payment-captured-after-close"></a>**`payment.captured_after_close`** (P2): money arrived for an order that is already closed.
- <a id="payment-dispute-outside-machine"></a>**`payment.dispute_outside_machine`** (P2): a dispute arrived on an order in a state that does not expect one.
- <a id="payment-refund-exceeds-captured"></a>**`payment.refund_exceeds_captured`** (P2): a refund asked for more than was captured; it was refused.
- <a id="payment-refund-state-mismatch"></a>**`payment.refund_state_mismatch`** (P3): our refund record and Stripe's disagree.
- <a id="payment-unmatched-plan"></a>**`payment.unmatched_plan`** (P2): a monthly-flowers payment arrived for a plan that no longer exists; nothing was applied. Check the payment in Stripe and refund it if no plan should have it (`docs/runbooks/monthly-flowers.md`).
- <a id="payment-provider-unavailable"></a>**`payment.provider_unavailable`** (P1, tag `provider`): one payment processor answered three errors (5xx, timeout, network) within five minutes. Nothing switches by itself (spec 014).
- <a id="payment-ledger-mismatch"></a>**`payment.ledger_mismatch`** (P2, tag `provider`): the daily ledger check found a payment or refund that the processor and our database do not agree on (`missing_local`, `missing_provider` or `amount_differs`, with the currency, count and summed amounts).

## Check

1. The order in admin (the alert page links it): its timeline, money panel and refunds list.
2. The payment in the Stripe dashboard (search by the payment id in the alert's context).
3. For `outbox.dead`, the outbox delivery row of the order and the failed step's error class.

## Fix

1. Never capture again automatically and never edit an amount in the database.
2. A mismatch or a failed refund: refund or void by hand from the order page in admin (spec 020a), which
   records it; then check Stripe shows the same.
3. A dispute: build the evidence pack from the order page (spec 021) and submit it in Stripe before the
   act-by time.
4. `outbox.dead`: once the cause is fixed, re-run the step from the order page (Resend or Reroute); for
   routing see `routing-exhausted.md`.
5. Buyer messages about a cancelled order use spec 016's B5 wording only.
6. `payment.provider_unavailable`: open the processor's status page. If Stripe is down or the account is
   restricted, switch `payments.fallback` on in admin for the affected destinations (with
   `payments.airwallex` on); switch it off again once Stripe is back. Payments already taken stay with the
   processor that took them.
7. `payment.ledger_mismatch`: compare the named currency and kind in the processor's dashboard. Never fix it
   by editing a row: replay the webhooks (`pnpm jobs:replay-webhooks --provider <name> --since <ISO>`) or
   refund through the order page.

## Contact

Stripe support from the dashboard; the accountant for money already settled (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
