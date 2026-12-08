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
- <a id="payment-paid-not-routed"></a>**`payment.paid_not_routed`** (P1): a `test` or `live` order was charged and is still `paid_unrouted` (or `authorised`) more than 5 minutes after its first florist offer was due. Raised by `payments.monitor` every minute, one Sentry issue per order.
- <a id="payment-not-captured"></a>**`PAYMENT_NOT_CAPTURED`** (seen as `outbox.dead` on the `payments` target): a florist accepted an order whose payment is not `captured`. Nothing was written; the delivery retried and is now `dead`.
- <a id="payment-unmatched-plan"></a>**`payment.unmatched_plan`** (P2): a monthly-flowers payment arrived for a plan that no longer exists; nothing was applied. Check the payment in Stripe and refund it if no plan should have it (`docs/runbooks/monthly-flowers.md`).
- <a id="payment-provider-unavailable"></a>**`payment.provider_unavailable`** (P1, tag `provider`): one payment processor answered three errors (5xx, timeout, network) within five minutes. Nothing switches by itself (spec 014).
- <a id="payment-ledger-mismatch"></a>**`payment.ledger_mismatch`** (P2, tag `provider`): the daily ledger check found a payment or refund that the processor and our database do not agree on (`missing_local`, `missing_provider` or `amount_differs`, with the currency, count and summed amounts).

## Check

1. The order in admin (the alert page links it): its timeline, money panel and refunds list.
2. The payment in the Stripe dashboard (search by the payment id in the alert's context).
3. For `outbox.dead`, the outbox delivery row of the order and the failed step's error class.

### Keys and permissions

Three Railway variables per environment (`.env.example` says which store): `STRIPE_SECRET_KEY`,
`STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`. Without the secret key and the webhook secret
the webhook answers 503 and no Stripe payment step registers, so the checkout stays `demo`.

| Environment | Secret key | Publishable key | Webhook secret |
|---|---|---|---|
| production | restricted live key (`rk_live_` prefix) | `pk_live_` prefix | the live endpoint's `whsec_` secret |
| staging and PR environments | `sk_test_` prefix | `pk_test_` prefix | the test endpoint's `whsec_` secret |

`validateEnv` refuses any `rk_live_`, `sk_live_` or `pk_live_` key outside production, so a live
key pasted into staging stops the deploy. The restricted live key has exactly these permissions
(Stripe dashboard, Developers, API keys, Create restricted key); everything else is None:

| Resource | Permission | Why |
|---|---|---|
| PaymentIntents | Write | create the intent at "Pay", retrieve it on every webhook, cancel an unpaid one (spec 013) |
| Refunds | Write | refunds on cancellation and from the order page; the fraud refund (spec 021) |
| Events | Read | `pnpm jobs:replay-webhooks` (`events.list`) |
| Disputes | Read | the dispute path retrieves the dispute it was told about |
| Charges | Read | an older dispute and an early fraud warning name only their charge (spec 021) |
| Radar, Early fraud warnings | Read | spec 021's early fraud warning handler |
| Balance transactions | Read | Stripe's fee per payment for the payout ledger (spec 030b) |

### Webhook endpoints and types

| Environment | Endpoint | Mode |
|---|---|---|
| production | `https://flowersoverseas.com/api/webhooks/stripe` | live |
| staging (PR environments share it) | `https://staging.flowersoverseas.com/api/webhooks/stripe` | test |

Each endpoint subscribes to exactly these types, and no others, so the inbox's `raw` column holds
as little personal data as possible (the list in code is `SUBSCRIBED_STRIPE_EVENT_TYPES` in
`src/modules/payments/stripe/events.ts`):

<!-- webhook-types:start -->
- `payment_intent.requires_action`
- `payment_intent.amount_capturable_updated`
- `payment_intent.succeeded`
- `payment_intent.payment_failed`
- `payment_intent.canceled`
- `payment_intent.processing`
- `charge.refunded`
- `refund.created`
- `refund.updated`
- `refund.failed`
- `charge.dispute.created`
- `charge.dispute.updated`
- `charge.dispute.closed`
- `radar.early_fraud_warning.created`
<!-- webhook-types:end -->

Cloudflare: the WAF skip rule and the rate-limit exemption for `/api/webhooks/stripe` (spec 013
§12 founder action 6), or Stripe's deliveries are challenged.

### Radar rules

Radar Plus is on from the first live order (spec 013 §13 Q3). The founder enters these rules,
verbatim, in the Stripe dashboard (Radar, Rules), after creating the empty list
`@fo_review_card_countries`. The block below is a copy of the one in `fraud-review.md` (spec 021),
which owns them; `tests/unit/payments-records.test.ts` fails if the two differ.

<!-- radar-rules-copy:start -->
| # | Rule | Why |
|---|---|---|
| R1 | `Block if :declined_charges_per_ip_address_hourly: >= 5` | Card testing from one connection |
| R2 | `Block if :card_count_for_ip_address_daily: >= 4` | Many cards from one connection |
| R3 | `Block if :declined_charges_per_card_number_daily: >= 4` | One card tried again and again |
| R4 | `Block if :email_count_for_ip_address_hourly: >= 4` | Identity cycling |
| R5 | `Block if :dispute_count_on_card_number_all_time: > 0` | A card that has disputed with us before |
| R6 | `Block if :efw_count_on_card_all_time: > 0` | A card reported for fraud before |
| R7 | `Review if :risk_level: = 'elevated'` | Elevated risk reaches our gate as a hold |
| R8 | `Review if :is_anonymous_ip: and ::is_first_order:: = 'true' and :amount_in_eur: >= 100` | Anonymised connection on a first, larger order (VPN alone is normal and is not a rule) |
| R9 | `Review if :card_country: in @fo_review_card_countries and not :is_3d_secure_authenticated:` | The list holds only countries outside the EEA, empty at launch |
| R10a | `Block if :is_disposable_email:` | Only once spec 013 sends the buyer's email on a Customer object (§13 Q6) |
| R10b | `Review if :card_count_for_email_daily: >= 3` | Same condition as R10a |
<!-- radar-rules-copy:end -->

### Apple Pay domain

Stripe dashboard, Settings, Payment method domains: add `flowersoverseas.com` and
`staging.flowersoverseas.com`, and check that Apple Pay shows as enabled for each. Apple also asks
for the file at `/.well-known/apple-developer-merchantid-domain-association`; that route is not
built yet (`express-checkout.md`, step 2), and until it is, Apple Pay is missing on that domain.
Google Pay and cards need no domain step.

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

### Charge recovery

A buyer says they paid and the order is still `placed`: find the intent in Stripe by the payment
id. `succeeded` there means a webhook was missed: replay it (`payment-webhook-down.md`, Fix 3);
the order moves to `paid_unrouted` by itself. Any other status means no money was taken: the
buyer may pay again from step 3, or the sweep closes the order after 2 hours. Never write a status
by hand.

### Refund recovery

A refund `failed` at Stripe (`payment.refund_failed`): read Stripe's failure reason on the refund.
A closed or expired card is returned by the bank to the buyer, or Stripe asks for another route;
anything else, refund again from the order page, which checks the order's and the payment's
ceilings before it asks Stripe. A refund that never left `requested` is sent again by
`payments.sweep` with the same idempotency key, so Stripe makes it once.

### Dispute recovery

`payment.dispute_opened`: the order is `chargeback_open`, fulfilment and routing stopped by
themselves (row 34). Build the evidence pack from the order page and submit it in Stripe before
the act-by time. Stripe's `won` or `lost` moves each order of the purchase on (rows 35, 36). Never
refund a disputed charge: the bank already holds the money.

### A dispute outside set C: stopping routing by hand

`payment.dispute_outside_machine` leaves the order's status as it is. If that order can still be
offered or made (it is not `cancelled`, `cancelled_refunded`, `closed` or `delivered`), stop it by
hand: on the order page press **Cancel** with the reason `other` and a note naming the dispute.
The cancel tries a refund, which Stripe refuses on a disputed charge; resolve the `payment.refund_failed`
that follows as Accepted risk, because the dispute returns the money. Then answer the dispute in
Stripe as above.

### `payment.unexpected_hold`

An intent reached `requires_capture` although every intent is created with automatic capture.
The money was captured at once (or the hold released if the order was cancelled), so the buyer
is fine. Check the adapter's intent parameters (`src/modules/payments/stripe/params.ts`:
`capture_method` must be `automatic`, with no per-method override) and the Stripe dashboard for a
manual-capture setting; open a task for any code cause.

### `payment.captured_after_close`

Stripe reported money taken for an `abandoned` or `payment_failed` order, and the full amount was
refunded at once. Confirm in Stripe that the refund `succeeded`; if it failed, follow Refund
recovery. The order stays closed.

### `PAYMENT_NOT_CAPTURED`

A florist accepted an order whose payment is not `captured`, so the acceptance handler wrote
nothing and the delivery went `dead`. Look the intent up in Stripe. `succeeded`: replay the
webhook, then re-run the step from the order page. Not `succeeded`: no money was taken; cancel the
order from the order page, which withdraws it from the florist, and do not let it be made.

### `payment.paid_not_routed`

The buyer has paid and no florist has an offer. Open the order: an `outbox.dead` on its
`routing` delivery means the router failed (Fix 4 above); a stuck queue is `jobs-stuck.md`. Fix
the cause, then route it by hand as `routing-exhausted.md` Fix 3 says (Reroute from the order
page). The alert resolves itself once the order is `routed`.

## Contact

Stripe support from the dashboard; the accountant for money already settled (`contacts.md`).

## After

Write the five-line incident note in `docs/releases/incidents.md`: what happened, when it
started and ended, who or what was affected (order ids only), the cause, and the follow-up task.
Resolve the alert in `/admin/alerts` with the resolution that fits (Fixed, False alarm or
Accepted risk) unless the monitor already resolved it. Fill "Last tested" above when this
runbook was used or rehearsed.
