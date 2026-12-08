# Runbook: buyer sign-in with Google and Apple (spec 018)

How "Continue with Google" and "Continue with Apple" are set up, switched on, kept working and
switched off. The email link stays the buyer's sign-in either way. Code: `src/lib/auth/buyer.ts`,
`src/lib/auth/oauth.ts` and `src/lib/auth/providers/`; the callbacks are
`GET /api/auth/buyer/callback/google` and `POST /api/auth/buyer/callback/apple`. Spec 018 §14
A-founder-2026-10-25a, S.1 to S.12.

## Before anything turns on

- **The privacy notice comes first.** The founder writes the two slots `privacy.signIn.providers`
  and `privacy.signIn.addedEmails` (marked in the frontmatter of `content/legal/en/privacy.md` and
  `content/legal/en-gb/privacy.md`). Neither flag turns on in production before they are written
  and published.
- The records are in place: `docs/compliance/ropa.md` rows 45 (Google), 46 (Apple) and 47 (added
  emails); the provider cookies in `docs/compliance/cookie-register.md`.

## Founder steps (S.11, in this order)

1. **Google, the consent screen.** In Google Cloud Console, create a project "Flowers Overseas".
   Set up the OAuth consent screen: type External, app name "Flowers Overseas", the support
   email, home page `https://flowersoverseas.com`, the privacy notice and terms links, authorised
   domain `flowersoverseas.com`, and the scopes `openid`, `email` and `profile` only. Publish it
   ("In production"). Leave the logo out until launch is stable: a logo makes Google review the
   brand first.
2. **Google, two clients.** Create two OAuth clients of type "Web application", one for staging
   and one for production. Staging redirect URI:
   `https://staging.flowersoverseas.com/api/auth/buyer/callback/google`. Production:
   `https://flowersoverseas.com/api/auth/buyer/callback/google`.
3. **Apple, the developer account.** Join the Apple Developer Program as an organisation (about
   USD 99 a year). An organisation needs a D-U-N-S number for the company, which is free and takes
   a few days. Enrolling as an individual would show your own name to buyers.
4. **Apple, the identifiers.** Create an App ID with "Sign in with Apple" on. Then a Services ID
   (for example `com.flowersoverseas.web`): turn on Sign in with Apple, choose that App ID, add the
   domains `flowersoverseas.com` and `staging.flowersoverseas.com` and the return URLs
   `https://flowersoverseas.com/api/auth/buyer/callback/apple` and
   `https://staging.flowersoverseas.com/api/auth/buyer/callback/apple`. If Apple asks you to verify
   a domain with a file, send the file to the orchestrator; nothing is uploaded by hand.
5. **Apple, the key.** Create a key with "Sign in with Apple" on. Download the `.p8` file once
   (Apple never shows it again) and note the Key ID and your Team ID.
6. **Railway, staging first.** In the staging environment set `AUTH_GOOGLE_ID` and
   `AUTH_GOOGLE_SECRET` (from the staging Google client), `AUTH_APPLE_ID` (the Services ID),
   `AUTH_APPLE_TEAM_ID`, `AUTH_APPLE_KEY_ID` and `AUTH_APPLE_PRIVATE_KEY` (the whole `.p8` text,
   newlines as `\n`). Never paste them in a chat, the repository or a CI log. Each group is all or
   none: a partial Google or Apple group, or a key that does not parse, fails the environment
   check when the server starts, naming the missing or bad key (never its value). Production gets its own Google client's values only after
   the staging check in step 7.
7. **Tell the orchestrator.** It turns `auth.provider.google` and `auth.provider.apple` on in
   staging's `/admin/flags`, signs in once with a real Gmail account and once with a real Apple
   ID (Safari, which sends Apple's callback as a cross-site `POST`), and then, with the privacy
   slots written, turns them on in production.
8. **Apple private relay mail.** In Certificates, Identifiers & Profiles, "Sign in with Apple for
   Email Communication", register `flowersoverseas.com`, the sender address in `EMAIL_FROM` and
   Resend's sending subdomain as email sources, and check that SPF and DKIM pass for each (Resend's
   guide "Sending to Apple Private Relay"). Without this, every email to a buyer who hid their
   address bounces: sign-in links, order confirmations, all of it.
9. **Write the two privacy slots** (see "Before anything turns on").

## The order of switching on

Staging first, then production, and in production only after steps 8 and 9. The flags are
global and off by default; each button shows only while its flag is on **and** its keys are set
in that environment. PR environments carry none of the keys (their hosts are not registered
redirect URIs), so no button shows there whatever the shared flags say.

## Cloudflare and the two callbacks

Apple's callback is a cross-site form `POST` from the buyer's browser. A challenge or a 429 there
ends the sign-in with no way back, so Cloudflare must never challenge or block either callback
(spec 040 §14 A-orchestrator-2026-10-25). Their own protection is `state`, PKCE and `nonce`.

- **Bot Fight Mode stays off** (already a do-not-enable row of `pnpm cloudflare:check`).
- **The rate-limit rule.** Today the zone has one rate rule, on every `/api/` path (10 requests
  per 10 seconds per IP; `config/cloudflare/edge.json`, "fo: api rate limit"), and it still covers
  the two callbacks. Its expression must become
  `starts_with(http.request.uri.path, "/api/") and not (http.request.uri.path in {"/api/auth/buyer/callback/google" "/api/auth/buyer/callback/apple"})`.
  This is a **founder dashboard step** (Security, WAF, Rate limiting rules, edit "fo: api rate
  limit"), done **together with** the same change to `config/cloudflare/edge.json`, so that
  `pnpm cloudflare:check` stays green. Do it before the flags turn on in production.
- **The start action** (the "Continue with" buttons, a server action on the account and checkout
  pages) keeps spec 018 C.4's limits: the edge rule of 10 `POST`s per minute per IP on
  `/*/account*` and `/api/auth/buyer/*`, when the Cloudflare plan allows a second rule, must also
  leave the two callback paths out; and every email the start action leads to (the confirmation
  link for an untrusted address) goes through the sign-in core's 5-per-hour limit and its global
  ceiling.

## Replacing a leaked Apple key

The Apple client secret is made from the key at run time and lasts one hour, so nothing expires
on a calendar. The key itself is replaced only if it leaks:

1. In Certificates, Identifiers & Profiles, create a new key with "Sign in with Apple" on and
   download its `.p8` once.
2. In Railway, staging first: set `AUTH_APPLE_KEY_ID` and `AUTH_APPLE_PRIVATE_KEY` to the new
   values. The redeploy that follows makes a new client secret at once. Sign in with Apple once on
   staging.
3. The same in production, then sign in with Apple once there.
4. Revoke the old key in the Apple portal. Signed-in buyers stay signed in: their sessions are
   ours, not Apple's.

A leaked Google secret is the same: in Google Cloud Console add a new secret to the client, set
`AUTH_GOOGLE_SECRET` in Railway (staging, check, then production), then delete the old secret.

## Switching a provider off

Turn its flag off in `/admin/flags` (`auth.provider.google` or `auth.provider.apple`). The button
disappears and a press already on its way lands on the "could not sign you in that way" message
without contacting the provider. Every linked account stays: those buyers sign in with the email
link to the same address. Nothing else changes.

## What the alerts and logs say

- The alert `auth.buyer.provider_errors` (more than 10 `auth.buyer.provider_error` in an hour
  other than `access_denied`) usually means a replaced or revoked key, or a redirect URI that does
  not match the environment's host: check step 2 or 4 against the host, and the keys in Railway.
  Its alert runbook is `docs/runbooks/email-deliverability.md`.
- Bounces from `privaterelay.appleid.com` addresses mean step 8 is missing or a sending source
  changed: see `docs/runbooks/email-deliverability.md`.
