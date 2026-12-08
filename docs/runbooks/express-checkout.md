# Runbook: express checkout with Apple Pay, Google Pay and Link (spec 013)

How the express panel at the top of checkout step 3 "Your details" is set up, switched on and
switched off. Spec 013 §14 A-founder-2026-10-25a, X.1 to X.12. The wallet pays and fills the
buyer's own details; the recipient, the card message and the delivery come from steps 1 and 2 and
never reach Stripe. Code: the panel `ExpressCheckoutPanel` in `src/modules/ui/checkout/payment/`,
the server action `payExpress` in the checkout actions, the method table
`src/config/payment-methods.ts`.

## Before anything turns on

- **The Stripe account exists** and card payments work in that environment (spec 013's own setup,
  `docs/runbooks/payments.md`). Express adds no key.
- **The privacy notice comes first.** The founder writes the slot `privacy.payments.wallets`
  (marked in the frontmatter of `content/legal/en/privacy.md` and `content/legal/en-gb/privacy.md`).
  No express or method flag turns on in production before it is written and published.
- **The lawyer's answer, per locale** (X.7, the same question as spec 010 Q35): do the wallet
  buttons, with the order summary block directly above them, meet CRD Art. 8(2), BGB § 312j(3)
  and the UK CCRs reg. 14 in that locale? Until the answer is yes for a locale, that locale's row
  of `checkout.express_checkout` stays **off** in production for `live` orders. `test` orders on
  staging are not affected.
- The records: `docs/compliance/ropa.md` row 48 (the express path and Link).

## Founder steps in the Stripe dashboard

1. Settings, Payment methods: turn on **Apple Pay**, **Google Pay** and **Link**.
2. Settings, Payment method domains: add `flowersoverseas.com` and
   `staging.flowersoverseas.com`, and check that Stripe shows Apple Pay as enabled for each.
   Spec 010 E9 has the site serve the file Apple asks for at
   `/.well-known/apple-developer-merchantid-domain-association`, with the content Stripe gives for
   that domain. **That route is not built yet** (`docs/tasks/TASK-423.md`, carry-forwards): until
   it is, expect Apple Pay to be missing on that domain. Link needs no file.
3. Nothing else: no new key, no new webhook type.

## Switching it on

The panel shows only when **all** of these hold for the page (X.2):

- every line's mode is `test` or `live`;
- `checkout.express_checkout` is on for the page's **locale** and for **every** line's
  destination **country** (two kinds of row on `/admin/flags`; all off by default);
- at least one of `payments.method.apple_pay`, `payments.method.google_pay` and
  `payments.method.link` is on (global; off by default);
- no line has a price change waiting to be confirmed, and the buyer's device offers at least one
  of the methods.

Otherwise the panel and its divider are simply absent: no empty box and no message.

Order: staging first. Turn on the method flags, then `checkout.express_checkout` for one locale
and one destination, place one Apple Pay and one Google Pay `test` order on real devices, and
check in Stripe that the payment intent carries no `shipping`. Then production, one locale at a
time, each only after the lawyer's yes for that locale.

`payments.method.apple_pay` and `payments.method.google_pay` also decide whether the wallets
appear in the payment form on step 4, and `payments.method.link` whether Link offers to fill a
saved card there.

## Switching it off

- **The whole panel, for a locale or a destination:** turn that row of
  `checkout.express_checkout` off. The next page load has no panel; the buyer fills step 3 by hand
  and pays on step 4 as before.
- **One method everywhere:** turn its `payments.method.*` flag off. It leaves the panel and the
  step 4 form together. With all three off the panel is gone.
- An order already placed through the panel is an ordinary order (`checkout_channel`
  `checkout_express`); nothing about it changes.

Checkout pages are never cached, so a flag change shows on the next page load, within the flags'
60 second cache.
