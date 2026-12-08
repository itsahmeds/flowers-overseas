# ADR-0024 — Airwallex as the payment fallback, switched per destination by admin

| Field | Value |
|---|---|
| Status | proposed |
| Date | 2026-12-02 |
| Deciders | Ahmed |
| Supersedes | ADR-0005, its fallback half only (Stripe stays the primary) |
| Related | specs/014-payment-fallback.md, ADR-0021, plan/06-payments-and-ops.md, plan/04-ux-conversion-spec.md |

## Context
ADR-0005 named Mollie as the fallback processor. It assumed an Estonian OU. The company is a
Wyoming (US) LLC (ADR-0021), and Mollie onboards only merchants based in the EEA, Switzerland and
the United Kingdom, so a Mollie account cannot be opened. Spec 014 §1 compares the options open to
a US LLC selling to EU and UK consumers: Airwallex onboards a US LLC self-serve, offers cards,
Apple Pay and Google Pay (and BLIK, Przelewy24, iDEAL, Bancontact and Klarna for a US business),
and has an intent model close to Stripe's. Spec 014 was approved by the founder on 2026-10-24
("specs ok") and is built (TASK-500 to TASK-502).

## Options considered
1. **Airwallex behind the same `PaymentProvider` interface** · self-serve, sandbox, close intent model · three facts unconfirmed until onboarding (owners outside the US, risk appetite, card fees; spec 014 §13 Q1).
2. **PayPal Checkout** · onboards a US LLC · its local methods exclude cross-border shipping, which is the whole model; a different API shape.
3. **Adyen or Checkout.com** · sales-led, minimums that exclude a new small merchant.
4. **No fallback** · a Stripe rejection, reserve or outage stops sales.

## Decision
Airwallex is the fallback processor, used only for destinations the founder switches to it in admin
(`payments.fallback`, with the `payments.airwallex` kill switch), never automatically; step 4
sends the buyer to Airwallex's hosted payment page (spec 014 §13 Q2).

## Consequences and the trade-off accepted
- Stripe stays the primary; nothing changes for a buyer while the flags are off.
- Every payment is bound to the processor that took it, so refunds and disputes follow the payment
  whatever the flags say later; the env keys stay set 120 days after the last Airwallex payment.
- The hosted page is Airwallex's: its accessibility and cookies are recorded in the sandbox before
  production use, and a serious accessibility failure is a founder decision.
- A second DPA and RoPA rows (38, 39) exist; the privacy notice names Airwallex.
- Trade-off: a second processor to keep current (API version pin, recorded fixtures) for a switch
  that may rarely be used.

## Rules
- Accepted ADRs are never edited. The only legal touch is flipping Status to `superseded-by`.
- This ADR becomes `accepted` when the founder accepts it; ADR-0005's Status then reads
  `superseded-by ADR-0024` for its fallback half.
