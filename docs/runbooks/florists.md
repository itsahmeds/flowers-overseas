# Runbook: florists (spec 011)

The florist side of the site: the public landing, the walkthrough and the application form, and
the florist inbox at `/vendor` where a florist answers an order, marks it out for delivery and adds
the delivery photo. This runbook is for the founder: demo members, a demo call, applications, what
is kept and for how long, the Cloudflare rule to add, how the inbox's address is moved, and, for
real florists on the live site, how to give access, pause, offboard or move it, and the check of a
florist's first order (§7 to §9).

Owner: the founder. Spec 011 §2, §8, §12; spec 026a §2, §8, §12 for `/vendor` and the live site.
Records: RoPA rows 42, 57 to 60 (`docs/compliance/ropa.md`).

---

## 1. Demo members

A demo member is an email address linked to one of the seeded demo florists (`demo-pl-1`,
`demo-de-1` and so on: three per seeded country, `Demo Florist {City} {n}`). Demo members sign in
on staging and PR environments only; the script refuses on production.

1. Add the florist you are about to call, in their language (`en`, `pl` or `de`):
   `pnpm florists:demo-member add --email <their address> --partner demo-pl-1 --language pl`
   over the staging `DATABASE_URL_UNPOOLED`. It prints ids, never the address.
2. After the call, remove them:
   `pnpm florists:demo-member remove --email <their address> --partner demo-pl-1`.
   This deletes the membership, their florist sessions, and the `users` row when nothing else
   holds it (RoPA row 58).

## 2. A demo call

1. Before the call: add the member (§1), open the staging site, and check that
   `https://staging.flowersoverseas.com/api/health` reports the commit you expect.
2. Ask the florist to open `https://staging.flowersoverseas.com/vendor/sign-in` on their phone,
   type their address and tap the link in the email. The link works once and for one hour; a new
   one is one tap away.
3. On the inbox, they tap **Send a test order**. It appears in "Waiting for your answer" within a
   few seconds (the list refreshes every 5 seconds while the page is open).
4. They open it, tap **Accept**, then **Out for delivery**, then **Delivered, add the photo**, take
   a photo with the phone's camera and tap **Send the photo**.
5. **Say this on the call:** "The photo you take here is a test. Please photograph something that
   is not a real door or a person." Spec 011 §8 asks the founder to tell the florist that demo
   photos are deleted with the demo order after 30 days. **That rule is not in force yet**: the
   `demo_order` retention row is TASK-211's open escalation (`order_event` is append-only, so a demo
   order cannot be deleted), and today a demo photo is deleted by the 2-year `delivery_photo` rule
   (RoPA row 60). Do not promise 30 days until that row lands; ask for a photo of the bouquet on a
   table instead.
6. After the call, remove the member (§1).

## 3. Applications

The form at `/en/for-florists/apply` (`/de/fuer-floristen/bewerben`, `/pl/dla-kwiaciarni/zglos-sie`)
stores one application per submission.

- **The alert.** Each stored application sends one email to `FLORIST_APPLICATIONS_NOTIFY_EMAIL`.
  Set it in Railway on `production` (and on `staging` if you want staging alerts). Blank on
  production means the alert fails as a Sentry warning; the application is still stored.
- **Reading and answering.** `/admin/applications` (`docs/runbooks/admin.md`, "Read and
  answer applications"). Reply personally from your own address; the applicant receives no automatic
  email.
- **The switch.** `applicationForm` in `src/config/florists.ts` is `on`. Setting it to `off` shows
  the phone and WhatsApp block instead of the form; no application is lost.

## 4. What is kept, and for how long

| What | Kept | Deleted by |
|---|---|---|
| An application never converted | 12 months after its last change | `retention.sweep`, `partner_application` |
| A converted application | as the record of the conversion | (kept with the florist) |
| Sign-in sessions and link tokens | until one day after they expire | `retention.sweep`, `auth_session`, `auth_verification_token` |
| A demo member | until you remove them | `pnpm florists:demo-member remove` |
| A delivery photo | 2 years after upload (a disputed order keeps its photo) | `retention.sweep`, `delivery_photo` |
| A demo order's personal data | 24 hours on production, 7 days on staging, then pseudonymised | `retention.sweep`, `demo_order_personal` |

The photos sit in the private R2 bucket named by `R2_PRIVATE_BUCKET`. Without it, no photo can be
stored and the inbox refuses the upload, so set it on every environment where florists send photos
(spec 011 §12, founder prerequisite 4).

## 5. Founder action: a Cloudflare rate limit on the application form

The application already refuses more than 10 posts a minute per running instance, and reads no IP
address. Add one edge rule in the `flowersoverseas.com` zone so abuse stops before it reaches
Railway:

1. **Security**, **WAF**, **Rate limiting rules**, **Create rule**: name `florist apply: rate limit`.
2. When the request method is `POST` and the URI path is one of `/*/for-florists/apply`,
   `/de/fuer-floristen/bewerben`, `/pl/dla-kwiaciarni/zglos-sie`.
3. Characteristics **IP**; 5 requests a minute, or the nearest period the plan offers (🔍 check the
   plan's options); action **Block**.
4. Deploy, then submit the form once from your phone and check that it still arrives.

Cloudflare's free plan keeps no request logs we can read, so the rule adds no processor.

## 6. Moving the inbox's address

Every florist path is built from `basePath` in `src/config/florists.ts` (`FLORIST_BASE_PATH`),
`/vendor` since spec 026a. To move it:

1. Change `basePath`, and the `Path=` of the three `__Secure-fo-florist.*` cookies in
   `src/config/cookies.ts` with it; run `pnpm cookies:check --write`.
2. Move `src/app/vendor/` to the new segment.
3. Add the old path to the 404 list in `tests/e2e/florist-surface.spec.ts`, so the old address
   answers 404 and never redirects.
4. Every signed-in florist is signed out by the move (the cookie path changed); tell them first.

## 7. Give a florist access on the live site

On `flowersoverseas.com` a florist signs in at `/vendor` with one address: the **contact email** on
their page in admin. Their access opens when you set them `active` and nothing else is needed: no
code change, no database console, no script (spec 026a §2, §12). Before the **first** real
florist, once:

1. **Railway, `production`:** `AUTH_SECRET`, `RESEND_API_KEY` and `EMAIL_FROM` are set (the sign-in
   email; spec 012), and `R2_PRIVATE_BUCKET` (the delivery photos; §4). The Resend DPA is filed in
   `docs/compliance/` before the first real florist email.
2. Check the live surface answers (the smoke `/launch` runs after the deploy, read-only):

   ```sh
   H=https://flowersoverseas.com
   curl -sS -o /dev/null -D - "$H/vendor/sign-in" | grep -iE '^(HTTP|x-robots-tag|cache-control)'
   curl -sS -o /dev/null -w '%{http_code} %{redirect_url}\n' "$H/vendor"
   curl -sS -o /dev/null -w '%{http_code} [%{redirect_url}]\n' "$H/demo/vendor-inbox"
   ```

   Expected: `200` with `x-robots-tag: noindex` and a `cache-control` containing `no-store`;
   `303` or `307` to `https://flowersoverseas.com/vendor/sign-in`; `404 []` (no redirect).

For **each** florist, in admin (`docs/runbooks/admin.md`, "Onboard and activate a florist"):

1. Create the florist, or convert their application. Enter on **Profile** the address they will
   sign in with as the contact email. Saving it gives that address access, from the moment the
   florist is `active`; the page's **Florist sign-in** block shows "Signs in with {address}".
2. Record the signed agreement (with its data-processing clauses), coverage and the payouts, then
   set the status to `active`.
3. Send the florist the address `flowersoverseas.com/vendor` in your own message. The site sends no
   welcome email (spec 026a §13 Q4); every order email signs them in with one tap anyway.
4. Their language starts as the one they chose on their application, else Polish for Poland,
   German for Germany or Austria, English elsewhere. They change it on the inbox.
5. Later, check that the **Florist sign-in** block reads "First signed in on {date}". "Not signed
   in yet" after a day or two: phone them.

Every grant and removal is an audit row (`partner.member.grant`, `partner.member.revoke`, under
`/admin/audit`); no log line carries the address.

## 8. Pause, offboard or move access

All three are a status change or a save on the florist's page in admin; access follows on the
florist's next page load, with no deploy.

- **Pause** (a holiday, a quality pause): set `active` to `paused`. The florist still signs in,
  sees their orders and finishes what they accepted: out for delivery, delivered and the photo.
  Routing offers them nothing new, and the inbox says plainly why. An offer already open when you
  paused shows only **Decline**; unanswered, it times out and moves to the next florist. Set
  `active` again to resume.
- **Offboard** (you stop working together): set `offboarded`. On their next page load the florist
  is sent to sign-in, and a new link request sends no email. Offboard only once their accepted
  orders are delivered: an accepted order is not moved automatically. While one is still open,
  pause instead, let them finish it, then offboard.
- **Move access** (the shop's address changes, or someone else takes over): change the contact
  email on **Profile** and save. The new address can sign in at once, keeping the language the
  previous one chose; the old address is sent to sign-in on its next page load, and its account
  and sessions are deleted unless it is also another florist's address, an admin or a buyer.
  Saving the same address again changes nothing.

There is no separate access switch: the status and the contact email are the only two controls.

## 9. First-order check

When the first real order goes to a new florist, follow it once end to end (spec 026a AC-11 is the
same journey, proven in `tests/integration/florist-live-journey.test.ts`):

1. **Offer.** On the order in admin, the **Timeline** shows the offer to the florist, and the
   **Emails** list shows their offer email as sent. No answer by the answer time: the order moves
   to the next florist by itself; phone the first one to learn why.
2. **Accept.** The Timeline shows the florist's acceptance, then the payment captured and, on the
   delivery day, the order in production.
3. **Deliver.** The Timeline shows out for delivery, delivered, then the photo; the Emails list
   shows the buyer's delivery photo email. The florist's page then reads "First signed in on
   {date}" (§7).
4. **The florist.** Ask them how the inbox felt on their phone, and note anything that confused
   them for the next florist's first call.

A step missing for more than an hour on the delivery day: phone the florist first, then use the
order actions in `docs/runbooks/admin.md` ("Reroute an order", "Cancel an order").
