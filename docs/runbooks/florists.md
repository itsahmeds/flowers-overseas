# Runbook: florists (spec 011)

The florist side of the site: the public landing, the walkthrough and the application form, and
the florist inbox at `/vendor` where a florist answers an order, marks it out for delivery and adds
the delivery photo. This runbook is for the founder: demo members, a demo call, applications, what
is kept and for how long, the Cloudflare rule to add, and how the inbox's address is moved.

Owner: the founder. Spec 011 §2, §8, §12; spec 026a for the move to `/vendor`. Records: RoPA rows
42, 57 to 60 (`docs/compliance/ropa.md`); the three sign-in cookies in `cookie-register.md`.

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
   is not a real door or a person. Test photos are deleted 30 days after the test order." That
   holds on staging, where demo calls run: the `demo_order` retention row (TASK-567) deletes the
   photos and other files of demo and test orders 30 days after the order was placed, the stored
   objects and their records. The test order itself and its history stay, without the photo
   (the order history is append-only). The rule never runs on production, so hold demo calls on
   staging only; a photo taken on production keeps the 2-year `delivery_photo` rule.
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
| A demo or test order's photos and other files | 30 days after the order was placed, outside production only (the order and its history stay) | `retention.sweep`, `demo_order` |

The photos sit in the private R2 bucket named by `R2_PRIVATE_BUCKET`. It is **required on staging
and production**, where the florist inbox is on: without it the server refuses to start (its
health check fails, so the deploy never takes traffic) and `pnpm railway:check` reports it missing
(spec 011 §12, founder prerequisite 4; TASK-567). Elsewhere it is optional, and without it the
inbox refuses the upload.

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
