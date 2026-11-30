# Google Merchant Center: the feed check and its alerts

Spec 046. The feeds are `/feeds/google/{feedKey}.xml`, one per live destination and native-currency
locale (`pl-pl` today). The account setup, the go-live checklist, the weekly disapproval check and
the rollback are added with the admin feeds pages (TASK-455).

## The daily parity check

`merchant.feed.verify` runs once a day from 04:00 Europe/Amsterdam, before Google's recommended
06:00 fetch. For every feed whose `merchant.google_feed` flag is on it builds the feed as Google
gets it and opens up to 50 items (a different 50 each day when there are more): the product page
must answer 200, its canonical must be the item's `link`, its structured data must carry the item's
price, currency and availability, the price shown in the buy section must be the item's price, and
the image must answer 200. Each run is one row in `merchant_feed_check` (kept 90 days), with each
difference as `{ itemId, field, feedValue, pageValue }`. A second run on the same date does nothing.

## merchant-feed-check-failed

`alert=merchant.feed_check_failed`, P2, one per feed (its key in the alert): at least one checked
page differs from its feed item (`status = failed`), or the check could not run (`status = error`,
see `error_code`). Google disapproves listings whose landing page price differs from the feed.

1. Read the feed's last row: `SELECT status, error_code, mismatch_count, mismatches FROM
   merchant_feed_check WHERE feed_key = 'pl-pl' ORDER BY started_at DESC LIMIT 1;`
2. `field = price` or `jsonld_price`: the page and the feed disagree about the price, usually a
   price change one of them has not picked up yet. Open the item's page and the feed and compare.
3. `field = http_status`, `canonical` or `image_status`: the page or image moved, redirects or is
   gone. Fix the product or its photo; the feed follows the page.
4. `status = error`: the feed could not be built (`feed_build_failed`) or checked
   (`check_failed`). Look at the job's logs for the same time.
5. If listings may already show a wrong price, turn `merchant.google_feed` off for the country in
   `/admin/flags`: the feed empties and Google removes the listings at its next fetch.

Resolve the alert by hand once the next run passes.

## merchant-feed-empty

`alert=merchant.feed_empty`, P3: a feed whose flag is on served no item on two consecutive daily
runs in production. Usually a gate closed by accident: the country's checkout is not open, the demo
guard is on, or no product page of the country is published and indexable. Check the gates on the
country's flags and product pages; resolve the alert by hand once the feed serves items again or the
flag is turned off on purpose.
