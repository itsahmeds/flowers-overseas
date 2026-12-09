# Runbook: admin (spec 012)

How the founder and staff use `/admin`: signing in, people and roles, florists and their
applications, the checkout flags, the audit log and the order actions (spec 020a: reroute,
cancel, refund, resend). Code: the sign-in core in `src/lib/auth/`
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

- **At most 5 links per address per hour, counted per surface.** A sixth request in the hour sends
  nothing and the page still says a link was sent. Wait for the hour to pass. Admin, the buyer
  account and the florist portal each keep their own count (`sign_in:admin`, `sign_in:buyer`,
  `sign_in:florist` in `auth_email_send`), so requests on the public account sign-in, yours or a
  stranger's, never use up your admin links.
- **Locked out of admin** (someone keeps asking for links with your address at `/admin/sign-in`,
  so none arrives): clear the admin count for your address and ask for a link again. With
  `DATABASE_URL_UNPOOLED` of the target database in your shell:

  ```sh
  read -r "ADMIN_EMAIL?Your admin address: "   # zsh; in bash: read -r -p "..." ADMIN_EMAIL
  psql "$DATABASE_URL_UNPOOLED" -v addr="$ADMIN_EMAIL" <<'SQL'
  DELETE FROM public.auth_email_send
  WHERE identifier_hash =
    encode(sha256(convert_to('sign_in:admin:' || lower(btrim(:'addr')), 'UTF8')), 'hex');
  SQL
  unset ADMIN_EMAIL
  ```

  It prints `DELETE <n>` and nothing else; the address is read, not typed into the command, so it
  stays out of your shell history. The table holds only hashes. If the flood goes on, five more
  requests lock the hour again, so run it just before you ask for your link. No script prints a
  sign-in link: links go only to your mailbox.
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

## Order actions: what every one has in common

Spec 020a. On `/admin/orders/{id}` the **Actions** panel shows exactly the controls the order's
status and your role allow; a control that cannot act is not there, and its reason is printed in
its place ("Needs the admin role.", "The bouquet is being made or delivered. Refund instead.").
Code: `src/modules/admin/order-actions/` (the four commands and `runOrderAction`), the panel in
`src/app/admin/(signed-in)/orders/[id]/`.

- **Who may press what** (`src/modules/admin/permissions.ts`): reroute and resend need the
  `admin` or `ops` role; cancel and refund need `admin`. `finance` has no action.
- **Demo orders** show "Demo order: no actions". **Test orders** show every control except a
  resend of a buyer email (a test order sends the buyer nothing).
- **A form acts once.** Pressing twice, or a double click, does nothing the second time. If the
  order changed after you opened the page (a florist answered, a refund settled), the action is
  refused with "This order changed after you opened it. Nothing was done." Reload and decide again.
- **Every action that took effect** writes one `admin_order_action` row and one `/admin/audit`
  row (`order.action.reroute`, `.cancel`, `.refund_full`, `.refund_partial`, `.resend`) in the
  same transaction. A refused action writes neither. The panel's history lists them for the order.
- **The note** is optional (required only for the reason **Other**), at most 280 characters, and
  internal: it is kept in the audit log for 3 years and never reaches the buyer, a florist, a log
  line or analytics. **Do not type names, addresses or phone numbers in it.**
- **The buyer never sees your reason or note.** They hear of an action only through the usual
  emails (the cancellation email on a cancel, the refund email on a refund, nothing on a reroute)
  and their tracking page.

## Reroute an order

For an order **no florist has taken** (status `no_partner_available`), usually after the "No
florist" alert. Admin or ops.

1. Phone the florist first and make sure they can make it on the date.
2. On the order, read the line "Cancelled automatically at {time} ({city}) unless rerouted": it
   gives the deadline in your zone and in the delivery's own zone. After it, the order is
   cancelled and refunded on its own.
3. Press **Reroute**. The list shows only florists who cover the address, make the bouquet, are
   open with room on the date and can sign in, best first, with their payout. A florist who
   declined or did not answer this order earlier is marked so.
4. Press **Offer this order** on the florist's row. They receive the offer email in their own
   language with the usual time to answer; the order goes back to `routed`. The buyer is told
   nothing, because nothing changed for them.

"No florist is eligible": check that florist's coverage, capacity and blackouts on its page
under Florists, then reload. "That florist can no longer take this order": a blackout or a full
day arrived since you opened the dialog; choose another. "It is too late for this order to arrive
on its date": cancel it instead.

## Cancel an order

Admin only. Possible from the moment the payment is secured until the florist starts making the
bouquet (statuses `authorised`, `paid_unrouted`, `routed`, `no_partner_available`,
`manual_reroute`, `accepted`, `paid`). Once it is being made, refund instead.

1. Press **Cancel the order** and choose why:
   - **The buyer asked**: the buyer phoned or wrote to cancel. They read "You cancelled this
     order." on their tracking page, their confirmation page and the cancellation email.
   - **No florist can make it** or **Other** (with a note): they read "We could not deliver this
     order."
   Once a florist has accepted (`accepted`, `paid`), only **The buyer asked** is offered.
2. The dialog lists what will happen: a full refund of what is left to the card or wallet the
   buyer paid with (there is no amount to type), the florist told to stop, a payout adjustment for
   an accepted florist, and the buyer's cancellation email. Press **Cancel the order**.

The refund then runs on its own. If it fails, the order's refunds list shows it failed and the
panel offers **Retry in full** (see the next section).

## Refund an order

Admin only. Refunds always go back to the card or wallet the buyer paid with, in the currency they
paid, and never add up to more than was charged.

- **Refund in full** (from `paid` through `resolved`, while something is left): refunds exactly
  what is left (charged minus refunds already requested, pending or done). Choose a reason. The
  order ends `refunded_full`.
- **Refund in part** (same statuses, while at least two minor units are left): type the amount in
  the buyer's currency, with a dot or a comma before the cents ("12.50", "12,50"); it must be less
  than what is left, otherwise use Refund in full. The **Suggested** amounts (an add-on's price
  when it was missing, 30 % of the bouquet for a substitution complaint, 20 % of the order for a
  late delivery) only fill the field; nothing is sent until you press **Refund**. The order's
  status does not change.
- **Retry in full** (a `cancelled` order whose automatic refund failed): refunds what is left with
  the cancellation's own reason, once no refund is still on its way.
- **A payment taken on an abandoned order**: only **Refund in full**, reason **Other**.

Reasons: add-on missing, late delivery, substitution complaint, quality, goodwill, duplicate,
other (with a note). The buyer receives the refund email and a credit note. The refunds list shows
every refund (status, amount, reason, who asked, when it succeeded) and what is left. "Refunds
from this page start once the card provider is connected": the provider keys are not set in this
environment (`docs/runbooks/payments.md`).

## Resend an email

Admin or ops. The order's **Emails** list shows every email sent for it (which email, to whom,
status, time), never an address. **Resend** appears only where it still makes sense: the order
confirmation, delivery photo, refund and credit note at any time once sent; "Being made" and "On
its way" while the order is at that step; the cancellation email on a cancelled order; a florist's
offer while it is still open, "Order confirmed" until delivery, and "Offer withdrawn" until the
delivery date. Reminders and your own alerts are never resent.

A resend goes to the address on the order as it is now, in the reader's language, as a new email
with a new sign-in link for a florist. At most **3 resends of one email to one person per order in
24 hours** ("Already resent 3 times in 24 hours"). While the `notifications.email` flag is off the
new row stays "Held" and nothing leaves. To send to a different address, the order must be
corrected first (spec 020b); until then, reply from your own mailbox.

## Records

The personal data admin handles is in `docs/compliance/ropa.md` (rows 41 to 44: admin users, the
sign-in email through Resend, florist and applicant contact data, the audit log; row 56: the order
actions record). The three admin
cookies (`__Secure-fo-admin.session-token`, `.csrf-token`, `.callback-url`, all `Path=/admin`) are
in `docs/compliance/cookie-register.md`. The sign-in core and who owns which write command are in
`docs/architecture.md`, "The sign-in core and its surfaces".
