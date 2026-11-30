# Business enquiries (spec 048)

What the founder does with the business page's enquiries. Code: `src/modules/business/`,
admin pages `src/app/admin/(signed-in)/business-enquiries/`, migration `0054_business_enquiry`.

## Before the form opens (founder steps)
1. Set `BUSINESS_ENQUIRIES_NOTIFY_EMAIL` in Railway (production and staging) to the address that
   should get one email per enquiry. In production a missing or malformed address makes the alert
   fail; the enquiry is still stored and a Sentry warning `business_enquiry_alert_failed` is raised.
2. After the migration has run, flip `business.enquiry_form` on in `/admin/flags`. Off, the page
   shows the "Talk to us directly" block and the form action writes nothing.

## Reading and answering
- `/admin/business-enquiries`: newest first, 50 a page, filter by status and destination. Opening
  one writes a `business_enquiry.viewed` audit row.
- Status moves: new → contacted or spam; contacted → won, lost or spam; won → spam; lost →
  contacted or spam; spam → new. Lost and spam need a reason. Every move is an audit row, masked.

## Spam
- A message with more than two links is stored as `spam` with reason `links` and sends no alert.
- A filled honeypot is answered "sent" and stored nowhere. Each instance allows 20 posts in 10
  minutes; past that the visitor sees the "try again later" notice.
- If spam gets through these, add Cloudflare Turnstile to the form (a spec change, not a setting).

## Retention
- The daily retention sweep deletes an enquiry 365 days after its last update, whatever its status.

## Rollback
- Export the rows first (`SELECT * FROM business_enquiry` as staff): the down migration
  `0054_business_enquiry.down.sql` drops the table, the flag and the retention row.
