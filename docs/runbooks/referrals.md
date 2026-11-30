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

1. Check the amounts: admin, **Referrals**, **Settings** (TASK-487). Each currency the shop charges
   in needs a reward and a minimum order, and the minimum must be above the reward. Until then
   these hold (from the migration): GBP 5.00 off a 30.00 order, EUR 6.00 off 35.00, PLN 25.00 off
   150.00. The programme limits: credit valid 6 months, 10 rewards per referrer, credit pays at most
   50 % of an order, the friend's offer kept 30 days, 20 friends per code per day.
2. Check the three conditions the flag's readiness gate enforces (admin, **Flags**, shows the
   missing ones when it refuses with "not ready"):
   - every charged currency has a `referral_setting` row;
   - the programme terms are published (spec 041's `referral` legal page; the lawyer signs them);
   - `taxQuestions.referralVat` in `src/config/referrals.ts` is `confirmed` with the accountant's
     written sign-off filed under `docs/compliance/` (the reduction lowers the taxable amount; the
     credit is treated as a discount at redemption, not as a voucher sold).
3. Set `FINGERPRINT_HMAC_KEY` in the production environment (Railway): at least 32 random bytes,
   for example `openssl rand -base64 48`. The app refuses to start in production with a shorter
   key. Never rotate it while the programme is on: the repeat-card check compares HMACs across
   orders, and a new key makes every earlier card look new.
4. Admin, **Flags**, turn `referrals.enabled` on. The flag is global and high-risk, so the change
   is audited. Turning it off stops new offers and new rewards at once; credit already granted
   stays spendable until it expires (it is a promise to the customer).

## Void a suspicious referral

The alerts name a referral id, never a customer, a card or a code.

- `referrals.self_referral_payment`: the friend's card is a card the referrer paid with. The
  referral is already ended `void` with that reason by the consumer; no credit is granted. Check
  the referral in admin and close the alert. If the referrer had credit granted from other
  referrals with the same card pattern, revoke it (admin, **Referrals**, the referral, **Revoke**),
  which writes a `revoke` movement; the ledger is never edited. A voided pending referral grants
  nothing.
- `referrals.repeat_card`: the friend's card already paid for another customer's order that was
  kept. The consumer ends the referral `void` with that reason; no credit is granted. Check whether
  the referrer's other referrals look the same (several friends, one card, days apart) and revoke
  or void those in admin.
- `referrals.code_velocity` (Sentry warning, once per code per UTC day): the code reached the
  daily limit of friends. Further friends that day are refused the offer automatically. If the
  code is being posted publicly, disable it in admin (**Referrals**, the code, **Disable**); the
  referrer keeps credit already earned.

Rewarded referrals that turn out to be abuse: **Revoke** takes back the unspent part of the
credit only. Spent credit is not clawed back from later orders.

## Read the referral figures

- Admin, **Referrals** (TASK-487): referrals by status (`pending`, `rewarded`, `void`, `revoked`)
  and end reason, credit granted, spent, expired and outstanding per currency.
- The outstanding balance per customer is the view `store_credit_balance`; it always equals the
  sum of the grant amounts plus their movements. If it ever does not, stop: the database refuses a
  movement that would take a grant below zero or above its amount
  (`STORE_CREDIT_BALANCE_OUT_OF_RANGE`), so a mismatch means a bug, not a data fix.
- Each order's reductions are in `order_reduction` (kind `referral_friend` or `store_credit`); the
  order's `discount_minor` per line carries every reduction, so finance's totals already net them.
- Credit expiry runs daily at 00:05 UTC (job `referrals.credit_expiry`); a grant's last usable day
  is shown to the buyer, and it expires the day after.

## Monthly Search Console check for invite URLs

Invite links (`/{locale}/invite/{code}`) answer `noindex` and are disallowed in `robots.txt`, but a
much-shared link can still appear in Search Console as "Indexed, though blocked by robots.txt".

1. Search Console, **Pages**, filter URLs containing `/invite/`.
2. Expected: none, or a handful under "Blocked by robots.txt". Nothing to do.
3. If any appears under "Indexed, though blocked by robots.txt": note the count here with the date.
   If it grows month on month, record it against spec 050 §13 Q17, where allowing the crawl (so
   Google sees the `noindex`) is the documented alternative; do not change `robots.txt` without
   that decision.
