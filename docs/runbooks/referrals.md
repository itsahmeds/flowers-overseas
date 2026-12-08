# Runbook: referrals

| Field | Value |
|---|---|
| Severity | P2 (a wrong total at checkout, credit granted twice, a balance that does not match its ledger); P3 for a suspicious referral |
| Detect | Alerts `referrals.self_referral_payment` and `referrals.repeat_card` (one per referral); the Sentry warning `referrals.code_velocity` (a code used by more friends in 24 hours than the programme allows); the referrals list in admin (TASK-487) |
| Owner | founder; the accountant for the VAT treatment of the reduction and the credit; the lawyer for the programme terms and the two cookies |
| Last tested | not yet (fill at the staging exit signal of spec 050 §12) |

Spec 050. A buyer shares an invite link; a friend who opens it gets a welcome reduction on a first
order; once that order is delivered the buyer gets store credit, spendable on a later order in the
same currency. Both are promotions we pay for: the florist's pay never changes. Amounts are data
(`referral_setting`, one row per currency; `referral_programme` for the limits), changed in admin,
never in code. Everything sits behind the flag `referrals.enabled`, off by default.

## Switch the programme on

1. Check the amounts: admin, **Referrals**, **Settings**. Each currency in the registry
   (`src/config/currencies.ts`) needs a reward and a minimum order, and the minimum must be above
   the reward; a currency without amounts shows "not set" and gets its first row from its **Save**. Until then
   these hold (from the migration): GBP 5.00 off a 30.00 order, EUR 6.00 off 35.00, PLN 25.00 off
   150.00. The programme limits: credit valid 6 months, 10 rewards per referrer, credit pays at most
   50 % of an order, the friend's offer kept 30 days, 20 friends per code per day.
2. Check the three conditions the flag's readiness gate enforces (admin, **Referrals**, **Switch**
   ticks each one and names the missing ones; the switch shows only once all three are met):
   - every charged currency has a `referral_setting` row;
   - the programme terms are in force and reviewed in en, en-gb, de and pl:
     `content/legal/{locale}/referral.md` with `inForce: true`, an `effectiveFrom` date,
     `reviewed: true` (the copy) and `lawyerReviewed: true` with `lawyerReviewedAt` (the lawyer's
     sign-off). They ship as drafts (`inForce: false`, `lawyerReviewed: false`); the founder sends
     them to the lawyer with the legal set;
   - `taxQuestions.referralVat` in `src/config/referrals.ts` is `confirmed` with the accountant's
     written sign-off filed under `docs/compliance/` (the reduction lowers the taxable amount; the
     credit is treated as a discount at redemption, not as a voucher sold).
3. Set `FINGERPRINT_HMAC_KEY` in the production environment (Railway): at least 32 random bytes,
   for example `openssl rand -base64 48`. The app refuses to start in production with a shorter
   key. Never rotate it while the programme is on: the repeat-card check compares HMACs across
   orders, and a new key makes every earlier card look new.
4. Admin, **Referrals**, **Switch** (or **Flags**), turn `referrals.enabled` on, typing the flag
   name to confirm. The flag is global and high-risk, so the change
   is audited. Turning it off stops new offers and new rewards at once; credit already granted
   stays spendable until it expires (it is a promise to the customer).

## Void a suspicious referral

The alerts name a referral id, never a customer, a card or a code.

- `referrals.self_referral_payment`: the friend's card is a card the referrer paid with. The
  referral is already ended `void` with that reason by the consumer; no credit is granted. Check
  the referral in admin and close the alert. If the referrer's other referrals look the same, void
  each one still waiting for delivery (admin, **Referrals**, the row, **Void**, with a reason of at
  least 10 characters, kept in the audit log) and disable the code. A voided pending referral
  grants nothing.
- `referrals.repeat_card`: the friend's card already paid for another customer's order that was
  kept. The consumer ends the referral `void` with that reason; no credit is granted. Check whether
  the referrer's other referrals look the same (several friends, one card, days apart) and void
  those still waiting in admin.
- `referrals.code_velocity` (Sentry warning, once per code per UTC day): the code reached the
  daily limit of friends. Further friends that day are refused the offer automatically. If the
  code is being posted publicly, disable it in admin (**Referrals**, the row, **Disable code**);
  the referrer keeps credit already earned, and the next landing with it sets no cookie.

Rewarded referrals that turn out to be abuse: admin has no revoke control (spec 050 §2.7: void a
pending referral and disable a code only). The consumer revokes the unspent credit itself on a
chargeback or a refund below the minimum. Spent credit is never clawed back from later orders.

## Read the referral figures

- Admin, **Referrals**, pick a range (at most 366 days), a currency and live or test orders. Per
  currency: referred purchases by status, revenue kept (what the friends paid and kept, VAT
  included, after their offer), friend offers on kept orders, credit given, credit used (net of
  credit returned when an order was abandoned), credit ended, credit removed, and credit
  outstanding today (a liability). No figure adds two currencies. Below: the range's referrals
  (newest 200) with their code, status, why each ended, signals (same recipient as the referrer)
  and a link to the friend's first order.
- The outstanding balance per customer is the view `store_credit_balance`; it always equals the
  sum of the grant amounts plus their movements. If it ever does not, stop: the database refuses a
  movement that would take a grant below zero or above its amount
  (`STORE_CREDIT_BALANCE_OUT_OF_RANGE`), so a mismatch means a bug, not a data fix.
- Each order's reductions are in `order_reduction` (kind `referral_friend` or `store_credit`); the
  order's `discount_minor` per line carries every reduction, so finance's totals already net them.
- Credit expiry runs daily at 00:05 UTC (job `referrals.credit_expiry`); a grant's last usable day
  is shown to the buyer, and it expires the day after.

## Invite links at the edge (Cloudflare)

Founder step (dashboard, never from code): spec 050 AC-10, spec 040. The origin already answers
the invite route `no-store`; these two rules keep the edge from caching it and stop one address
from minting cookies in bulk. The numbers are `landingRate` in `src/config/referrals.ts`.

1. **Cache bypass.** Cloudflare, the `flowersoverseas.com` zone, **Caching**, **Cache Rules**,
   the existing rule 1 (bypass for the no-store routes): add the expression
   `(http.request.uri.path wildcard "/*/invite/*")` to it, with **Bypass cache**. If rule 1 cannot
   take it, create a rule "Invite links: bypass" with that expression and **Bypass cache**, placed
   first.
2. **Rate limit.** **Security**, **WAF**, **Rate limiting rules**, create "Invite links: 30 per 10
   minutes": expression `(http.request.uri.path wildcard "/*/invite/*")`; counting characteristic
   **IP**; **30** requests per **10 minutes**; action **Block** with response **429**, for **10
   minutes**. The block response carries no cookie.
3. **Verify on staging** (record the date in this runbook's "Last tested"):
   - `curl -sI https://staging.flowersoverseas.com/en-gb/invite/ABCDEFGH` twice: each answers
     `302`, `location: /en-gb`, `cache-control: no-store, private` and `cf-cache-status: DYNAMIC`
     or `BYPASS`, never `HIT`;
   - `for i in $(seq 1 31); do curl -s -o /dev/null -w '%{http_code}\n' https://staging.flowersoverseas.com/en-gb/invite/ABCDEFGH; done | tail -1`
     prints `429`, and `curl -sI` of that 31st answer has no `set-cookie`.

Using the IP only to count requests is not an IP decision about content (ADR-0006): every visitor
gets the same answer until the limit.

## Monthly Search Console check for invite URLs

Invite links (`/{locale}/invite/{code}`) answer `noindex` and are disallowed in `robots.txt`, but a
much-shared link can still appear in Search Console as "Indexed, though blocked by robots.txt".

1. Search Console, **Pages**, filter URLs containing `/invite/`.
2. Expected: none, or a handful under "Blocked by robots.txt". Nothing to do.
3. If any appears under "Indexed, though blocked by robots.txt": note the count here with the date.
   If it grows month on month, record it against spec 050 §13 Q17, where allowing the crawl (so
   Google sees the `noindex`) is the documented alternative; do not change `robots.txt` without
   that decision.
