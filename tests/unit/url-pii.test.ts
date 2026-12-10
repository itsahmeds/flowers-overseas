/**
 * T-59 (spec 001 §14 A20, AC-55; TASK-160): no PII in our URLs.
 *
 * `urlPiiViolations(root)` fails when:
 * - (a) a dynamic segment under `src/app/` (`[x]`, `[...x]`, `[[...x]]`) is a name `isRedactedKey`
 *   accepts;
 * - (b) an entry of `QUERY_KEYS` (`src/config/url-keys.ts`) or of `EXTERNAL_QUERY_KEYS` (below) is
 *   such a name;
 * - (c) the code under `src/` names a query key that is in neither list: a string first argument
 *   to a `URLSearchParams` `get`, `getAll`, `has`, `set`, `append` or `delete`; a key of an object
 *   literal given to `new URLSearchParams({…})`; or a `?key=` / `&key=` inside a string or template
 *   literal. An `EXTERNAL_QUERY_KEYS` entry allows its key in its own file only;
 * - (e) an `EXTERNAL_QUERY_KEYS` entry's file no longer names its key.
 * And `schemaViolations()` is (d): a query-string schema honours a key outside `QUERY_KEYS`.
 *
 * **The receiver is identified by the TypeScript type checker, never by the method name** (the
 * `/break 108` carry-forward). One `ts.Program` is built from the tree's `tsconfig.json` over
 * `src/`, and for each call the checker gives the symbol of the method name; the call counts when
 * one of its declarations belongs to an interface or class named `URLSearchParams`, or to one that
 * inherits from it (Next's `ReadonlyURLSearchParams` overrides `set`/`append`/`delete`). A
 * `Headers`, `Map` or `Set` with the same method names never counts. The `receiver: "name"` mode
 * exists only to prove that: on the real tree it goes red.
 *
 * Said plainly (AC-55): a key built at run time is not seen, and a visitor can type `?email=` into
 * any URL. That URL is not ours; AC-54's scan keeps it out of logs and Sentry.
 */
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { REDACTED_KEYS, isRedactedKey } from "../../src/lib/logger";
import { ListingSearchParamsSchema } from "../../src/modules/catalog/schemas";
import { listingSorts } from "../../src/modules/catalog/types";

const repoRoot = resolve(__dirname, "../..");

/**
 * Query keys of URLs we do not route (advisor fix 1): a third party's loader, a map or share link,
 * a payment redirect. Each entry is `path#key` with a one-line reason. It lives here and not in
 * `src/config/url-keys.ts`, so no schema of ours can read it and start honouring a key such as
 * `id`. Adding an entry means changing this file, and the reviewer names that change.
 */
const EXTERNAL_QUERY_KEYS: readonly {
  readonly entry: string;
  readonly reason: string;
}[] = [
  {
    entry: "src/modules/analytics/ga4.ts#id",
    reason:
      "Google's tag loader takes the measurement id as `?id=` (ga4.ts L13)",
  },
  // Spec 012 §2.2 (TASK-217): the admin sign-in core. None of these URLs is public or indexable
  // (`/admin` is `noindex, nofollow` and disallowed), none carries personal data, and none is a
  // listing key, so `QUERY_KEYS` (which the listing rewrites read) must not learn them.
  {
    entry: "src/lib/auth/surface.ts#t",
    reason:
      "the emailed sign-in link `{confirm}?t={token}`, spec 012 §2.2 and §5.2 `ConfirmSignInSchema`",
  },
  {
    entry: "src/lib/auth/surface.ts#state",
    reason:
      "the sign-in page's state after a request, a confirm or a sign-out (`sent`, `expired`, `signed-out`)",
  },
  {
    entry: "src/lib/auth/surface.ts#token",
    reason:
      "Auth.js's email callback reads `?token=`; the core builds that URL in process and never sends it",
  },
  {
    entry: "src/lib/auth/surface.ts#callbackUrl",
    reason:
      "Auth.js's email callback's landing page (`/admin`), in the same in-process URL",
  },
  // Spec 004 §14 A-founder-2026-10-24a item 3 (TASK-392): the country the visitor came from,
  // carried through the `noindex`, `no-store` chooser to the not-available page's back link. A
  // registry code, never personal data; not a listing key, so `QUERY_KEYS` does not learn it.
  {
    entry: "src/modules/catalog/chooser-choice.ts#from",
    reason:
      "the chooser's carried source country (`?from={iso2}`), read and written only by the chooser",
  },
  // Spec 010 §2 (TASK-203): the checkout's one query, `?step=recipient|card|review`, on a
  // `noindex`, `no-store` page. Not a listing key, so `QUERY_KEYS` does not learn it.
  {
    entry: "src/modules/checkout/steps.ts#step",
    reason:
      "the checkout's step selector (spec 010 §2: `?step=` is the only query; no personal data)",
  },
  // Spec 010 §14 A-founder-2026-10-22 item 5 (TASK-348): `&line={n}` beside `step`, an integer
  // position from 1 to BASKET_MAX_LINES, never personal data (AC-34).
  {
    entry: "src/modules/checkout/steps.ts#line",
    reason:
      "the basket line a checkout screen is for (spec 010 §14 A-founder-2026-10-22: `&line=` is an integer position)",
  },
  // Spec 010 §2 (TASK-204): the checkout page builds the same `?step=` and `&line=` links (the
  // progress, the review's "Change", the 303 back to a refused screen).
  {
    entry: "src/app/[locale]/(checkout)/_views/CheckoutView.tsx#step",
    reason:
      "the progress and the review's Change links (`?step=`; no personal data)",
  },
  {
    entry: "src/app/[locale]/(checkout)/_views/CheckoutView.tsx#line",
    reason:
      "the review's Change link for a basket line (`&line=` is an integer position)",
  },
  {
    entry: "src/app/[locale]/(checkout)/checkout/actions.ts#step",
    reason: "the 303 back to the screen a refused post came from (`?step=`)",
  },
  {
    entry: "src/app/[locale]/(checkout)/checkout/actions.ts#line",
    reason: "the same 303's basket line (`&line=` is an integer position)",
  },
  // Spec 020a (TASK-358): /admin/orders/[id]'s outcome after a reroute or a cancel, on a
  // `noindex`, `no-store`, admin-only page. The action's name and a result code; never a note,
  // a florist or a person.
  {
    entry: "src/app/admin/(signed-in)/orders/[id]/actions.ts#action",
    reason: "/admin/orders/[id]'s last action (`reroute` or `cancel`)",
  },
  {
    entry: "src/app/admin/(signed-in)/orders/[id]/actions.ts#result",
    reason:
      "/admin/orders/[id]'s outcome line (`done`, or a refusal code such as `ORDER_CHANGED`)",
  },
  {
    entry: "src/app/admin/(signed-in)/users/actions.ts#result",
    reason:
      "/admin/users's outcome line after a grant, revoke or deactivate (`saved`, `conflict`, …)",
  }, // Spec 012 §2.3 (TASK-218): /admin/audit's GET filters and its expanded row, on a `noindex`,
  // `no-store`, admin-only page. Ids and codes only; not listing keys.
  {
    entry: "src/app/admin/(signed-in)/audit/page.tsx#entity",
    reason:
      "/admin/audit's entity filter: a table name (spec 012 §2.3, `AuditFilterSchema`)",
  },
  {
    // TASK-596 (ADM-13): one row of the entity, "who changed this order".
    entry: "src/app/admin/(signed-in)/audit/page.tsx#entityId",
    reason:
      "/admin/audit's record filter: an audit_log.entity_id (a uuid or a key); free text such as an email is dropped by `AuditFilterSchema`",
  },
  {
    entry: "src/app/admin/(signed-in)/audit/page.tsx#actor",
    reason:
      "/admin/audit's actor filter: an admin's user id, never a name (artboard: ids, never names, in URLs)",
  },
  {
    entry: "src/app/admin/(signed-in)/audit/page.tsx#action",
    reason:
      "/admin/audit's action filter: a dotted audit action (`partner.update`)",
  },
  {
    entry: "src/app/admin/(signed-in)/audit/page.tsx#from",
    reason: "/admin/audit's date filter, first day (an ISO date)",
  },
  {
    entry: "src/app/admin/(signed-in)/audit/page.tsx#to",
    reason: "/admin/audit's date filter, last day (an ISO date)",
  },
  {
    entry: "src/app/admin/(signed-in)/audit/page.tsx#open",
    reason: "/admin/audit's expanded row: an audit_log row id",
  },
  // Spec 013 §5.2 (TASK-255): Stripe's REST API, which the adapter alone calls. None of these
  // keys carries personal data: an expansion name, a Unix time, a page size and an event id.
  // (`types[]` is appended from a list the scan cannot read as a key; it carries event type names.)
  ...["expand[]", "created[gte]", "limit", "starting_after"].map((key) => ({
    entry: `src/modules/payments/stripe/adapter.ts#${key}`,
    reason:
      "Stripe's `GET /v1/payment_intents/:id` and `GET /v1/events` query (spec 013 §5.2)",
  })),
  // TASK-261: `GET /v1/refunds?charge=ch_…` (a `charge.refunded` webhook's refunds): a charge id.
  {
    entry: "src/modules/payments/stripe/adapter.ts#charge",
    reason: "Stripe's `GET /v1/refunds` filter by charge id (spec 013 §5.2)",
  },
  // Spec 012 §2.4 (TASK-220): /admin/flags's outcome after a toggle, on a `noindex`, `no-store`,
  // admin-only page. A code, a registry key and a scope reference; no person, not listing keys.
  {
    entry: "src/app/admin/(signed-in)/flags/actions.ts#result",
    reason:
      "/admin/flags's outcome line after a toggle (`on`, `off`, `unchanged`, `mismatch`, …)",
  },
  {
    entry: "src/app/admin/(signed-in)/flags/actions.ts#key",
    reason: "/admin/flags's toggled flag: a registry key (`checkout.open`)",
  },
  {
    entry: "src/app/admin/(signed-in)/flags/actions.ts#ref",
    reason: "/admin/flags's toggled scope: an ISO 3166 destination code or `*`",
  },
  // Spec 012 §2.6 (TASK-222): /admin/orders's GET filters and the poll's `since`, built by
  // `orderQueueHref` on a `noindex`, `no-store`, admin-only page. Codes and dates only; not
  // listing keys (`page` is already one).
  {
    entry: "src/modules/admin/orders.ts#status",
    reason: "/admin/orders's status filter: an `order_status` key (`routed`)",
  },
  {
    entry: "src/modules/admin/orders.ts#country",
    reason: "/admin/orders's destination filter: an ISO 3166 alpha-2 code",
  },
  {
    entry: "src/modules/admin/orders.ts#deliveryFrom",
    reason: "/admin/orders's delivery-date filter, first day (an ISO date)",
  },
  {
    entry: "src/modules/admin/orders.ts#deliveryTo",
    reason: "/admin/orders's delivery-date filter, last day (an ISO date)",
  },
  {
    entry: "src/modules/admin/orders.ts#placedFrom",
    reason: "/admin/orders's placed-date filter, first day (an ISO date)",
  },
  {
    entry: "src/modules/admin/orders.ts#placedTo",
    reason: "/admin/orders's placed-date filter, last day (an ISO date)",
  },
  {
    entry: "src/modules/admin/orders.ts#since",
    reason:
      "the queue's head instant the open tab started from (an ISO instant), which marks rows as New",
  },
  // TASK-597 (ADM-12): "Find an order". Only `orderReferenceQuery`'s `FO-XXXX-XXXX` is kept, and
  // the box's `pattern` refuses anything else before the browser builds the URL.
  {
    entry: "src/modules/admin/orders.ts#ref",
    reason:
      "/admin/orders's Find an order: an order reference `FO-XXXX-XXXX` (derived from the uuid, not personal)",
  },
  // Spec 011 §2, §7 (TASK-212): the florist sign-in pages under `FLORIST_BASE_PATH` (`noindex`,
  // `private, no-store`, 404 in production). `hl` is the language before sign-in (en, pl, de);
  // `state` and `t` are the shared core's (above). None carries personal data, and none may become
  // a listing key: `QUERY_KEYS` feeds the listing rewrites, so `?hl=` there would send a public
  // page to the parameter route.
  {
    entry: "src/lib/auth/florist.ts#hl",
    reason:
      "the next florist page's language after a sign-in request or a failed confirm (spec 011 §7)",
  },
  {
    entry: "src/app/vendor/sign-in/page.tsx#state",
    reason:
      "the florist sign-in page's language links keep its state (`sent`, `expired`, `signed-out`)",
  },
  {
    entry: "src/app/vendor/sign-in/page.tsx#hl",
    reason: "the florist sign-in page's language links (spec 011 §7)",
  },
  {
    entry: "src/app/vendor/sign-in/confirm/page.tsx#t",
    reason:
      "the confirm page's language links keep the emailed token on the same page (no address, spec 011 AC-19)",
  },
  {
    entry: "src/app/vendor/sign-in/confirm/page.tsx#hl",
    reason: "the florist confirm page's language links (spec 011 §7)",
  },
  {
    entry: "src/app/vendor/days/shop.ts#shop",
    reason:
      "the florist days page's shop picker: a partner uuid the member belongs to, checked against the memberships (spec 024 §2; TASK-585)",
  }, // TASK-521: the keys added since TASK-449, TASK-488 and TASK-492 merged. Each is a fixed word,
  // a uuid, a signed token, a code or a third party's API parameter; none is personal data.
  {
    entry: "src/modules/catalog/chooser-choice.ts#q",
    reason:
      "the search words the buyer typed, carried through the country chooser to the results page (spec 045 §2.7, AC-13; TASK-402); never logged",
  },
  {
    entry: "src/modules/ops/pushover.ts#token",
    reason:
      "Pushover's API app token on the receipt lookup URL Pushover defines (TASK-488); a secret, not personal data. Sends go as a JSON body (TASK-521)",
  },
  {
    entry: "src/lib/auth/buyer.ts#return",
    reason:
      "the account sign-in's return path, checked by `isBuyerReturnPath` (our own path only)",
  },
  {
    entry: "src/lib/auth/buyer.ts#state",
    reason: "the account sign-in page's fixed state word after an invalid link",
  },
  {
    entry: "src/modules/payments/stripe/adapter.ts#source",
    reason:
      "Stripe's events list filter, a Stripe object id, server to Stripe only",
  },
  {
    entry: "src/modules/invoices/nbp.ts#format",
    reason: "the NBP exchange-rate API's `?format=json`",
  },
  {
    entry: "src/lib/storage.ts#download",
    reason:
      "the in-memory storage fake's signed download name (`contract-{code}-{kind}-v{n}.pdf`); R2 uses its own header",
  },
  {
    entry: "src/modules/invoices/download.ts#t",
    reason:
      "a signed, expiring invoice link token over the invoice uuid (no personal value)",
  },
  {
    entry: "src/app/[locale]/(account)/account/invoices/[invoiceId]/route.ts#t",
    reason: "the same signed invoice token, read back by the signed-in route",
  },
  {
    entry:
      "src/app/[locale]/(account)/account/orders/[reference]/actions.ts#cancel",
    reason: "the order page's fixed state word after a buyer cancel (`review`)",
  },
  {
    entry: "src/modules/analytics/mp/client.ts#measurement_id",
    reason:
      "GA4 Measurement Protocol's measurement id, server to Google (spec 023; TASK-492)",
  },
  {
    entry: "src/modules/analytics/mp/client.ts#api_secret",
    reason:
      "GA4 Measurement Protocol's API secret in the URL Google defines, server to Google only (TASK-492)",
  },
  {
    entry: "src/app/admin/(signed-in)/applications/actions.ts#result",
    reason: "the admin applications page's fixed outcome word",
  },
  {
    entry: "src/app/admin/(signed-in)/discounts/actions.ts#result",
    reason: "the admin discounts page's fixed outcome word (TASK-444)",
  },
  {
    entry: "src/modules/admin/finance/range.ts#from",
    reason: "the admin finance range's ISO start date",
  },
  {
    entry: "src/modules/admin/finance/range.ts#basis",
    reason: "the admin finance range's fixed basis word",
  },
  {
    entry: "src/modules/admin/finance/range.ts#mode",
    reason: "the admin finance range's fixed mode word",
  },
  {
    entry: "src/modules/admin/finance/range.ts#country",
    reason: "the admin finance filter's ISO country code",
  },
  {
    entry: "src/modules/admin/finance/range.ts#partner",
    reason: "the admin finance filter's partner code (a business slug)",
  },
  {
    entry: "src/app/admin/(signed-in)/finance/export/route.ts#kind",
    reason: "the admin finance export's fixed kind word",
  },
  {
    entry: "src/app/admin/(signed-in)/orders/[id]/actions.ts#ref",
    reason: "a resend's delivery row or a refund row uuid (TASK-361)",
  },
  {
    entry: "src/app/admin/(signed-in)/partners/actions.ts#form",
    reason: "which admin partner form answered, a fixed word",
  },
  {
    entry: "src/app/admin/(signed-in)/partners/actions.ts#result",
    reason: "the admin partner form's fixed outcome word",
  },
  {
    entry: "src/app/admin/(signed-in)/partners/actions.ts#err",
    reason: "the refused fields as `field:code` pairs, never the typed values",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#form",
    reason: "which contract form answered, a fixed word (TASK-442)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#result",
    reason: "the contract form's fixed outcome word (TASK-442)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#entry",
    reason: "the edited contract's uuid (TASK-442)",
  },
  {
    entry: "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#err",
    reason: "the refused contract fields as `field:code` pairs (TASK-442)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/contracts/upload/route.ts#form",
    reason: "which contract form answered, a fixed word (TASK-442)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#result",
    reason: "the relationship form's fixed outcome word",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#form",
    reason: "which relationship form answered, a fixed word",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#entry",
    reason: "the edited relationship row's uuid",
  },
  {
    entry:
      "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#err",
    reason: "the refused fields as `field:code` pairs",
  },
  {
    entry: "src/modules/partners/portal/view.ts#subject",
    reason:
      "the florist portal's `mailto:` to our support address; the subject names the bouquet (spec 030b AC-55; TASK-444)",
  },
  {
    entry: "src/app/admin/(signed-in)/applications/page.tsx#status",
    reason: "the admin applications filter's fixed status word",
  },
  {
    entry: "src/app/admin/(signed-in)/basket-reminders/page.tsx#range",
    reason:
      "the admin basket-reminder report's range (`7d`, `30d`, `90d`; TASK-449)",
  },
  {
    entry: "src/app/admin/(signed-in)/finance/page.tsx#kind",
    reason: "the admin finance export link's fixed kind word",
  },
  {
    entry: "src/app/admin/(signed-in)/supply/page.tsx#country",
    reason: "the Supply matrix's ISO country code (TASK-443)",
  },
  {
    entry: "src/app/admin/(signed-in)/supply/page.tsx#flag",
    reason: "the Supply matrix's fixed flag word",
  },
  {
    entry: "src/app/admin/(signed-in)/supply/page.tsx#tab",
    reason: "the product editor's fixed tab word, linked from the matrix",
  },
  {
    entry: "src/app/admin/(signed-in)/supply/export/route.ts#country",
    reason: "the supply CSV's ISO country code",
  },
  {
    entry: "src/app/admin/(signed-in)/supply/export/route.ts#partner",
    reason: "the supply CSV's partner code (a business slug)",
  },
  {
    entry: "src/app/admin/(signed-in)/supply/export/route.ts#includeDemo",
    reason: "the supply CSV's demo switch, a fixed word",
  },
  {
    entry: "src/app/admin/(signed-in)/partners/[code]/prices/page.tsx#tab",
    reason: "the product editor's fixed tab word",
  },
  {
    entry: "src/app/admin/(signed-in)/partners/[code]/prices/page.tsx#country",
    reason: "the Supply matrix link's ISO country code",
  },
  {
    entry: "src/app/admin/(signed-in)/partners/[code]/prices/page.tsx#partner",
    reason: "the supply CSV link's partner code (a business slug)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/made-by.tsx#country",
    reason: "the Supply matrix link's ISO country code",
  },
  // TASK-522 part 6: the query keys of our own `noindex` account, review, plan and admin pages,
  // their actions' 303s, and three provider APIs. Each value is a fixed word, a code, a number,
  // a date or an opaque token; none is a name, an email, a phone or an address. Not listing keys,
  // so `QUERY_KEYS` (which the listing rewrites read) does not learn them.
  {
    entry: "src/app/[locale]/(account)/account/details/actions.ts#state",
    reason:
      "the page's state after an action (a fixed word such as `sent` or `done`)",
  },
  {
    entry: "src/app/[locale]/(account)/account/details/email-actions.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry:
      "src/app/[locale]/(account)/account/emails/confirm/actions.ts#emails",
    reason: "the email change's outcome (a fixed word)",
  },
  {
    entry: "src/app/[locale]/(account)/account/emails/confirm/actions.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry:
      "src/app/[locale]/(account)/account/orders/[reference]/actions.ts#save",
    reason: "the order page's save outcome (`limit`)",
  },
  {
    entry:
      "src/app/[locale]/(account)/account/privacy-request/actions.ts#erase",
    reason: "the erasure flow's confirm step (`confirm`)",
  },
  {
    entry:
      "src/app/[locale]/(account)/account/privacy-request/actions.ts#state",
    reason:
      "the page's state after an action (a fixed word such as `sent` or `done`)",
  },
  {
    entry: "src/app/[locale]/(account)/account/privacy-request/actions.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/app/[locale]/(account)/account/privacy/actions.ts#erase",
    reason: "the erasure flow's confirm step (`confirm`)",
  },
  {
    entry: "src/app/[locale]/(account)/account/privacy/actions.ts#state",
    reason:
      "the page's state after an action (a fixed word such as `sent` or `done`)",
  },
  {
    entry: "src/app/[locale]/(account)/account/privacy/export/route.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/app/[locale]/(account)/account/privacy/page.tsx#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/app/[locale]/(account)/account/recipients/actions.ts#remove",
    reason:
      "the saved recipient's row uuid for the confirm step; no name or address",
  },
  {
    entry: "src/app/[locale]/(account)/account/recipients/actions.ts#state",
    reason:
      "the page's state after an action (a fixed word such as `sent` or `done`)",
  },
  {
    entry:
      "src/app/[locale]/(account)/account/reminders/unsubscribe/actions.ts#state",
    reason:
      "the page's state after an action (a fixed word such as `sent` or `done`)",
  },
  {
    entry: "src/app/[locale]/(checkout)/_views/AccountTouchpoints.tsx#return",
    reason: "where to land after sign-in (`checkout` or a site path)",
  },
  {
    entry: "src/app/[locale]/(review)/review/[token]/actions.ts#count",
    reason: "the review text's length in graphemes, never the text",
  },
  {
    entry: "src/app/[locale]/(review)/review/[token]/actions.ts#error",
    reason: "the review form's refused field (`rating` or `long`)",
  },
  {
    entry: "src/app/[locale]/(review)/review/[token]/actions.ts#r",
    reason: "the star (1 to 5) the review invite's link preselects",
  },
  {
    entry: "src/app/[locale]/(track)/plan/[token]/actions.ts#cancel",
    reason: "the plan page's cancel step (`review` or `done`)",
  },
  {
    entry: "src/app/[locale]/(track)/plan/[token]/page.tsx#cancel",
    reason: "the plan page's cancel step (`review` or `done`)",
  },
  {
    entry: "src/app/admin/(signed-in)/alerts/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/alerts/actions.ts#settings",
    reason: "the alert settings' save outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/alerts/actions.ts#test",
    reason: "the test alert's outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/alerts/page.tsx#alert",
    reason: "the alert list's alert-name filter (a registry name)",
  },
  {
    entry: "src/app/admin/(signed-in)/alerts/page.tsx#severity",
    reason: "the alert list's severity filter (`P1` to `P3`)",
  },
  {
    entry: "src/app/admin/(signed-in)/alerts/page.tsx#status",
    reason: "an admin list's status filter (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/blog/actions.ts#refusal",
    reason: "a refusal code (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/blog/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/blog/cover-picker.tsx#upload",
    reason: "the media page's upload panel switch (`1`)",
  },
  {
    entry: "src/app/admin/(signed-in)/blog/view.tsx#attach",
    reason: "the blog cover picker's switch on /admin/media (`blog`)",
  },
  {
    entry: "src/app/admin/(signed-in)/blog/view.tsx#cover",
    reason: "the cover the picker chose: a media asset id",
  },
  {
    entry: "src/app/admin/(signed-in)/business-enquiries/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/business-enquiries/page.tsx#destination",
    reason: "a destination country filter (an ISO code)",
  },
  {
    entry: "src/app/admin/(signed-in)/business-enquiries/page.tsx#status",
    reason: "an admin list's status filter (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/[id]/applied.tsx#locale",
    reason: "a locale code (`en`, `de`, `pl`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/[id]/applied.tsx#tab",
    reason: "the admin product editor's fixed tab word",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/[id]/page.tsx#outcome",
    reason: "the import rows' outcome filter (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/actions.ts#apply",
    reason: "the import apply outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/actions.ts#line",
    reason: "the refused import line's number",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/actions.ts#outcome",
    reason: "the import rows' outcome filter (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/actions.ts#reasons",
    reason: "the import warning's save outcome (`saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/actions.ts#sku",
    reason: "a catalogue SKU",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/actions.ts#why",
    reason: "the import refusal's reason code",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/import/page.tsx#format",
    reason: "the import template's file format (`xlsx` or `csv`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx#locale",
    reason: "a locale code (`en`, `de`, `pl`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx#tab",
    reason: "the admin product editor's fixed tab word",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx#upload",
    reason: "the media page's upload panel switch (`1`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#amount",
    reason: "the price form's echoed amount text",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#country",
    reason: "an ISO country code",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#locale",
    reason: "a locale code (`en`, `de`, `pl`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#rule",
    reason: "a refused rule and field pair (`rule:field`)",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#tab",
    reason: "the admin product editor's fixed tab word",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#tier",
    reason: "a catalogue size key",
  },
  {
    entry: "src/app/admin/(signed-in)/catalogue/products/actions.ts#unmet",
    reason: "a go-live condition code the product does not meet",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#code",
    reason: "a refusal or publish code (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#field",
    reason: "the name of a refused form field",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#fiscal",
    reason: "the fiscal settings' save outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#fiscalStep",
    reason: "the go-live fiscal confirm step's fixed word (`check`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#publish",
    reason: "the country publish outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#reason",
    reason: "a refusal reason code (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/countries/[iso2]/calendar/actions.ts#date",
    reason: "a calendar date (`YYYY-MM-DD`)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/countries/[iso2]/calendar/actions.ts#month",
    reason: "the calendar's month (`YYYY-MM`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/calendar/page.tsx#date",
    reason: "a calendar date (`YYYY-MM-DD`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/calendar/page.tsx#month",
    reason: "the calendar's month (`YYYY-MM`)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#deliveryDays",
    reason: "the country form's echoed delivery weekdays",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#field",
    reason: "the name of a refused form field",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#fiscalStep",
    reason: "the VAT correction's confirm step's fixed word (`check`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#guide",
    reason: "the country form's echoed guide switch (`on` or `off`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#ianaZone",
    reason: "the country form's echoed IANA time zone",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#refused",
    reason: "a refusal code (a fixed word)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#sameDayCutoffLocal",
    reason: "the country form's echoed cutoff time (`HH:MM`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#saved",
    reason: "the country form's save outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#step",
    reason: "the country form's check step (`check`)",
  },
  {
    entry:
      "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#sundayDelivery",
    reason: "the country form's echoed Sunday setting (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#unchanged",
    reason: "the country form's nothing-changed note (`1`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx#field",
    reason: "the name of a refused form field",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx#ianaZone",
    reason: "the country form's echoed IANA time zone",
  },
  {
    entry:
      "src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx#vatPercent",
    reason: "the VAT correction's echoed percentage (a number such as `23`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/fiscal.ts#supplyModel",
    reason: "the echoed supply model (`principal` or `agent`)",
  },
  {
    entry: "src/app/admin/(signed-in)/countries/[iso2]/fiscal.ts#vatPercent",
    reason: "the echoed VAT percentage (a number such as `23`)",
  },
  {
    entry: "src/app/admin/(signed-in)/coverage/actions.ts#core",
    reason: "the coverage core's save outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/coverage/actions.ts#coreSize",
    reason: "the coverage core's product count",
  },
  {
    entry: "src/app/admin/(signed-in)/coverage/actions.ts#order",
    reason: "the country's order save outcome (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/coverage/actions.ts#tab",
    reason: "the admin product editor's fixed tab word",
  },
  {
    entry: "src/app/admin/(signed-in)/coverage/page.tsx#show",
    reason: "the coverage page's filter (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/flags/actions.ts#missing",
    reason: "the go-live refusal's missing item codes",
  },
  {
    entry: "src/app/admin/(signed-in)/media/[id]/page.tsx#tab",
    reason: "the admin product editor's fixed tab word",
  },
  {
    entry: "src/app/admin/(signed-in)/media/page.tsx#reason",
    reason: "a refusal reason code (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/media/page.tsx#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/media/page.tsx#upload",
    reason: "the media page's upload panel switch (`1`)",
  },
  {
    entry: "src/app/admin/(signed-in)/publish/actions.ts#code",
    reason: "a refusal or publish code (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/publish/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/publish/actions.ts#url",
    reason: "the page URL an admin asked to publish (a public site path)",
  },
  {
    entry: "src/app/admin/(signed-in)/reviews/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/reviews/page.tsx#status",
    reason: "an admin list's status filter (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/risk/outcome.ts#code",
    reason:
      "a refused risk decision's refusal code (a fixed word such as `REASON_NOT_ALLOWED`)",
  },
  {
    entry: "src/app/admin/(signed-in)/risk/outcome.ts#result",
    reason:
      "a risk decision's outcome code (a fixed word such as `approved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/search/page.tsx#days",
    reason: "the search report's window in days",
  },
  {
    entry: "src/app/admin/(signed-in)/search/page.tsx#locale",
    reason: "a locale code (`en`, `de`, `pl`)",
  },
  {
    entry: "src/app/admin/(signed-in)/subscriptions/[id]/page.tsx#confirm",
    reason: "the plan page's confirm panel (`delivery`)",
  },
  {
    entry: "src/app/admin/(signed-in)/subscriptions/[id]/page.tsx#delivery",
    reason: "the plan delivery row's uuid for the confirm step",
  },
  {
    entry: "src/app/admin/(signed-in)/subscriptions/actions.ts#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/app/admin/(signed-in)/subscriptions/page.tsx#destination",
    reason: "a destination country filter (an ISO code)",
  },
  {
    entry: "src/app/admin/(signed-in)/subscriptions/page.tsx#next",
    reason: "the plan list's next-delivery date filter (`YYYY-MM-DD`)",
  },
  {
    entry: "src/app/admin/(signed-in)/subscriptions/page.tsx#status",
    reason: "an admin list's status filter (a fixed word)",
  },
  {
    entry: "src/app/admin/(signed-in)/translations/page.tsx#locale",
    reason: "a locale code (`en`, `de`, `pl`)",
  },
  {
    entry: "src/app/admin/api/catalogue/import/route.ts#column",
    reason: "the refused import column's name",
  },
  {
    entry: "src/app/admin/api/catalogue/import/route.ts#count",
    reason: "the number of refused rows",
  },
  {
    entry: "src/app/admin/api/catalogue/import/route.ts#refused",
    reason: "a refusal code (a fixed word)",
  },
  {
    entry: "src/app/admin/api/catalogue/import/template/route.ts#florist",
    reason: "the import template's florist variant switch",
  },
  {
    entry: "src/app/admin/api/catalogue/import/template/route.ts#format",
    reason: "the import template's file format (`xlsx` or `csv`)",
  },
  {
    entry: "src/app/admin/api/media/route.ts#upload",
    reason: "the media page's upload panel switch (`1`)",
  },
  {
    entry: "src/app/api/waitlist/[locale]/[act]/route.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/app/api/waitlist/[locale]/join/[[...rest]]/route.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/jobs/occasion-reminders.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/jobs/privacy.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/lib/auth/oauth.ts#callbackUrl",
    reason: "the OAuth sign-in's landing page (`/admin` or the account home)",
  },
  {
    entry: "src/lib/auth/oauth.ts#error",
    reason: "the OAuth provider's error code on its redirect back",
  },
  {
    entry: "src/lib/auth/providers/sign-in.ts#return",
    reason: "where to land after sign-in (`checkout` or a site path)",
  },
  {
    entry: "src/lib/auth/providers/sign-in.ts#state",
    reason:
      "the page's state after an action (a fixed word such as `sent` or `done`)",
  },
  {
    entry: "src/lib/checkout-csp.ts#pay",
    reason: "the hosted pay variant switch (`hosted`)",
  },
  {
    entry: "src/modules/catalog/chooser-choice.ts#waitlist",
    reason: "the chooser's waitlist state (a fixed word)",
  },
  {
    entry: "src/modules/customers/reminder-http.ts#t",
    reason: "an emailed link's opaque signed token; it names no person",
  },
  {
    entry: "src/modules/notifications/emails/review-invite.ts#r",
    reason: "the star (1 to 5) the review invite's link preselects",
  },
  {
    entry: "src/modules/payments/airwallex/adapter.ts#page_num",
    reason: "Airwallex's list API page number; not a URL we route",
  },
  {
    entry: "src/modules/payments/airwallex/adapter.ts#page_size",
    reason: "Airwallex's list API page size; not a URL we route",
  },
  {
    entry: "src/modules/payments/stripe/adapter.ts#payment_intent",
    reason: "Stripe's API query for one intent's charges; not a URL we route",
  },
  {
    entry: "src/modules/referrals/ui/ShareBlock.tsx#text",
    reason:
      "WhatsApp's share URL (`wa.me/?text=`), the invite message and link; not a URL we route",
  },
  {
    entry: "src/modules/ui/admin/MediaUploadForm.tsx#reason",
    reason: "a refusal reason code (a fixed word)",
  },
  {
    entry: "src/modules/ui/admin/MediaUploadForm.tsx#result",
    reason:
      "an action's outcome code (a fixed word such as `saved` or `refused`)",
  },
  {
    entry: "src/modules/ui/admin/MediaUploadForm.tsx#upload",
    reason: "the media page's upload panel switch (`1`)",
  },
  {
    entry: "src/modules/ui/reviews/ReviewDisplay.tsx#stars",
    reason: "the reviews page's star filter (1 to 5)",
  },
  {
    entry: "src/modules/ui/reviews/ReviewDisplay.tsx#text",
    reason: "WhatsApp's chat URL with the report message; not a URL we route",
  },
  // Spec 009 §14 A-orchestrator-2026-12-10d clause 2 (TASK-627): the select route's 303 to the
  // product page's own `?tier=` and `?date=` (`PRODUCT_QUERY_KEYS`, which the parameter route
  // honours). A size key and a calendar date, never personal data; not listing keys, so
  // `QUERY_KEYS` (which the listing rewrites read) must not learn them.
  {
    entry: "src/modules/catalog/product-select.ts#tier",
    reason: "the product page's size key (`?tier=`), spec 009 §5.2",
  },
  {
    entry: "src/modules/catalog/product-select.ts#date",
    reason:
      "the product page's delivery date (`?date=`, `YYYY-MM-DD`), spec 009 §5.2",
  },
];
const EXTERNAL = EXTERNAL_QUERY_KEYS.map(({ entry }) => entry);

const METHODS = new Set(["get", "getAll", "has", "set", "append", "delete"]);
const SEGMENT = /^\[{1,2}(?:\.\.\.)?([^\]]+)\]{1,2}$/;
const LITERAL_KEY = /[?&]([A-Za-z0-9_.~%[\]-]+)=/g;

interface NamedKey {
  readonly file: string;
  readonly line: number;
  readonly key: string;
  readonly how: string;
}

type Receiver = "checker" | "name";

function posix(path: string): string {
  return path.split(sep).join("/");
}

function dirsUnder(dir: string): string[] {
  let out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out = [...out, full, ...dirsUnder(full)];
  }
  return out;
}

/** `QUERY_KEYS`, read from the tree's `src/config/url-keys.ts` without importing it. */
function readQueryKeys(root: string): string[] | undefined {
  const path = join(root, "src/config/url-keys.ts");
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  let keys: string[] | undefined;
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "QUERY_KEYS" &&
      node.initializer !== undefined
    ) {
      let init: ts.Expression = node.initializer;
      while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)) {
        init = init.expression;
      }
      if (ts.isArrayLiteralExpression(init)) {
        keys = init.elements.flatMap((element) =>
          ts.isStringLiteralLike(element) ? [element.text] : [],
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return keys;
}

/** Whether a class or interface is `URLSearchParams` or inherits from it. */
function isUrlSearchParamsType(
  checker: ts.TypeChecker,
  type: ts.Type,
  seen: Set<ts.Type> = new Set(),
): boolean {
  if (seen.has(type)) return false;
  seen.add(type);
  if (type.getSymbol()?.getName() === "URLSearchParams") return true;
  if (type.isClassOrInterface()) {
    return (checker.getBaseTypes(type) ?? []).some((base) =>
      isUrlSearchParamsType(checker, base, seen),
    );
  }
  return false;
}

function ownerIsUrlSearchParams(
  checker: ts.TypeChecker,
  declaration: ts.Declaration,
): boolean {
  const owner = declaration.parent;
  if (
    (ts.isInterfaceDeclaration(owner) || ts.isClassLike(owner)) &&
    owner.name !== undefined
  ) {
    if (owner.name.text === "URLSearchParams") return true;
    const symbol = checker.getSymbolAtLocation(owner.name);
    return (
      symbol !== undefined &&
      isUrlSearchParamsType(checker, checker.getDeclaredTypeOfSymbol(symbol))
    );
  }
  return false;
}

const namedCache = new Map<string, NamedKey[]>();

/** Every query key the code under `root/src/` names, by the three shapes of AC-55 (c). */
function namedQueryKeys(root: string, receiver: Receiver): NamedKey[] {
  const cacheKey = `${root}\0${receiver}`;
  const cached = namedCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const configPath = join(root, "tsconfig.json");
  const read = ts.readConfigFile(configPath, (path) => ts.sys.readFile(path));
  if (read.error !== undefined) throw new Error(`cannot read ${configPath}`);
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root);
  const srcDir = `${resolve(root, "src")}${sep}`;
  const rootNames = parsed.fileNames.filter((file) =>
    resolve(file).startsWith(srcDir),
  );
  const program = ts.createProgram({
    rootNames,
    options: {
      ...parsed.options,
      incremental: false,
      noEmit: true,
    },
  });
  const checker = program.getTypeChecker();
  /**
   * The keys an expression names: a string literal, or any expression whose type the checker
   * knows as a string literal or a union of them (`const K = "email"`, /break 117 hole 7).
   */
  const keysOf = (expression: ts.Expression): string[] => {
    if (ts.isStringLiteralLike(expression)) return [expression.text];
    const type = checker.getTypeAtLocation(expression);
    const members = type.isUnion() ? type.types : [type];
    return members.every((member) => member.isStringLiteral())
      ? members.map((member) => (member as ts.StringLiteralType).value)
      : [];
  };
  const roots = new Set(rootNames.map((file) => resolve(file)));
  const found: NamedKey[] = [];

  for (const source of program.getSourceFiles()) {
    if (!roots.has(resolve(source.fileName))) continue;
    const file = posix(relative(root, source.fileName));
    const push = (node: ts.Node, key: string, how: string): void => {
      const { line } = source.getLineAndCharacterOfPosition(
        node.getStart(source),
      );
      found.push({ file, line: line + 1, key, how });
    };
    const visit = (node: ts.Node): void => {
      if (
        ts.isCallExpression(node) &&
        ts.isPropertyAccessExpression(node.expression) &&
        METHODS.has(node.expression.name.text)
      ) {
        const [first] = node.arguments;
        const keys = first === undefined ? [] : keysOf(first);
        if (keys.length > 0) {
          const counts =
            receiver === "name" ||
            (
              checker.getSymbolAtLocation(node.expression.name)?.declarations ??
              []
            ).some((declaration) =>
              ownerIsUrlSearchParams(checker, declaration),
            );
          if (counts && first !== undefined) {
            for (const key of keys) {
              push(first, key, `URLSearchParams.${node.expression.name.text}`);
            }
          }
        }
      }
      if (ts.isNewExpression(node)) {
        const [first] = node.arguments ?? [];
        const isParams =
          receiver === "name"
            ? node.expression.getText(source) === "URLSearchParams"
            : isUrlSearchParamsType(checker, checker.getTypeAtLocation(node));
        if (isParams && first !== undefined) {
          if (ts.isObjectLiteralExpression(first)) {
            for (const property of first.properties) {
              const name = property.name;
              const keys =
                name === undefined
                  ? []
                  : ts.isIdentifier(name) || ts.isStringLiteralLike(name)
                    ? [name.text]
                    : ts.isComputedPropertyName(name)
                      ? keysOf(name.expression)
                      : [];
              for (const key of keys) {
                push(name ?? property, key, "new URLSearchParams({…})");
              }
            }
          }
          // `new URLSearchParams([["email", x]])` (/break 117 hole 7).
          if (ts.isArrayLiteralExpression(first)) {
            for (const pair of first.elements) {
              const [key] = ts.isArrayLiteralExpression(pair)
                ? pair.elements
                : [];
              for (const name of key === undefined ? [] : keysOf(key)) {
                push(key ?? pair, name, "new URLSearchParams([[…]])");
              }
            }
          }
        }
      }
      if (
        ts.isStringLiteralLike(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      ) {
        for (const match of node.text.matchAll(LITERAL_KEY)) {
          const key = match[1];
          if (key !== undefined) push(node, key, "literal");
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  namedCache.set(cacheKey, found);
  return found;
}

function urlPiiViolations(
  root: string,
  options: {
    readonly external?: readonly string[];
    readonly receiver?: Receiver;
  } = {},
): string[] {
  const external = options.external ?? EXTERNAL;
  const violations: string[] = [];

  // (a) dynamic segments under src/app/.
  for (const dir of dirsUnder(join(root, "src/app"))) {
    const name = SEGMENT.exec(dir.slice(dir.lastIndexOf(sep) + 1))?.[1];
    if (name !== undefined && isRedactedKey(name)) {
      violations.push(
        `${posix(relative(root, dir))}: dynamic segment "${name}" is a PII key name (AC-55 (a))`,
      );
    }
  }

  // (b) the two lists.
  const queryKeys = readQueryKeys(root);
  if (queryKeys === undefined || queryKeys.length === 0) {
    violations.push(
      "src/config/url-keys.ts: no QUERY_KEYS array literal found (AC-55 (b))",
    );
  }
  for (const key of queryKeys ?? []) {
    if (isRedactedKey(key)) {
      violations.push(
        `src/config/url-keys.ts: QUERY_KEYS entry "${key}" is a PII key name (AC-55 (b))`,
      );
    }
  }
  const entries = external.map((entry) => {
    const hash = entry.lastIndexOf("#");
    return { entry, file: entry.slice(0, hash), key: entry.slice(hash + 1) };
  });
  for (const { entry, key } of entries) {
    if (isRedactedKey(key)) {
      violations.push(
        `EXTERNAL_QUERY_KEYS: entry "${entry}" is a PII key name (AC-55 (b))`,
      );
    }
  }

  // (c) every key the code names is in one of the lists.
  const named = namedQueryKeys(root, options.receiver ?? "checker");
  for (const { file, line, key, how } of named) {
    const allowed =
      (queryKeys ?? []).includes(key) ||
      entries.some((entry) => entry.file === file && entry.key === key);
    if (!allowed) {
      violations.push(
        `${file}:${String(line)}: query key "${key}" (${how}) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))`,
      );
    }
  }

  // (e) no stale external entry.
  for (const { entry, file, key } of entries) {
    if (!named.some((n) => n.file === file && n.key === key)) {
      violations.push(
        `EXTERNAL_QUERY_KEYS: entry "${entry}": ${file} no longer names "${key}" (AC-55 (e))`,
      );
    }
  }
  return violations;
}

/** One query-string schema: what it returns names the keys it honoured. */
interface QuerySchema {
  readonly name: string;
  readonly schema: z.ZodType<{ readonly honoured: readonly string[] }>;
  /** A valid value for each key the schema is meant to honour. */
  readonly valid: Readonly<Record<string, string>>;
}

/** Every query-string schema of ours; each later one joins this list (AC-55 (d)). */
const QUERY_SCHEMAS: readonly QuerySchema[] = [
  {
    name: "ListingSearchParamsSchema",
    schema: ListingSearchParamsSchema,
    valid: { page: "2", sort: listingSorts[1] ?? "" },
  },
];

/** Every key on the logger's list, plus a key for each prefix and the `*name` suffix. */
const PII_KEYS = [
  ...REDACTED_KEYS,
  "phone_e164",
  "address_line1",
  "card_number",
  "recipient_name",
  "name",
];

/** (d): given the valid keys and every PII key, the schema honours only `QUERY_KEYS`. */
function schemaViolations(
  schemas: readonly QuerySchema[],
  queryKeys: readonly string[],
): string[] {
  const violations: string[] = [];
  for (const { name, schema, valid } of schemas) {
    const input: Record<string, string> = {};
    for (const key of PII_KEYS) input[key] = "jane@example.com";
    Object.assign(input, valid);
    for (const key of schema.parse(input).honoured) {
      if (!queryKeys.includes(key)) {
        violations.push(
          `${name}: honours "${key}", which is outside QUERY_KEYS (AC-55 (d))`,
        );
      }
    }
  }
  return violations;
}

// Scratch trees under `node_modules/.cache/`, as `lint-coverage.test.ts` does: the checker there
// resolves `typescript`'s libs, `@types/node` and `next` from the repository's own `node_modules`.
const SCRATCH_PARENT = resolve(repoRoot, "node_modules/.cache");
const scratchDirs: string[] = [];
afterAll(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true });
});

const SCRATCH_TSCONFIG = JSON.stringify({
  compilerOptions: {
    target: "ES2022",
    lib: ["dom", "dom.iterable", "esnext"],
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    module: "esnext",
    moduleResolution: "bundler",
    types: ["node"],
  },
  include: ["src/**/*.ts", "src/**/*.tsx"],
});

const URL_KEYS_TODAY = 'export const QUERY_KEYS = ["page", "sort"] as const;\n';

function scratchTree(files: Readonly<Record<string, string>>): string {
  mkdirSync(SCRATCH_PARENT, { recursive: true });
  const root = mkdtempSync(join(SCRATCH_PARENT, "fo-url-pii-"));
  scratchDirs.push(root);
  const all: Record<string, string> = {
    "tsconfig.json": SCRATCH_TSCONFIG,
    "src/config/url-keys.ts": URL_KEYS_TODAY,
    ...files,
  };
  for (const [path, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const GA4_LIKE = [
  "const ORIGIN = 'https://www.googletagmanager.com';",
  "export const tag = (id: string): string => `${ORIGIN}/gtag/js?id=${id}`;",
  "",
].join("\n");

/**
 * Each case below parses the whole of `src/` with the TypeScript compiler: about 7 s on a busy
 * machine and more on a shared CI runner, past Vitest's 5 s default (TASK-348 added files to it).
 * The two-core runner under coverage passed 60 s (TASK-434): 180 s, a timeout, never an assertion.
 */
const REAL_TREE_MS = 180_000;

describe("the real tree (T-59)", () => {
  it(
    "is green with EXTERNAL_QUERY_KEYS = [src/modules/analytics/ga4.ts#id]",
    () => {
      expect(EXTERNAL).toEqual([
        "src/modules/analytics/ga4.ts#id",
        "src/lib/auth/surface.ts#t",
        "src/lib/auth/surface.ts#state",
        "src/lib/auth/surface.ts#token",
        "src/lib/auth/surface.ts#callbackUrl",
        "src/modules/catalog/chooser-choice.ts#from",
        "src/modules/checkout/steps.ts#step",
        "src/modules/checkout/steps.ts#line",
        "src/app/[locale]/(checkout)/_views/CheckoutView.tsx#step",
        "src/app/[locale]/(checkout)/_views/CheckoutView.tsx#line",
        "src/app/[locale]/(checkout)/checkout/actions.ts#step",
        "src/app/[locale]/(checkout)/checkout/actions.ts#line",
        "src/app/admin/(signed-in)/orders/[id]/actions.ts#action",
        "src/app/admin/(signed-in)/orders/[id]/actions.ts#result",
        "src/app/admin/(signed-in)/users/actions.ts#result",
        "src/app/admin/(signed-in)/audit/page.tsx#entity",
        "src/app/admin/(signed-in)/audit/page.tsx#entityId",
        "src/app/admin/(signed-in)/audit/page.tsx#actor",
        "src/app/admin/(signed-in)/audit/page.tsx#action",
        "src/app/admin/(signed-in)/audit/page.tsx#from",
        "src/app/admin/(signed-in)/audit/page.tsx#to",
        "src/app/admin/(signed-in)/audit/page.tsx#open",
        "src/modules/payments/stripe/adapter.ts#expand[]",
        "src/modules/payments/stripe/adapter.ts#created[gte]",
        "src/modules/payments/stripe/adapter.ts#limit",
        "src/modules/payments/stripe/adapter.ts#starting_after",
        "src/modules/payments/stripe/adapter.ts#charge",
        "src/app/admin/(signed-in)/flags/actions.ts#result",
        "src/app/admin/(signed-in)/flags/actions.ts#key",
        "src/app/admin/(signed-in)/flags/actions.ts#ref",
        "src/modules/admin/orders.ts#status",
        "src/modules/admin/orders.ts#country",
        "src/modules/admin/orders.ts#deliveryFrom",
        "src/modules/admin/orders.ts#deliveryTo",
        "src/modules/admin/orders.ts#placedFrom",
        "src/modules/admin/orders.ts#placedTo",
        "src/modules/admin/orders.ts#since",
        "src/modules/admin/orders.ts#ref",
        "src/lib/auth/florist.ts#hl",
        "src/app/vendor/sign-in/page.tsx#state",
        "src/app/vendor/sign-in/page.tsx#hl",
        "src/app/vendor/sign-in/confirm/page.tsx#t",
        "src/app/vendor/sign-in/confirm/page.tsx#hl",
        "src/app/vendor/days/shop.ts#shop",
        "src/modules/catalog/chooser-choice.ts#q",
        "src/modules/ops/pushover.ts#token",
        "src/lib/auth/buyer.ts#return",
        "src/lib/auth/buyer.ts#state",
        "src/modules/payments/stripe/adapter.ts#source",
        "src/modules/invoices/nbp.ts#format",
        "src/lib/storage.ts#download",
        "src/modules/invoices/download.ts#t",
        "src/app/[locale]/(account)/account/invoices/[invoiceId]/route.ts#t",
        "src/app/[locale]/(account)/account/orders/[reference]/actions.ts#cancel",
        "src/modules/analytics/mp/client.ts#measurement_id",
        "src/modules/analytics/mp/client.ts#api_secret",
        "src/app/admin/(signed-in)/applications/actions.ts#result",
        "src/app/admin/(signed-in)/discounts/actions.ts#result",
        "src/modules/admin/finance/range.ts#from",
        "src/modules/admin/finance/range.ts#basis",
        "src/modules/admin/finance/range.ts#mode",
        "src/modules/admin/finance/range.ts#country",
        "src/modules/admin/finance/range.ts#partner",
        "src/app/admin/(signed-in)/finance/export/route.ts#kind",
        "src/app/admin/(signed-in)/orders/[id]/actions.ts#ref",
        "src/app/admin/(signed-in)/partners/actions.ts#form",
        "src/app/admin/(signed-in)/partners/actions.ts#result",
        "src/app/admin/(signed-in)/partners/actions.ts#err",
        "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#form",
        "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#result",
        "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#entry",
        "src/app/admin/(signed-in)/partners/[code]/contracts/actions.ts#err",
        "src/app/admin/(signed-in)/partners/[code]/contracts/upload/route.ts#form",
        "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#result",
        "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#form",
        "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#entry",
        "src/app/admin/(signed-in)/partners/[code]/relationship/actions.ts#err",
        "src/modules/partners/portal/view.ts#subject",
        "src/app/admin/(signed-in)/applications/page.tsx#status",
        "src/app/admin/(signed-in)/basket-reminders/page.tsx#range",
        "src/app/admin/(signed-in)/finance/page.tsx#kind",
        "src/app/admin/(signed-in)/supply/page.tsx#country",
        "src/app/admin/(signed-in)/supply/page.tsx#flag",
        "src/app/admin/(signed-in)/supply/page.tsx#tab",
        "src/app/admin/(signed-in)/supply/export/route.ts#country",
        "src/app/admin/(signed-in)/supply/export/route.ts#partner",
        "src/app/admin/(signed-in)/supply/export/route.ts#includeDemo",
        "src/app/admin/(signed-in)/partners/[code]/prices/page.tsx#tab",
        "src/app/admin/(signed-in)/partners/[code]/prices/page.tsx#country",
        "src/app/admin/(signed-in)/partners/[code]/prices/page.tsx#partner",
        "src/app/admin/(signed-in)/catalogue/products/made-by.tsx#country",
        "src/app/[locale]/(account)/account/details/actions.ts#state",
        "src/app/[locale]/(account)/account/details/email-actions.ts#t",
        "src/app/[locale]/(account)/account/emails/confirm/actions.ts#emails",
        "src/app/[locale]/(account)/account/emails/confirm/actions.ts#t",
        "src/app/[locale]/(account)/account/orders/[reference]/actions.ts#save",
        "src/app/[locale]/(account)/account/privacy-request/actions.ts#erase",
        "src/app/[locale]/(account)/account/privacy-request/actions.ts#state",
        "src/app/[locale]/(account)/account/privacy-request/actions.ts#t",
        "src/app/[locale]/(account)/account/privacy/actions.ts#erase",
        "src/app/[locale]/(account)/account/privacy/actions.ts#state",
        "src/app/[locale]/(account)/account/privacy/export/route.ts#t",
        "src/app/[locale]/(account)/account/privacy/page.tsx#t",
        "src/app/[locale]/(account)/account/recipients/actions.ts#remove",
        "src/app/[locale]/(account)/account/recipients/actions.ts#state",
        "src/app/[locale]/(account)/account/reminders/unsubscribe/actions.ts#state",
        "src/app/[locale]/(checkout)/_views/AccountTouchpoints.tsx#return",
        "src/app/[locale]/(review)/review/[token]/actions.ts#count",
        "src/app/[locale]/(review)/review/[token]/actions.ts#error",
        "src/app/[locale]/(review)/review/[token]/actions.ts#r",
        "src/app/[locale]/(track)/plan/[token]/actions.ts#cancel",
        "src/app/[locale]/(track)/plan/[token]/page.tsx#cancel",
        "src/app/admin/(signed-in)/alerts/actions.ts#result",
        "src/app/admin/(signed-in)/alerts/actions.ts#settings",
        "src/app/admin/(signed-in)/alerts/actions.ts#test",
        "src/app/admin/(signed-in)/alerts/page.tsx#alert",
        "src/app/admin/(signed-in)/alerts/page.tsx#severity",
        "src/app/admin/(signed-in)/alerts/page.tsx#status",
        "src/app/admin/(signed-in)/blog/actions.ts#refusal",
        "src/app/admin/(signed-in)/blog/actions.ts#result",
        "src/app/admin/(signed-in)/blog/cover-picker.tsx#upload",
        "src/app/admin/(signed-in)/blog/view.tsx#attach",
        "src/app/admin/(signed-in)/blog/view.tsx#cover",
        "src/app/admin/(signed-in)/business-enquiries/actions.ts#result",
        "src/app/admin/(signed-in)/business-enquiries/page.tsx#destination",
        "src/app/admin/(signed-in)/business-enquiries/page.tsx#status",
        "src/app/admin/(signed-in)/catalogue/import/[id]/applied.tsx#locale",
        "src/app/admin/(signed-in)/catalogue/import/[id]/applied.tsx#tab",
        "src/app/admin/(signed-in)/catalogue/import/[id]/page.tsx#outcome",
        "src/app/admin/(signed-in)/catalogue/import/actions.ts#apply",
        "src/app/admin/(signed-in)/catalogue/import/actions.ts#line",
        "src/app/admin/(signed-in)/catalogue/import/actions.ts#outcome",
        "src/app/admin/(signed-in)/catalogue/import/actions.ts#reasons",
        "src/app/admin/(signed-in)/catalogue/import/actions.ts#sku",
        "src/app/admin/(signed-in)/catalogue/import/actions.ts#why",
        "src/app/admin/(signed-in)/catalogue/import/page.tsx#format",
        "src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx#locale",
        "src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx#tab",
        "src/app/admin/(signed-in)/catalogue/products/[sku]/page.tsx#upload",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#amount",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#country",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#locale",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#result",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#rule",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#tab",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#tier",
        "src/app/admin/(signed-in)/catalogue/products/actions.ts#unmet",
        "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#code",
        "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#field",
        "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#fiscal",
        "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#fiscalStep",
        "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#publish",
        "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#reason",
        "src/app/admin/(signed-in)/countries/[iso2]/actions.ts#result",
        "src/app/admin/(signed-in)/countries/[iso2]/calendar/actions.ts#date",
        "src/app/admin/(signed-in)/countries/[iso2]/calendar/actions.ts#month",
        "src/app/admin/(signed-in)/countries/[iso2]/calendar/page.tsx#date",
        "src/app/admin/(signed-in)/countries/[iso2]/calendar/page.tsx#month",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#deliveryDays",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#field",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#fiscalStep",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#guide",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#ianaZone",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#refused",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#sameDayCutoffLocal",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#saved",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#step",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#sundayDelivery",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/form.ts#unchanged",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx#field",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx#ianaZone",
        "src/app/admin/(signed-in)/countries/[iso2]/edit/page.tsx#vatPercent",
        "src/app/admin/(signed-in)/countries/[iso2]/fiscal.ts#supplyModel",
        "src/app/admin/(signed-in)/countries/[iso2]/fiscal.ts#vatPercent",
        "src/app/admin/(signed-in)/coverage/actions.ts#core",
        "src/app/admin/(signed-in)/coverage/actions.ts#coreSize",
        "src/app/admin/(signed-in)/coverage/actions.ts#order",
        "src/app/admin/(signed-in)/coverage/actions.ts#tab",
        "src/app/admin/(signed-in)/coverage/page.tsx#show",
        "src/app/admin/(signed-in)/flags/actions.ts#missing",
        "src/app/admin/(signed-in)/media/[id]/page.tsx#tab",
        "src/app/admin/(signed-in)/media/page.tsx#reason",
        "src/app/admin/(signed-in)/media/page.tsx#result",
        "src/app/admin/(signed-in)/media/page.tsx#upload",
        "src/app/admin/(signed-in)/publish/actions.ts#code",
        "src/app/admin/(signed-in)/publish/actions.ts#result",
        "src/app/admin/(signed-in)/publish/actions.ts#url",
        "src/app/admin/(signed-in)/reviews/actions.ts#result",
        "src/app/admin/(signed-in)/reviews/page.tsx#status",
        "src/app/admin/(signed-in)/risk/outcome.ts#code",
        "src/app/admin/(signed-in)/risk/outcome.ts#result",
        "src/app/admin/(signed-in)/search/page.tsx#days",
        "src/app/admin/(signed-in)/search/page.tsx#locale",
        "src/app/admin/(signed-in)/subscriptions/[id]/page.tsx#confirm",
        "src/app/admin/(signed-in)/subscriptions/[id]/page.tsx#delivery",
        "src/app/admin/(signed-in)/subscriptions/actions.ts#result",
        "src/app/admin/(signed-in)/subscriptions/page.tsx#destination",
        "src/app/admin/(signed-in)/subscriptions/page.tsx#next",
        "src/app/admin/(signed-in)/subscriptions/page.tsx#status",
        "src/app/admin/(signed-in)/translations/page.tsx#locale",
        "src/app/admin/api/catalogue/import/route.ts#column",
        "src/app/admin/api/catalogue/import/route.ts#count",
        "src/app/admin/api/catalogue/import/route.ts#refused",
        "src/app/admin/api/catalogue/import/template/route.ts#florist",
        "src/app/admin/api/catalogue/import/template/route.ts#format",
        "src/app/admin/api/media/route.ts#upload",
        "src/app/api/waitlist/[locale]/[act]/route.ts#t",
        "src/app/api/waitlist/[locale]/join/[[...rest]]/route.ts#t",
        "src/jobs/occasion-reminders.ts#t",
        "src/jobs/privacy.ts#t",
        "src/lib/auth/oauth.ts#callbackUrl",
        "src/lib/auth/oauth.ts#error",
        "src/lib/auth/providers/sign-in.ts#return",
        "src/lib/auth/providers/sign-in.ts#state",
        "src/lib/checkout-csp.ts#pay",
        "src/modules/catalog/chooser-choice.ts#waitlist",
        "src/modules/customers/reminder-http.ts#t",
        "src/modules/notifications/emails/review-invite.ts#r",
        "src/modules/payments/airwallex/adapter.ts#page_num",
        "src/modules/payments/airwallex/adapter.ts#page_size",
        "src/modules/payments/stripe/adapter.ts#payment_intent",
        "src/modules/referrals/ui/ShareBlock.tsx#text",
        "src/modules/ui/admin/MediaUploadForm.tsx#reason",
        "src/modules/ui/admin/MediaUploadForm.tsx#result",
        "src/modules/ui/admin/MediaUploadForm.tsx#upload",
        "src/modules/ui/reviews/ReviewDisplay.tsx#stars",
        "src/modules/ui/reviews/ReviewDisplay.tsx#text",
        "src/modules/catalog/product-select.ts#tier",
        "src/modules/catalog/product-select.ts#date",
      ]);
      expect(urlPiiViolations(repoRoot)).toEqual([]);
    },
    REAL_TREE_MS,
  );

  it(
    "finds the listing's page and ga4's id, so the scan is not reading nothing",
    () => {
      const named = namedQueryKeys(repoRoot, "checker");
      expect(
        named.some(
          (n) => n.file === "src/modules/analytics/ga4.ts" && n.key === "id",
        ),
      ).toBe(true);
      expect(named.some((n) => n.key === "page")).toBe(true);
    },
    REAL_TREE_MS,
  );

  it(
    "keeps today's twenty-two dynamic segments, none a PII key",
    () => {
      const names = dirsUnder(join(repoRoot, "src/app")).flatMap((dir) => {
        const name = SEGMENT.exec(dir.slice(dir.lastIndexOf(sep) + 1))?.[1];
        return name === undefined ? [] : [name];
      });
      expect([...new Set(names)].sort()).toEqual([
        // `{FLORIST_BASE_PATH}/orders/[assignmentId]` (spec 011; TASK-214): an assignment's uuid,
        // never an order reference, a name or an address.
        // `/api/waitlist/[locale]/[act]` (TASK-395): the waitlist link's fixed verb.
        "act",
        "assignmentId",
        "child",
        // `/admin/partners/[code]` (TASK-442): a partner's admin-chosen business slug
        // (`PARTNER_CODE_PATTERN`), admin only and `noindex`; never a person's name field.
        "code",
        // `/admin/api/payouts/exports/[exportId]`: a payout export's uuid.
        "exportId",
        // `/feeds/google/[feedKey]` and `/admin/feeds/[feedKey]` (TASK-453): a feed's registry key.
        "feedKey",
        "grandchild",
        // `/admin/orders/[id]` (TASK-222): an order's uuid.
        "id",
        // `/{locale}/account/invoices/[invoiceId]`: an invoice's uuid (`z.uuid()`), signed-in
        // and with a signed `t` token.
        "invoiceId",
        // `/api/prices/[locale]/[iso2]`: an ISO 3166-1 country code.
        "iso2",
        "locale",
        "nextauth",
        // `/admin/risk/evidence/[orderId]` (spec 041): an order's uuid, admin only.
        "orderId",
        // `/admin/api/payouts/[payoutId]`: a payout's uuid.
        "payoutId",
        // `/admin/blog/[postId]` (TASK-322): a post's uuid, admin only.
        "postId",
        // `/{locale}/account/orders/[reference]` (spec 018): the random `FO-XXXX-XXXX` order
        // code, behind the buyer's sign-in and shown only to the order's owner.
        "reference",
        // `/api/choose/[locale]/[[...rest]]` and `/[locale]/-choose/-next/[[...rest]]` (TASK-385):
        // the chooser's country code and `next` path, slugs and fixed words only.
        "rest",
        // `/admin/risk/[reviewId]` (spec 041): a risk review's uuid, admin only.
        "reviewId",
        "segment",
        // `/admin/catalogue/products/[sku]` (spec 030): a catalogue SKU, admin only.
        "sku",
        // `/dev/components/spec-018/[locale]/[surface]` (TASK-343): a fixture name from
        // `SPEC_018_SURFACES`, anything else a 404; dev UI only (`ENABLE_DEV_UI`) and `noindex`.
        "surface",
        // `/{locale}/track/[token]` (spec 018 AC-2; TASK-338): a signed `{ publicToken, version }`,
        // no order id, reference, date or personal value. `/{locale}/basket/restore/[token]`,
        // `/{locale}/basket/unsubscribe/[token]` and `/api/basket-reminders/unsubscribe/[token]`
        // (spec 034; TASK-449): the basket reminder's random restore and unsubscribe tokens.
        "token",
      ]);
    },
    REAL_TREE_MS,
  );

  it(
    "reads QUERY_KEYS = page, sort, price, to from src/config/url-keys.ts",
    () => {
      // `price`: the chooser's 303 to a country page's band (spec 004 §14 A-founder-2026-10-24a
      // item 3; TASK-381), honoured by TASK-390's band facet.
      // `to`: the country chooser's form field (spec 004 §14 A-founder-2026-10-24a item 3;
      // TASK-385), a country's code or name, read only on a chooser address.
      expect(readQueryKeys(repoRoot)).toEqual(["page", "sort", "price", "to"]);
    },
    REAL_TREE_MS,
  );

  it(
    "goes red when the receiver is matched by method name instead of the checker",
    () => {
      const violations = urlPiiViolations(repoRoot, { receiver: "name" });
      expect(
        violations.some((v) =>
          v.startsWith(
            'src/lib/consent.ts:196: query key "content-type" (URLSearchParams.get)',
          ),
        ),
      ).toBe(true);
    },
    REAL_TREE_MS,
  );

  it(
    "names ga4.ts:13 when the ga4.ts#id entry is removed",
    () => {
      expect(
        urlPiiViolations(repoRoot, {
          external: EXTERNAL.filter(
            (entry) => !entry.startsWith("src/modules/analytics/ga4.ts#"),
          ),
        }),
      ).toEqual([
        'src/modules/analytics/ga4.ts:13: query key "id" (literal) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
      ]);
    },
    REAL_TREE_MS,
  );

  it(
    "goes red on an entry src/x.ts#email",
    () => {
      expect(
        urlPiiViolations(repoRoot, {
          external: [...EXTERNAL, "src/x.ts#email"],
        }),
      ).toEqual([
        'EXTERNAL_QUERY_KEYS: entry "src/x.ts#email" is a PII key name (AC-55 (b))',
        'EXTERNAL_QUERY_KEYS: entry "src/x.ts#email": src/x.ts no longer names "email" (AC-55 (e))',
      ]);
    },
    REAL_TREE_MS,
  );

  it(
    "goes red on an entry whose file no longer names its key",
    () => {
      expect(
        urlPiiViolations(repoRoot, {
          external: [...EXTERNAL, "src/modules/analytics/ga4.ts#tid"],
        }),
      ).toEqual([
        'EXTERNAL_QUERY_KEYS: entry "src/modules/analytics/ga4.ts#tid": src/modules/analytics/ga4.ts no longer names "tid" (AC-55 (e))',
      ]);
    },
    REAL_TREE_MS,
  );
});

describe("scratch trees (T-59)", () => {
  it("goes red on src/app/[email]/page.tsx", () => {
    const root = scratchTree({
      "src/app/[email]/page.tsx":
        "export default function P() { return null; }\n",
    });
    expect(urlPiiViolations(root, { external: [] })).toEqual([
      'src/app/[email]: dynamic segment "email" is a PII key name (AC-55 (a))',
    ]);
  });

  it("goes red on a catch-all segment [...recipient_name]", () => {
    const root = scratchTree({
      "src/app/[[...recipient_name]]/page.tsx":
        "export default function P() { return null; }\n",
    });
    expect(urlPiiViolations(root, { external: [] })).toEqual([
      'src/app/[[...recipient_name]]: dynamic segment "recipient_name" is a PII key name (AC-55 (a))',
    ]);
  });

  it("goes red when phone is added to QUERY_KEYS", () => {
    const root = scratchTree({
      "src/config/url-keys.ts":
        'export const QUERY_KEYS = ["page", "sort", "phone"] as const;\n',
    });
    expect(urlPiiViolations(root, { external: [] })).toEqual([
      'src/config/url-keys.ts: QUERY_KEYS entry "phone" is a PII key name (AC-55 (b))',
    ]);
  });

  describe("receivers and literals under src/", () => {
    const files: Record<string, string> = {
      "src/a-url.ts":
        'export const e = (x: string) => new URL(x).searchParams.get("email");\n',
      "src/b-union.ts": [
        "export function f(p: URLSearchParams | Map<string, string>): boolean {",
        '  if (p instanceof URLSearchParams) return p.has("email");',
        "  return false;",
        "}",
        "",
      ].join("\n"),
      "src/c-new-set.ts":
        'export const g = (s: string, v: string) => new URLSearchParams(s).set("email", v);\n',
      "src/d-template.ts":
        "export const t = (x: string) => `/track?recipient_name=${x}`;\n",
      "src/e-maps.ts":
        "export const m = (x: string) => `https://maps.example/?id=${x}`;\n",
      "src/f-object.ts":
        'export const o = () => new URLSearchParams({ page: "1", phone: "x" });\n',
      "src/g-next.ts": [
        'import { useSearchParams } from "next/navigation";',
        'export const n = () => useSearchParams().get("email");',
        "",
      ].join("\n"),
      "src/h-node.ts": [
        'import { URLSearchParams as NodeParams } from "node:url";',
        'export const q = (s: string) => new NodeParams(s).append("phone", "1");',
        "",
      ].join("\n"),
      "src/i-headers-map-set.ts": [
        'export const h = (r: Request) => r.headers.get("email");',
        'export const mp = () => new Map<string, string>().get("email");',
        'export const st = () => new Set<string>().has("email");',
        "",
      ].join("\n"),
      "src/j-ours.ts":
        "export const ours = (base: string, n: number) => `${base}?page=${String(n)}&sort=price`;\n",
      // /break 117 hole 7: pairs, a const key, a computed key.
      "src/k-pairs.ts":
        'export const k = (x: string) => new URLSearchParams([["email", x]]);\n',
      "src/l-const.ts": [
        'const K = "email";',
        "export const l = (u: URL, x: string) => u.searchParams.set(K, x);",
        "",
      ].join("\n"),
      "src/m-computed.ts":
        'export const n = (x: string) => new URLSearchParams({ ["phone"]: x });\n',
      "src/n-string.ts":
        "export const w = (sp: URLSearchParams, key: string) => sp.getAll(key);\n",
      "src/modules/analytics/ga4.ts": GA4_LIKE,
    };
    const violations = (): string[] =>
      urlPiiViolations(scratchTree(files), {
        external: EXTERNAL.filter((entry) =>
          entry.startsWith("src/modules/analytics/ga4.ts#"),
        ),
      });

    it("reports each red case, naming its path, and nothing else", () => {
      expect(violations()).toEqual([
        'src/a-url.ts:1: query key "email" (URLSearchParams.get) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/b-union.ts:2: query key "email" (URLSearchParams.has) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/c-new-set.ts:1: query key "email" (URLSearchParams.set) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/d-template.ts:1: query key "recipient_name" (literal) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/e-maps.ts:1: query key "id" (literal) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/f-object.ts:1: query key "phone" (new URLSearchParams({…})) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/g-next.ts:2: query key "email" (URLSearchParams.get) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/h-node.ts:2: query key "phone" (URLSearchParams.append) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/k-pairs.ts:1: query key "email" (new URLSearchParams([[…]])) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/l-const.ts:2: query key "email" (URLSearchParams.set) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
        'src/m-computed.ts:1: query key "phone" (new URLSearchParams({…})) is in neither QUERY_KEYS nor EXTERNAL_QUERY_KEYS (AC-55 (c))',
      ]);
    });

    it("counts a Headers, a Map and a Set by their type, not their method name", () => {
      expect(
        violations().filter((v) => v.startsWith("src/i-headers-map-set.ts")),
      ).toEqual([]);
      expect(
        urlPiiViolations(scratchTree(files), { receiver: "name" }).filter((v) =>
          v.startsWith("src/i-headers-map-set.ts"),
        ),
      ).toHaveLength(3);
    });
  });
});

describe("query-string schemas honour only QUERY_KEYS (AC-55 (d))", () => {
  const queryKeys = readQueryKeys(repoRoot) ?? [];

  it("ListingSearchParamsSchema honours page and sort and no PII key", () => {
    expect(
      ListingSearchParamsSchema.parse({
        ...Object.fromEntries(PII_KEYS.map((key) => [key, "x"])),
        page: "2",
        sort: listingSorts[1],
      }).honoured,
    ).toEqual(["page", "sort"]);
    expect(schemaViolations(QUERY_SCHEMAS, queryKeys)).toEqual([]);
  });

  it("goes red on a listing schema that honours email", () => {
    const honoursEmail = ListingSearchParamsSchema.transform((parsed) => ({
      ...parsed,
      honoured: [...parsed.honoured, "email"],
    }));
    expect(
      schemaViolations(
        [
          {
            name: "ListingSearchParamsSchema",
            schema: honoursEmail,
            valid: { page: "2" },
          },
        ],
        queryKeys,
      ),
    ).toEqual([
      'ListingSearchParamsSchema: honours "email", which is outside QUERY_KEYS (AC-55 (d))',
    ]);
  });
});
