# Runbook: admin (spec 012)

How the founder and staff use `/admin`: signing in, people and roles, florists and their
applications, the checkout flags and the audit log. Code: the sign-in core in `src/lib/auth/`
(admin instance `admin.ts`), the guard and the users, audit and flags commands in
`src/modules/admin/`, the florist commands in `src/modules/partners/admin/`, the pages in
`src/app/admin/`. Admin is English only and is never indexed (`noindex`, `no-store`,
`Disallow: /admin/`). On staging and PR environments the basic-auth wall of spec 040 stands in
front of `/admin` as well.

## Sign in

1. Open `/admin/sign-in`, type your email and press the button. The page always says a link was
   sent, whether or not the address may sign in: only an address with an active admin profile and
   at least one role gets an email.
2. The email holds one link to `/admin/sign-in/confirm`. It carries no address, works once and
   expires after one hour. Opening it shows a "Continue" button; nothing is used up until you press
   it, so a mail scanner's preview cannot spend the link.
3. Press "Continue". You land on `/admin`. The session lasts 12 hours and is never extended; after
   that, sign in again.

- **At most 5 links per address per hour.** A sixth request in the hour sends nothing and the page
  still says a link was sent. Wait for the hour to pass.
- **"This link has expired"** means the link was used already or is older than one hour. Ask for a
  new one.
- **No email at all**: the address has no active profile or no role (see the next section), the
  hourly limit was reached, or delivery failed (`docs/runbooks/email-deliverability.md`). Outside
  staging and production no email leaves the app: the capturing mailer keeps it for the tests.
- The mailbox that receives your sign-in links must have two-factor sign-in (spec 012 §13 Q6): it
  is the second factor of admin.

## Grant a role

The four roles and what each may do (`ADMIN_PERMISSIONS` in `src/modules/admin/permissions.ts`):

| Permission | admin | ops | finance | content |
|---|---|---|---|---|
| `users.manage` (roles, deactivate) | yes | | | |
| `audit.read` | yes | | | |
| `flags.toggle` (high-risk flags: admin only) | yes | | | |
| `partner.edit`, `partner.status`, `application.manage` | yes | yes | | |
| `partner.payout` (payouts in the catalogue mapping) | yes | | yes | |
| `orders.view` | yes | yes | yes | |
| `orders.view_pii` (the recipient on an order) | yes | yes | | |

Later specs add their own rows to the same constant; the page shows each person only what their
roles allow, and an action they may not take answers "not allowed" and changes nothing.

- **The first account (yours).** Nobody can sign in to grant the first role, so run, with
  `DATABASE_URL_UNPOOLED` of the target database in your shell:
  `pnpm admin:grant --email <your address> --name "<display name>" --role admin`.
  It creates or updates the user, the profile and the role in one transaction, recorded in the
  audit log on the `cli` channel, and prints the outcome without the address.
- **Everyone after that:** `/admin/users` (admin role only). Enter the address, display name and
  role and grant it. The same form adds a second role to someone who has one. They can sign in at
  once.
- **Remove a role:** on `/admin/users`, revoke it. Their sessions are deleted in the same
  transaction, so their next request is signed out. You cannot remove your own admin role.

## Deactivate a user

On `/admin/users`, deactivate the person. That removes every role and deletes every session of
theirs in the same transaction; their next request is unauthenticated and the sign-in page sends
them nothing. You cannot deactivate yourself. To bring someone back, grant them a role again (it
clears the deactivation).

If two people edit the same person at once, the second save answers with a conflict and changes
nothing: reload the page and try again.

## Onboard and activate a florist (partner)

A florist's status follows one graph: `onboarding` to `active` or `offboarded`; `active` to
`paused` or `offboarded`; `paused` to `active` or `offboarded`. A `demo` row (seed data only) can
only be offboarded. Nothing but the admin pages can change a status: the database refuses any other
status change with `STATUS_FLIP_OUTSIDE_ADMIN`, even from a migration.

1. **Create** at `/admin/partners/new` (or convert an application, below). A new florist starts
   as `onboarding`.
2. **Profile**: legal name, city label, country, notification channel, contact email and phone
   (the phone must be valid for the florist's country), payout currency and daily capacity.
3. **Terms**: record the date the florist signed the agreement (with its data-processing clauses)
   and the version they signed. The agreement itself is filed on the florist's contracts tab.
4. **Coverage**: the cities or postcode zones they deliver to. **Days off**: their blackout dates.
5. **Catalogue mapping**: which bouquets and sizes they make, and the payout for each, in the
   payout currency (role `admin` or `finance`). A payout is a business figure and is never shown
   to a buyer.
6. **Activate**: set the status to `active`. The page refuses and lists what is missing until all
   four hold: signed terms recorded, at least one coverage row, at least one bouquet they can make
   with a payout, and a contact for the chosen channel.

A wrong activation is undone here, never in code: set `active` to `paused`. To stop working with
a florist, set `offboarded`.

## Read and answer applications

Applications come from the "become a florist" form (spec 011). `/admin/applications` lists them;
opening one writes an `application.viewed` row in the audit log.

- **Contacted**: after you have written or called, mark it contacted.
- **Convert**: creates an `onboarding` florist filled in from the application and links the two.
  Continue at step 2 of the section above.
- **Reject**: needs a short reason, kept with the application. Say no to the applicant yourself;
  the app sends them nothing.

An application that was never converted is deleted 12 months after its last change by the daily
retention sweep. A converted one is kept as the record of how the florist came to us.

## Toggle the checkout flags

`/admin/flags` lists every flag the registry (`src/config/feature-flags.ts`) names, one row per
scope, with its current value. Toggling needs the admin role. The two checkout flags of spec 012:

- **`checkout.open`** (per destination country): the demo checkout is open for that destination.
  What opening a country involves is `docs/runbooks/checkout.md`, "Opening and closing the demo
  per country".
- **`checkout.demo_guard`** (global, high-risk): while it is on, every checkout is a demo. To
  change it, type the key exactly into the confirmation field; anything else changes nothing. What
  must be true before it goes off is `docs/runbooks/checkout.md`, "What turning the guard off
  requires".

Other flags on the page belong to later specs and are explained in their own runbooks (the
runbook index names them). A key that the database holds but the registry does not name is shown
as **orphaned**, with no control: it is left over from removed code, and toggling it would do
nothing.

## Read the audit log

`/admin/audit` (admin role only). Filter by entity (table), actor, action and date.

- Every admin write is one row per changed row: who (actor), what (`action`, for example
  `partner.status.active` or `flags.toggle`), which table and row, when, the request id, the
  reason where one was given, and the channel (`admin` for the pages, `cli` for `pnpm admin:grant`). The
  database writes it in the same transaction as the change, so a change without its row cannot
  exist.
- Personal values (contact email and phone, legal name, application contact fields) show as
  "changed": the log records that they changed, never what they were.
- `order.viewed` and `application.viewed` rows record who opened an order's or an application's
  detail, with no values.
- The log cannot be edited or deleted by anyone. The daily retention sweep deletes rows older
  than 3 years.

To answer "who changed this?": filter by the entity and the date, then read the actor and the
request id. The same request id is on the app's log line for that request.

## What to do when a toggle did not show

1. **Check it was saved.** Reload `/admin/flags` in the same environment (staging and production
   have separate databases). Then look in `/admin/audit` for a `flags.toggle` row at that time. No
   row means nothing was saved: a conflict (someone changed the same flag first; reload and try
   again), a high-risk key not typed exactly, or a value that was already the one you chose.
2. **Wait one minute.** The app reads flags through a 60 second cache per running instance, so a
   saved change reaches every request within 60 seconds.
3. **For `checkout.open`, check the page cache.** A toggle asks the cache to refresh that
   country's shop pages (tag `catalog:{iso2}`): the origin first, then the Cloudflare edge. If
   either half failed, the change is saved but not yet visible: the app logs
   `cache.invalidate` at `warn` ("cache invalidation failed; the change is saved") and Sentry gets
   `cache.invalidate.failed` with the tag. A cached product page then keeps its old button until
   it is refreshed (up to an hour), and the checkout itself already follows the saved value (a
   closed country shows the closed message, never an error).
4. **Not willing to wait for the hour**: purge that country's product page URLs in Cloudflare
   (Caching, Purge by URL), as `docs/runbooks/site-down.md` describes for a cached error page.
   Still wrong after that, or Sentry shows repeated invalidation failures: record what you saw in
   the brief of the task that owns the flag.

## Records

The personal data admin handles is in `docs/compliance/ropa.md` (rows 41 to 44: admin users, the
sign-in email through Resend, florist and applicant contact data, the audit log). The three admin
cookies (`__Secure-fo-admin.session-token`, `.csrf-token`, `.callback-url`, all `Path=/admin`) are
in `docs/compliance/cookie-register.md`. The sign-in core and who owns which write command are in
`docs/architecture.md`, "The sign-in core and its surfaces".
