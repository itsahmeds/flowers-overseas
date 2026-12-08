---
seoTitle: "Privacy notice"
seoDescription: "Who is responsible for your personal data on this website, what we process today and once orders open, who handles it, and your rights."
h1: "Privacy notice"
version: "0.4.0"
effectiveFrom: "2026-10-24"
inForce: true
lawyerReviewed: false
lawyerReviewedAt: null
regime: uk
changeLog:
  - version: "0.4.0"
    date: "2026-12-01"
    summary: "Added the referral programme: what we keep when you share a link or use one, why, and for how long."
  - version: "0.3.0"
    date: "2026-11-28"
    summary: "Added how we check payments for fraud, the decisions our system makes alone and how to ask for a person, and what we share about a recipient if a payment is disputed."
  - version: "0.2.0"
    date: "2026-11-11"
    summary: "Named Trustpilot, which would send its own invitation to review us; switched off."
  - version: "0.1.0"
    date: "2026-10-24"
    summary: "First version, published before a lawyer has reviewed it."
links:
  - to: cookies
    label: "Cookies"
  - to: terms
    label: "Terms"
  - to: imprint
    label: "Imprint"
source: human
updatedAt: "2026-12-01"
# Founder slots, not yet written (spec 018 §14 A-founder-2026-10-25a S.8; spec 013 §14
# A-founder-2026-10-25a X.9; TASK-423). Each is the founder's own text, added to the body as a
# new section with a version bump. Nothing here is drafted, and no flag named below turns on in
# production before its slot is written (TASK-425 checks).
# [slot] privacy.signIn.providers: what Google and Apple send us when a buyer signs in with them,
#   that we store no token, and how to disconnect (flags auth.provider.google, auth.provider.apple).
# [slot] privacy.signIn.addedEmails: the emails a buyer adds to their account and how to remove
#   them (flags auth.provider.google, auth.provider.apple).
# [slot] privacy.payments.wallets: Apple Pay, Google Pay and Link fill the buyer's details, and what
#   we keep (flags checkout.express_checkout, payments.method.apple_pay, payments.method.google_pay,
#   payments.method.link).
---

## Who is responsible {#who-is-responsible}

{legalName} runs this website and is responsible for the personal data described on this page (the controller). It is registered with the {registryName} under number {registrationNumber}, and its registered address is {address}.

For anything about your personal data, call us or message us on WhatsApp at {phone}, or email {supportEmail}.

## What this website processes today {#today}

We are not taking orders yet, so today this website processes very little.

### Hosting and edge logs

When you open a page, the services that host and deliver this website record technical details of the request: your IP address, your browser's user agent, the time, the page address and how the server answered. We use them to serve the website and to keep it secure. Legal basis: our legitimate interest (UK GDPR Art. 6(1)(f)). They are handled by Railway, which runs the website, Cloudflare, which delivers and protects it, and Vercel, while it remains our standby host, for the period each keeps its logs on the plan we use.

### Error monitoring

When something goes wrong on our server, an error report may be sent to Sentry, in its European Union region. Cookies, form contents and IP addresses are removed first. We use it to detect and fix errors. Legal basis: our legitimate interest (UK GDPR Art. 6(1)(f)). Reports are kept for 90 days.

### Consent records

When you answer the cookie question, we record your answer with a random code that does not identify you, the date and time and the version of the cookie policy. We keep it to be able to show what you chose. Legal basis: our legal obligation to demonstrate consent (UK GDPR Art. 6(1)(c) with Art. 7(1)). Our policy is to keep it for five years; today it sits in the hosting logs and is deleted when they are, which is sooner.

### Analytics

We have prepared Google Analytics, but it is switched off. If we switch it on, it runs only if you accept analytics cookies, and this notice will first be updated to say so.

### Occasion reminders

An occasion-reminder sign-up exists but stores nothing: an address sent to it is checked and then discarded, and no email is sent.

### Our database and file storage

Our database, run by Neon in Frankfurt, and our file storage, run by Cloudflare in the European Union, are set up but contain no personal data yet.

## What we will process when orders open {#when-orders-open}

This part describes the future: none of it happens yet.

- **Your details** (name, email address, phone number and country), to take, confirm and deliver your order. Legal basis: the contract with you (UK GDPR Art. 6(1)(b)). Invoice records are kept as long as accounting law requires; other personal details are pseudonymised after three years.
- **Payment.** Your card details go straight to our payment provider and never reach us. We keep only a reference to the payment.
- **The recipient's details** (name, address, phone number and your card message), to deliver the gift. Legal basis: the legitimate interest, yours and ours, in delivering a gift (UK GDPR Art. 6(1)(f)).
- **The delivery photo**, as proof of delivery for you. Kept for two years.

Before the first order, this section will name every company that handles these details.

## The referral programme {#referral-programme}

This part also describes the future: it starts when we switch the programme on.

If you share your referral link or code, or use a friend's, we keep your code, which referral it belongs to, the amounts of the discount and of the store credit, the referral's status and why it ended, and your store credit with every change to it. We use them to run the programme, which is an agreement with each person taking part. Legal basis: the contract with you (UK GDPR Art. 6(1)(b)).

To stop people referring themselves, we compare the email address and phone number given at checkout with the referrer's, keep a coded form of the card a friend pays with (a keyed hash, never the card itself), and note when a friend's flowers go to the same recipient as the referrer's. Legal basis: our legitimate interest in preventing abuse (UK GDPR Art. 6(1)(f)). We keep only the code and the note, never the recipient's details a second time.

A referrer never learns a friend's name, email address, order or recipient from us: they see amounts and counts only. We never contact a friend. Two cookies, fo_ref and fo_ref_n, keep a friend's discount until checkout and are used for nothing else; the cookie notice lists them.

We keep referral records for 36 months after the referral, and longer while store credit from it remains. We keep the card code for 13 months after the payment.

## How we check payments for fraud {#fraud-prevention}

This part also describes the future: it starts with the first order.

We check every card payment for fraud, to protect people whose card is used without their permission. Legal basis: our legitimate interest in preventing fraud (UK GDPR Art. 6(1)(f)).

### What we keep

We keep a coded form of your email address, of the card you pay with and of the delivery address. The code is a keyed hash: it lets us recognise the same details again, but nobody can read the email address, the card or the address back from it. We never see or keep your card number. We also keep the result of the check for each order.

We keep the codes of your email address and card, and the results, for 12 months. We keep the code of the delivery address for 90 days. If a payment is disputed with us because the card was used without permission, we keep the codes of that email address and card for 12 months after we last see them. We never use any of this for marketing or for prices.

### How the check works

The check looks at the order: for example, how many cards or email addresses are used together, how many recipients one buyer sends to in a short time, a first large order, an order for the same day, and the risk assessment that our payment provider, Stripe, makes of the payment. No single fact decides on its own. The country of your card, your own country and the recipient's country never count against an order on their own.

Most orders go ahead at once. For some, a person on our team looks at the order before it goes ahead, and that person decides. The delivery day stays the same.

### Decisions our system makes alone

In two cases our system decides alone, without a person, and it can cancel the order:

- **A warning from the bank, or an earlier dispute.** The bank that issued the card tells us the card was used without the cardholder's permission, or the email address or card was used for a payment disputed with us before for that reason.
- **No decision in time.** A person on our team has not looked at the order in time for its delivery day. If the bank confirmed the payment with its own security step, for example in your banking app, and the order shows few of the signs above, the order goes ahead. Otherwise it is cancelled.

When an order is cancelled, we refund the full amount to the way you paid. These decisions are necessary to enter into and carry out our contract with you, because a card payment must be made by the cardholder (UK GDPR Art. 22(2)(a)).

You can ask for a person to look at any of these decisions, give your point of view and contest the decision (UK GDPR Art. 22(3)). Call us or message us on WhatsApp at {phone}. A person on our team then looks at the order and can remove your email address or card from the list that stopped it.

## If you received flowers from us {#recipients}

Someone sent you flowers through us and gave us your name, address and phone number, so that our florist could deliver them and call you if needed. We use these details only to deliver the gift, we share them only with the florist who delivers it, and we never use them for marketing. We delete or pseudonymise them 90 days after delivery. To check the payment for fraud, we also keep a coded form of your address for 90 days, from which the address cannot be read back.

If the payment for your gift is disputed with the bank, we share your name, the delivery address and the delivery photo with our payment provider, Stripe, and through Stripe with the card company (for example Visa or Mastercard) and the bank that issued the card, to show that the gift was delivered. Legal basis: our legitimate interest in defending a legal claim (UK GDPR Art. 6(1)(f)).

You can ask us what we keep about you, or ask us to delete it, using the contact details above.

## Who handles your data {#who-handles-it}

- **Railway** runs the website.
- **Cloudflare** delivers and protects the website, and stores our files in the European Union.
- **Vercel** hosts the website while it remains our standby host.
- **Sentry** receives error reports, in its European Union region.
- **Neon** runs our database in Frankfurt.
- **Google** would run Google Analytics, which is switched off.
- **Trustpilot** would send its own invitation to review us, which is switched off.

## Transfers outside the UK {#transfers}

We are a company based in the United States, and so are several of the companies that handle data for us. Where personal data travels to the United States, the providers' data-processing terms rely on the UK Extension to the EU-US Data Privacy Framework and/or the UK International Data Transfer Addendum to the European Commission's standard contractual clauses. Error reports stay in Sentry's European Union region, and our database and files stay in the European Union.

## How long we keep it {#retention}

Each section above says how long its data is kept. When a period ends, the data is deleted or pseudonymised.

## Your rights {#your-rights}

You can ask us for a copy of your personal data, ask us to correct it, to delete it, to restrict how we use it or to send it to you in a portable form, and you can object to our using it. Where you gave consent, you can withdraw it at any time, for cookies from "Cookie settings" at the foot of every page. Call us, message us on WhatsApp at {phone} or email {supportEmail}.

## Complaints {#complaints}

If you think we have handled your personal data wrongly, you can complain to the data protection authority where you live or work: for example, in the UK, the Information Commissioner's Office (ICO), or the UODO in Poland.

## Changes to this notice {#changes}

If we change this notice, its version and date change at the top of this page, and the change is listed below.
