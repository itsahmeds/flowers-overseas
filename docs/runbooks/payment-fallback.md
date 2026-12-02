# Runbook: the payment fallback (Airwallex)

| Field | Value |
|---|---|
| Severity | P1 when Stripe cannot take payments; otherwise routine |
| Detect | `payment.provider_unavailable` ([payments.md](payments.md#payment-provider-unavailable)), Stripe's status page, a Stripe email about the account |
| Owner | founder |
| Spec | 014 (§2, §5.2, §5.4, §8, §11, §12, §13 Q2 to Q5); TASK-500, TASK-501, TASK-502 |
| Last tested | none yet: the sandbox proof below waits on the founder's Airwallex sandbox keys |

Stripe takes every payment. Airwallex is the second processor behind the same interface, switched
**per destination country by the founder in admin**, never by code. Nothing switches by itself:
an error raises an alert and the buyer sees "Payments are not available right now. Nothing was
charged." until the founder decides.

## What the buyer sees on Airwallex

Step 4 ("Check and pay") keeps the same pre-contract block and the same pay button with the same
amount. Under the "Payment" heading one line says "You will enter your payment details on a secure
payment page." Pressing the button places the order, the page says "Taking you to the secure
payment page…", and the browser goes to Airwallex's hosted page (card, Apple Pay, Google Pay; 3DS
on every card). Airwallex sends the buyer back to `/{locale}/checkout/return`, which reads no
query parameter, reconciles the payment with Airwallex and answers 303 to
`/{locale}/checkout/done`. A buyer who closes the hosted page and comes back sees the unpaid step
4; Pay sends them to the same intent again.

Step 4's address carries `?pay=hosted` on Airwallex (`src/lib/checkout-csp.ts`): it chooses the
page's content security policy (Airwallex.js from `https://static.airwallex.com`, with the
request's nonce and `'strict-dynamic'`, and no Stripe origin) and nothing else. The page redirects
to the matching address whenever the processor it prepared differs from the one the address asks
for, so a flip while a buyer is on step 4 heals itself on the next render.

## When to switch a destination to Airwallex

1. `payment.provider_unavailable` names `provider=stripe`, or Stripe's status page shows an
   incident on payments, or Stripe restricted or closed the account, or Stripe holds a reserve that
   starves florist payouts.
2. Check that Airwallex is ready: the four `AIRWALLEX_*` keys are set in Railway's production
   environment (`AIRWALLEX_ENV=prod`), the webhook endpoint exists in Airwallex's dashboard, and the
   sandbox proof below has passed on staging.

## How to switch

1. `/admin/flags` → `payments.airwallex` → on (high-risk: type the key to confirm). This is the
   kill switch; on its own it changes nothing.
2. `/admin/flags` → `payments.fallback` → add a `country` scope row for each **destination** to move
   (for example `PL`), on. A basket goes to Airwallex only when every destination in it is switched.
3. Open a product page for that destination in a private window, go to step 4 and check the hosted
   page line shows and no card form renders. Do not pay.
4. Nothing else: no deploy, no code change, no cache to clear.

A buyer who had step 4 open on Stripe and presses Pay after the switch is told "The payment options
have just changed. Please check the details and try again." and nothing is charged. An order that
was mid-payment on Stripe moves to Airwallex only after Stripe confirms the old intent cancelled;
in every other case it stays on Stripe and spec 013's reconcile and sweep finish it.

## How to switch back

1. `/admin/flags` → `payments.fallback` → turn the destination's scope row off (or delete it).
2. `payments.airwallex` may go off too: refunds, disputes, webhooks and the ledger check of
   Airwallex payments keep running while the four env keys exist, whatever the flags say. Keep the
   keys set for 120 days after the last Airwallex payment.

## What stays on each processor

Every payment row names its processor (`payment.provider`). Sync, reconcile, refunds, cancels,
disputes, the sweep, webhook replay and the ledger check always go to that processor
(`providerFor(payment.provider)`), whatever the flags say now. A Stripe order refunds through
Stripe; an Airwallex order through Airwallex.

## Stripe closed the account with Stripe orders still to refund

1. Switch every live destination to Airwallex (above) so new orders can be paid.
2. Stripe keeps processing refunds on a closed account for its own wind-down period; refund Stripe
   orders from `/admin` as usual and watch `payment.refund_failed`.
3. Refunds Stripe refuses after closure: pay the buyer back outside the system and record it with
   the accountant; never move a Stripe payment row to Airwallex.

## An Airwallex outage

1. `payment.provider_unavailable` with `provider=airwallex`; Airwallex's status page.
2. If Stripe is healthy, switch the destinations back (above). Airwallex payments already taken
   reconcile when Airwallex recovers (webhooks retry; the sweep and `pnpm jobs:replay-webhooks
   --provider airwallex --since <ISO>` catch up).

## `payment.provider_unavailable`

Three errors from one processor within five minutes. Check that processor's status page. If it is
Stripe and the problem persists, switch the affected destinations (above). Raising the alert
changes no flag.

## `payment.ledger_mismatch`

The daily check (03:00 UTC) compares each processor's successful payments and refunds with ours.
Compare the named currency and kind in that processor's dashboard. Never fix it by editing a row:
replay the webhooks (`pnpm jobs:replay-webhooks --provider <name> --since <ISO>`) or refund through
the service.

## A missed Airwallex dispute

Airwallex has no event list, so a dispute webhook that never arrived is not replayed. In
Airwallex's dashboard, open the dispute and re-trigger its webhook (Developer > Webhooks > the
event > resend). The subscribed events are `SUBSCRIBED_AIRWALLEX_EVENT_NAMES` in
`src/modules/payments/airwallex/webhook.ts`.

## Onboarding and the sandbox proof (founder steps)

Secrets go only into Railway, never into chat or the repository.

1. In the Airwallex web app switch to the **sandbox** account, open Developer > API keys, create a
   key, and set in Railway's **staging** environment `AIRWALLEX_ENV=demo`,
   `AIRWALLEX_CLIENT_ID=<client id>`, `AIRWALLEX_API_KEY=<api key>`.
2. Developer > Webhooks: add `https://staging.flowersoverseas.com/api/webhooks/airwallex`
   subscribed to exactly the events above, and set its secret as `AIRWALLEX_WEBHOOK_SECRET`. All
   four keys or none: the app refuses a partial set.
3. Cloudflare: a WAF skip and a rate-limit exemption for `/api/webhooks/airwallex`, as for Stripe's.
4. In staging's `/admin/flags`: `payments.airwallex` on, `payments.fallback` on for `PL`.
5. Then the staging journey (spec 014 AC-23), recorded here with the date:
   - `en-gb`, a PL bouquet, GBP, Airwallex's 3DS test card → the order is `paid_unrouted` and the
     confirmation says "Thank you. We have your order.";
   - a declining test card → back on step 4 with the order `placed` and the retry;
   - `pl`, PLN by card → `paid_unrouted`;
   - switch `payments.fallback` off for `PL`: the next PL checkout shows Stripe's card form; cancel
     the earlier Airwallex order as the buyer: it refunds in full through Airwallex.
6. Record at the same time: axe on Airwallex's hosted page in `en` and `pl` (a serious or critical
   failure is a founder decision, not a silent accept), any cookie Airwallex.js writes on our
   origin (cookie register), the sandbox host, the dispute event names, and whether
   `auto_capture` holds for a hosted-page payment.
7. Production, later: the same with a production key, `AIRWALLEX_ENV=prod`, the production webhook
   URL, the statement descriptor `FLOWERSOVERSEAS` (the same as Stripe's), and the DPA filed
   (`docs/compliance/ropa.md`, "DPAs still to be filed").

## Records

| Date | What | Result |
|---|---|---|
| (pending) | Sandbox journey, AC-23 | waits on the founder's sandbox keys |
| (pending) | Hosted page axe, `en` and `pl` | waits on the founder's sandbox keys |
