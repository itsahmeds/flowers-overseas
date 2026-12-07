# Runbook: monthly flowers

| Field | Value |
|---|---|
| Severity | P2 (a plan charged at a price other than the one shown, or a delivery that does not materialise); P3 for a wrong date on the status page |
| Detect | Sentry alerts `subscription.reschedule_refused` and `subscription.cancelled_email_failed`; log lines `subscriptions.public_cancel`, `subscriptions.flag_unread` |
| Owner | founder; the accountant for the VAT gate; the lawyer for the plan sections of the terms |
| Last tested | not yet (fill at the staging exit signal of spec 049 §12) |

Spec 049. A plan is 3, 6 or 12 prepaid deliveries of one seasonal bouquet to one recipient,
charged in full at once. Each delivery becomes an ordinary order a few days before its date. The
buyer page is `/{locale}/{country}/flower-subscription` (`blumen-abo`, `subskrypcja-kwiatow`); the
plan link `/{locale}/plan/{token}` shows the status and cancels; `/{locale}/plan/cancel` cancels
with the plan reference (`FP-XXXX-XXXX`) and the buyer's email. Everything is behind the flag
`subscriptions.open`, per destination, off by default.

## 1. Flip preconditions (in this order)

1. `docs/compliance/vat-signoff.md` covers prepaid plans sold by the LLC (spec 049 §7, ADR-0021's
   gate). Without it the flag stays off in production.
2. The lawyer's plan sections land: the `terms` and `cancellation` documents of each regime list
   `subscription` in `covers[]`, and every `checkout.legal.plan.*` key is reviewed in the buyer's
   locale. Until then `planReadiness()` is false and plan checkout answers `closed`.
3. The plan copy (`plan.*`, `planStatus.*`, `planCancel.*`, `emails.plan.*`) is reviewed in each
   locale sold.
4. Admin, **Flags**, `subscriptions.open`, turn it on for one destination. The flip purges that
   country's catalogue tag; the plan page answers at once. An unreadable flag counts as off.

To close again: turn the flag off. The page answers 404 and existing plans keep their deliveries.

## 2. Cancelling a plan

- **Buyer, from the plan link:** "Cancel" shows what stops and the refund (every delivery not yet
  materialised), then confirms. S3 goes out after the cancellation commits.
- **Buyer, without the link:** `/{locale}/plan/cancel`, the reference and the email. The page
  always shows the same receipt, whatever happened, and at most 5 tries per address per hour. The
  log line `subscriptions.public_cancel` says `cancelled` or `silent`, nothing else.
- **Buyer lost the link:** the tracking lookup accepts a plan reference and emails the plan link
  to the buyer's address, if it matches.
- **Admin:** `/admin/subscriptions` (move a date, cancel one delivery, cancel the plan) is not built
  yet (TASK-483 escalation). Until it is, a support cancellation is the buyer's own cancel page.

## 3. Alerts

- <a id="subscription-reschedule-refused"></a>`subscription.reschedule_refused` (P2): a moved delivery could not materialise at its new date.
  Open the plan in the database, check the destination's cutoff and the florist's capacity, and
  contact the buyer by email with a new date.
- <a id="subscription-cancelled-email-failed"></a>`subscription.cancelled_email_failed` (P3): the plan is cancelled and refunded; only S3 failed.
  Write to the buyer by hand with the dates stopped and the refund. Never cancel again.
- `subscriptions.flag_unread` (warning): the flag store did not answer; the plan page was served
  as closed. Check the database connection.
