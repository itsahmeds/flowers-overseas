# Google Merchant Center: setup, go-live, the weekly check, the feed check and rollback

Spec 046 (§12). The feeds are `/feeds/google/{feedKey}.xml`, one per live destination and page
locale whose default currency is the destination's own (`pl-pl` today). `/admin/feeds` lists every
feed with its address, its three whole-feed gates, how many products Google gets now ("Served now")
and would get with the gates open ("Preview"), the products left out and why, and the last daily
check; `/admin/feeds/{feedKey}` shows one feed in full. Both pages are read only (admin, content and
ops; finance does not see them). The flag `merchant.google_feed` is turned on or off per country in
`/admin/flags` (admin only).

Only the founder signs in to Merchant Center. No agent signs in, and no Google key, password or
token is created: the feed URL is public and needs no credential.

## Account setup (founder, once)

1. Sign in to `merchants.google.com` with the Google account that owns the Search Console domain
   property for `flowersoverseas.com`. Create the Merchant Center account: business name shown to
   shoppers **Flowers Overseas**; legal business information **Flowers Overseas LLC** with the
   registered address; the customer service email and the contact page URL exactly as on the site's
   imprint and contact page.
2. Website: enter `https://flowersoverseas.com`, then verify and claim it. Use the Search Console
   method (same Google account, one click). Fallback: the DNS TXT method, adding the record in
   Cloudflare yourself. Do not use the HTML tag method (it needs a code change).
3. Return policy: for each country you list, choose **no returns** (perishable goods) and paste the
   guarantee page URL in that country's language.
4. Shipping: every item already declares free shipping (delivery is in the price). Only if Merchant
   Center refuses to go on without an account-level service, add one per country: free, handling 0
   days, transit as the feed says, the same cutoff.
5. Turn on **free listings** for the countries you list. Leave Google Ads unlinked.
6. Keep **automatic item updates** (price and availability) and **auto-tagging** on (the defaults).
7. Add a product source per feed only after the go-live gates below hold: "Add products from a
   file", "Enter a link to your file", paste the address shown on `/admin/feeds` with its Copy
   button (for Poland `https://flowersoverseas.com/feeds/google/pl-pl.xml`), country **Poland**,
   language **Polish** (the detail page names both), daily fetch at **06:00 Europe/Amsterdam**, no
   username or password. Press "Fetch now" once.
8. Turn on email notifications for product and account issues.

## Go-live gates (all five before a country's data source is added)

- [ ] **G1 The site is open to search engines.** The indexing flip of spec 007 §12 is done. On
  `/admin/feeds` the banner reads "Search engines can see the site."; before that every feed serves
  0 products whatever else is on.
- [ ] **G2 A real, paying destination.** The country is `live`, `checkout.open` is on for it and
  `checkout.demo_guard` is off. On `/admin/feeds` the row's chip reads "Real checkout".
- [ ] **G3 One seller identity.** The site's company details (`src/config/company.ts`, imprint,
  terms) name Flowers Overseas LLC through its own ADR, matching the Merchant Center business
  information.
- [ ] **G4 Real photographs.** `/admin/feeds/{feedKey}` shows at least one product under "Products
  in the feed", and nothing under "Left out" you did not expect (each line says why in words).
- [ ] **G5 Parity green.** Turn `merchant.google_feed` on for the country in `/admin/flags`, wait for
  the next daily check (04:00 Europe/Amsterdam), and read it on `/admin/feeds`: "Passed". Only then
  add the data source (step 7). Until it exists nobody fetches the feed.

## Weekly disapproval check (founder, every Monday)

1. In Merchant Center open **Products > Needs attention** for each data source.
2. Open `/admin/feeds/{feedKey}` beside it: compare the disapproved items with "Daily checks" (a
   failed run lists each mismatch on a highlighted row: item, field, feed value, page value) and with
   "Left out".
3. A price or availability mismatch Google reports that our check did not: open the product page and
   the feed address, compare the price, and follow "merchant-feed-check-failed" below.
4. Anything else unexpected (policy, image, identity): write it in the log at the end of this file
   with the date, the item id and Google's wording.

## Rollback

1. Turn `merchant.google_feed` off for the country in `/admin/flags`. The feed empties at once (the
   toggle purges it with the country's pages) and Google removes every listing at its next fetch.
2. For an instant stop, also pause the data source in Merchant Center (**Products > Data sources**).
3. Code rollback is reverting the spec 046 task PRs plus `0055_merchant_feed_check.down.sql`;
   nothing else holds state.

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

## Log

One dated line per unexpected disapproval or account issue: date, feed key, item id, Google's
wording, what was done.

_Nothing yet._
