/**
 * The scope registry of the unreviewed share (spec 003 §14 A17, AC-40 to AC-44; TASK-224).
 *
 * `unreviewedShare()` (`review.ts`) measures what a crawler can read. A key that renders only on
 * a page that is never indexed (checkout, order confirmation, the florist portal, admin, the
 * demo and development pages) or on no page at all (an email body) is **not counted**: it is in
 * neither the numerator nor the denominator. This file is the one list of those keys.
 *
 * ## Counted by default
 *
 * A key that no entry matches **counts**. A new namespace, a typo in `match` or a forgotten entry
 * therefore pushes the share up, toward `noindex`; no mistake in this list can push unreviewed
 * copy toward the index. There is no list of indexable namespaces to keep in step.
 *
 * ## An entry
 *
 *  - `match`: a top-level namespace (`checkout`) or a dot prefix ending in `.*`
 *    (`meta.checkout.*`), the shape `content/i18n/draft-policy.json` uses;
 *  - `surface`: one of `SCOPE_SURFACES`;
 *  - `paths`: the source globs (relative to the repo root, `**` and `*` only) that alone may
 *    reach the matched keys. `pnpm i18n:check` check 11 refuses a matched key read from a file
 *    outside them, a glob that matches a shared file, and a file under them that an indexable
 *    page imports, directly or through other files.
 *
 * The registry is parsed by zod at module load: a malformed entry stops the process, it is never
 * silently skipped. Entries are added by the task that adds the keys, in the same PR (A17 clause
 * 7); an entry whose `match` reaches no `en` key is a check 11 error, so it cannot be declared
 * ahead of its keys.
 *
 * Not counted is **not exempt**: price-display, legal and every buyer-facing string still needs
 * the founder's approval before it ships (A17 clause 5); `pnpm i18n:check --summary` lists the
 * unapproved ones. Module-internal: the barrel exports nothing from here (AC-3).
 */
import { z } from "zod";

/** The closed set of surfaces whose own keys are not counted (A17 clause 1). */
export const SCOPE_SURFACES = [
  "checkout",
  "orderConfirmation",
  "orderTracking",
  "florist",
  "admin",
  "demo",
  "dev",
  "email",
] as const;

export type ScopeSurface = (typeof SCOPE_SURFACES)[number];

/**
 * The surfaces a buyer reads. Their keys are not counted, and still need the founder's exact-text
 * approval (A17 clause 5); the summary lists the ones still `reviewed: false` (AC-43).
 */
export const BUYER_FACING_SURFACES: readonly ScopeSurface[] = [
  "checkout",
  "orderConfirmation",
  "orderTracking",
  "email",
];

const SEGMENT = "[A-Za-z][A-Za-z0-9]*";
const NAMESPACE = ["^", SEGMENT, "$"].join("");
const DOT_PREFIX = ["^", SEGMENT, "(?:\\.", SEGMENT, ")*\\.\\*", "$"].join("");
/** `checkout`, or `meta.checkout.*` (one or more segments then `.*`). */
export const SCOPE_MATCH_PATTERN = new RegExp(`${NAMESPACE}|${DOT_PREFIX}`);

export const ScopeEntrySchema = z
  .object({
    match: z.string().regex(SCOPE_MATCH_PATTERN),
    surface: z.enum(SCOPE_SURFACES),
    paths: z.array(z.string().min(1)).min(1),
  })
  .strict();

export type ScopeEntry = z.infer<typeof ScopeEntrySchema>;

const ScopeSchema = z.array(ScopeEntrySchema);

/**
 * Spec 010 checkout copy (TASK-201). The components take it as props; only the checkout route,
 * the checkout module and the gallery resolve it. `checkout.address.*` is left out on purpose:
 * `src/modules/i18n/address.ts` reads the address-format labels, and every page type renders
 * that module, so those keys count.
 */
const CHECKOUT_PATHS = [
  "src/app/[locale]/(checkout)/**",
  // The checkout's own header slot (TASK-204): it renders on the checkout and done pages only.
  "src/app/[locale]/@header/(checkout)/**",
  // The start route (TASK-203): a POST handler that answers 303 or an error status and renders
  // nothing, so no checkout key can reach an indexable page through it.
  "src/app/api/checkout/**",
  "src/app/(dev)/dev/components/**",
  "src/modules/checkout/**",
  "src/config/checkout.ts",
];
/**
 * Spec 013 payment copy (TASK-255): the checkout's own paths plus the payments module, which maps
 * a decline code to its key. No indexable page imports `src/modules/payments/`.
 */
const PAYMENTS_PATHS = [
  ...CHECKOUT_PATHS,
  "src/modules/payments/**",
  // Spec 021's pre-pay risk checks (TASK-493): they pick which payment error the pay step shows
  // and render nothing; no indexable page imports `src/modules/risk/` (TASK-521).
  "src/modules/risk/**",
  // The webhook endpoint and the replay route (TASK-260): POST handlers that answer a status and
  // counts and render nothing, so no payment key can reach an indexable page through them.
  "src/app/api/webhooks/**",
  "src/app/api/internal/payments/**",
  // The minute tick (TASK-258): its job handlers run the production start; it answers counts.
  "src/app/api/internal/jobs/**",
];
/**"];
/**
 * Spec 018 tracking copy (TASK-338): only the `(track)` routes read it. Every one of them is
 * `noindex, nofollow` and `no-store` (the tracking page, its not-working page, its photo and its
 * calendar file; TASK-339 adds the lookup page, its form and its server action there).
 */
const TRACK_PATHS = ["src/app/[locale]/(track)/**"];

/**
 * Spec 018 §14 A-founder-2026-10-22 C.13 (TASK-344): the buyer account, every page `no-store` and
 * `noindex` under `(account)` with its header slot, and the buyer surface that renders T14.
 */
/** Spec 010 (TASK-419, TASK-420): checkout's account elements, on no-store, noindex steps only. */
const CHECKOUT_ACCOUNT_VIEW =
  "src/app/[locale]/(checkout)/_views/AccountTouchpoints.tsx";

const ACCOUNT_PATHS = [
  "src/app/[locale]/(account)/**",
  "src/app/[locale]/@header/(account)/**",
  // The buyer surface's route handlers answer 303s and 404s and render nothing.
  "src/app/api/auth/buyer/**",
  "src/lib/auth/buyer.ts",
];
/** The checkout subtrees the account's details form reads too (spec 018 §14 C.7.2; TASK-352). */
const ACCOUNT_SHARED_CHECKOUT_SUBTREES: readonly string[] = [
  "buyer",
  "error",
  "field",
];
/**
 * The invoice PDF names a referral reduction with the basket's own label (spec 050 §5.2 item 5;
 * TASK-580). The PDF is a document, never a page (see the `invoice` entry below).
 */
const INVOICE_PDF_PATHS = ["src/modules/invoices/pdf/**"];
const INVOICE_SHARED_CHECKOUT_SUBTREES: readonly string[] = ["reduction"];
const CHECKOUT_SUBTREES = [
  // Spec 010 (TASK-419): the sign-in line and "not you?" of the checkout's account touchpoints.
  "account",
  "action",
  // The basket page and its date-gone notice (spec 010 §14 A-founder-2026-10-22; TASK-349): only
  // `/{locale}/basket`, a `no-store` `noindex` page under `(checkout)`, renders them. TASK-204:
  // the checkout page's add-ons, basket notice, closed and expired states, date notice, review
  // list and step titles render on `/{locale}/checkout` only.
  "addons",
  "basket",
  "buyer",
  "card",
  "closed",
  // TASK-497: the date step's fully booked line and next free date, on `/{locale}/checkout` only.
  "coverage",
  // Spec 050 §5.3 (TASK-486): the reduction lines, the offer's notes and the credit controls on
  // the basket and step 4 only.
  "credit",
  "reduction",
  "referral",
  "date",
  "demo",
  "error",
  "expired",
  // TASK-422: the express checkout panel's heading, line label and wallet note, on the pay step.
  "express",
  "field",
  "placeKind",
  // Spec 049 (TASK-482): the monthly plan's rows on the checkout's review and pay steps.
  "plan",
  "price",
  "privacy",
  "progress",
  "recipient",
  "review",
  "step",
  "summary",
];

/**
 * Spec 011's application and sent pages (TASK-210): their own route files, one folder per spelling
 * of the `forFlorists` segment, and the components only those files import.
 */
const FLORIST_FORM_PATHS = [
  "src/app/[locale]/for-florists/apply/**",
  "src/app/[locale]/fuer-floristen/bewerben/**",
  "src/app/[locale]/dla-kwiaciarni/zglos-sie/**",
  "src/modules/partners/ui/apply/**",
  // TASK-213: the form's schema (its error keys) and the founder alert (the option labels). Named
  // file by file: the module's admin queries are exported to spec 012 through the barrel.
  "src/modules/partners/application/schema.ts",
  "src/modules/partners/application/alert.ts",
];

/**
 * Keys that no page an indexer reads can show. Add the entry in the PR that adds the keys.
 */
/**
 * Spec 011 (TASK-212): the florist surface under `FLORIST_BASE_PATH` (`/vendor` since spec 026a;
 * `noindex`, `no-store`) and the florist sign-in email, which renders on no page at all. `floristAuth` holds
 * the sign-in pages and the surface's own chrome (menu, language, sign-out, demo notice).
 * `floristInbox` is not here (TASK-210): the for-florists walkthrough, an indexable page, prints
 * its labels through the real inbox components in `src/modules/partners/ui/inbox`, so those keys
 * count toward the share like any other.
 */
const FLORIST_PATHS = [
  "src/app/vendor/**",
  "src/modules/partners/auth/**",
  "src/lib/auth/florist.ts",
];

/**
 * Spec 016 §5.3 (TASK-332): the email layout's frames and the florist emails V1 to V5, with the
 * florist's WhatsApp message, render in email only, never on a page.
 */
const EMAIL_PATHS = ["src/modules/notifications/emails/**"];

/** Spec 011's inbox lines that the florist emails reuse verbatim (spec 016 §7; TASK-332). */
const FLORIST_INBOX_PAGE_PATHS = [...FLORIST_PATHS, ...EMAIL_PATHS];

/**
 * Spec 022a's review form and its opt-out page (TASK-371): `noindex, nofollow`, `no-store`, a
 * bearer link like the tracking page, under `(review)` with its header slot. The public reviews
 * page (`/{locale}/reviews`, TASK-373) is indexable by rule and is not here: its keys count.
 */
const REVIEW_FORM_PATHS = [
  "src/app/[locale]/(review)/**",
  "src/app/[locale]/@header/(review)/**",
];

const RAW_NON_INDEXABLE_SCOPE: readonly unknown[] = [
  // Spec 018 §14 C.7.2 (TASK-352): the account's details form prints step 3's labels, the
  // "optional" mark and the field errors verbatim (`account-details-*`, "Copy: verbatim").
  ...CHECKOUT_SUBTREES.map((subtree) => ({
    match: `checkout.${subtree}.*`,
    surface: "checkout",
    paths: [
      ...CHECKOUT_PATHS,
      ...(ACCOUNT_SHARED_CHECKOUT_SUBTREES.includes(subtree)
        ? ACCOUNT_PATHS
        : []),
      ...(INVOICE_SHARED_CHECKOUT_SUBTREES.includes(subtree)
        ? INVOICE_PDF_PATHS
        : []),
    ],
  })),
  // The account's order detail (TASK-344) prints the confirmation's cancel line and dialog verbatim.
  {
    match: "confirmation",
    surface: "orderConfirmation",
    paths: [...CHECKOUT_PATHS, ...ACCOUNT_PATHS],
  },
  // Spec 016 §5.2 (TASK-333): the buyer emails print the page's status labels, refund line, photo
  // alt text and eyebrow verbatim ("the same map as spec 018's tracking page"). Spec 018's
  // post-purchase block (TASK-340) prints the tracking page's contact line, calendar tile and
  // share tile verbatim on the `no-store`, `noindex` confirmation page under `(checkout)`.
  {
    match: "tracking",
    surface: "orderTracking",
    paths: [
      ...TRACK_PATHS,
      ...EMAIL_PATHS,
      ...CHECKOUT_PATHS,
      ...ACCOUNT_PATHS,
    ],
  },
  // Spec 018 §14 C.13, C.15 (TASK-344): the account's sign-in page, order list and order detail.
  // The account is the buyer's view of their orders: the tracking surface's other face.
  // Spec 010 §14 A-founder-2026-10-22b, A-founder-2026-10-25a item 3 (TASK-419, TASK-420): the
  // provider buttons' labels and the save box's hint, reused on checkout steps 1 and 3.
  {
    match: "auth",
    surface: "orderTracking",
    paths: [...ACCOUNT_PATHS, CHECKOUT_ACCOUNT_VIEW],
  },
  // Spec 018 §14 C.7.4 (TASK-353): the one-click stop answers the done sentence as plain text.
  {
    match: "account",
    surface: "orderTracking",
    paths: [
      ...ACCOUNT_PATHS,
      "src/modules/customers/reminder-http.ts",
      // Spec 050 §5.3 (TASK-486): the store credit card and table, on account pages only.
      "src/modules/referrals/ui/CreditViews.tsx",
      CHECKOUT_ACCOUNT_VIEW,
    ],
  },
  // Spec 050 §5.3 (TASK-486): the share block on the paid confirmation, the account home and B1.
  {
    match: "orderConfirmation",
    surface: "orderConfirmation",
    paths: [
      ...CHECKOUT_PATHS,
      ...ACCOUNT_PATHS,
      ...EMAIL_PATHS,
      "src/modules/referrals/ui/ShareBlock.tsx",
    ],
  },
  { match: "trackLookup", surface: "orderTracking", paths: TRACK_PATHS },
  // Spec 049 §5.3 (TASK-483): the plan status page, `noindex`, `no-store`, under `(track)`.
  { match: "planStatus", surface: "orderTracking", paths: TRACK_PATHS },
  // Spec 049 §5.3 (TASK-483): the public cancel page and its receipt, `noindex`, under `(track)`.
  { match: "planCancel", surface: "orderTracking", paths: TRACK_PATHS },
  // Spec 013 §7 (TASK-255): the pay step's errors and labels render on step 3 only, and the
  // payment lines of the confirmation states on the confirmation page only; both are `no-store`,
  // `noindex` checkout routes. `src/modules/payments/**` names the keys (`declineMessageKey`).
  {
    match: "payments.error.*",
    surface: "checkout",
    paths: PAYMENTS_PATHS,
  },
  {
    match: "payments.step.*",
    surface: "checkout",
    paths: PAYMENTS_PATHS,
  },
  // B1's preheader is the confirmation's "Thank you. We have your order." (TASK-333).
  {
    match: "payments.confirmation.*",
    surface: "orderConfirmation",
    paths: [...PAYMENTS_PATHS, ...EMAIL_PATHS],
  },
  // Spec 010's lawyer-gated cancellation sentence (spec 016 §5.2 B1, TASK-333): the pay step's
  // pre-contract block (spec 013) and B1's "Your order terms" print it.
  {
    match: "checkout.legal.*",
    surface: "checkout",
    paths: [...PAYMENTS_PATHS, ...EMAIL_PATHS],
  },
  { match: "floristAuth", surface: "florist", paths: FLORIST_PATHS },
  { match: "emails.floristSignIn.*", surface: "email", paths: FLORIST_PATHS },
  { match: "emails.layout.*", surface: "email", paths: EMAIL_PATHS },
  { match: "emails.florist.*", surface: "email", paths: EMAIL_PATHS },
  // Spec 016 §5.2 (TASK-333): the buyer emails B1 to B6 and B8.
  { match: "emails.buyer.*", surface: "email", paths: EMAIL_PATHS },
  // Spec 004 §14 A-founder-2026-10-24a item 3 (TASK-395): the waitlist's confirmation email.
  { match: "emails.waitlist.*", surface: "email", paths: EMAIL_PATHS },
  // Spec 018 §7 (TASK-339): T16, the tracking lookup's answer, renders in email only; the lookup's
  // seams under `(track)` hand it to the mailer.
  {
    match: "emails.account.*",
    surface: "email",
    paths: [...EMAIL_PATHS, ...TRACK_PATHS, ...ACCOUNT_PATHS],
  },
  { match: "whatsapp.florist.*", surface: "email", paths: EMAIL_PATHS },
  // Spec 022a §5.2 (TASK-370): B9, the review invitation.
  { match: "emails.reviewInvite.*", surface: "email", paths: EMAIL_PATHS },
  // Spec 022a §5.3 (TASK-371): the review form, its states and the opt-out page.
  {
    match: "reviews.form.*",
    surface: "orderTracking",
    paths: REVIEW_FORM_PATHS,
  },
  {
    match: "reviews.stop.*",
    surface: "orderTracking",
    paths: REVIEW_FORM_PATHS,
  },
  // Spec 011 §5.3 (TASK-214): the inbox pages' own lines (groups, empty state, stage leads, the
  // test-order control, the refresh line, not found) render only under `FLORIST_BASE_PATH`; the
  // walkthrough prints none of them, so they reach no indexable page.
  {
    match: "floristInbox.page.*",
    surface: "florist",
    paths: FLORIST_INBOX_PAGE_PATHS,
  },
  // Spec 026a §7 (TASK-354): the paused notice renders on the inbox list and a paused shop's open
  // offer only, under `FLORIST_BASE_PATH`; the walkthrough prints no paused state.
  {
    match: "floristInbox.paused.*",
    surface: "florist",
    paths: FLORIST_PATHS,
  },
  // Spec 030b §14.6 (TASK-444): "My bouquets" and the florist sections' navigation, under
  // `FLORIST_BASE_PATH` only; the cards are printed by the portal's view model.
  {
    match: "floristInbox.bouquets.*",
    surface: "florist",
    paths: [...FLORIST_PATHS, "src/modules/partners/portal/**"],
  },
  // Spec 024 (TASK-498): the florist's "Your days" page, under `FLORIST_BASE_PATH` only.
  {
    match: "florist.days.*",
    surface: "florist",
    paths: [...FLORIST_PATHS, "src/modules/partners/ui/portal/**"],
  },
  // Spec 049 (TASK-483): the plan emails, which render in email only.
  { match: "emails.plan.*", surface: "email", paths: EMAIL_PATHS },
  // TASK-365: the florist's payout statement email and its PDF, in email only.
  {
    match: "emails.floristPayoutStatement.*",
    surface: "email",
    paths: EMAIL_PATHS,
  },
  // Spec 011 §5.2 (TASK-213): the founder's alert for each florist application, an email that
  // renders on no page at all.
  {
    match: "emails.floristApplicationAlert.*",
    surface: "email",
    paths: ["src/modules/partners/application/alert.ts"],
  },
  // Spec 018 §7 (TASK-342): the invoice and credit-note PDF's labels. A document, not a page: it
  // is rendered by the `invoice.render` job (the minute tick, already under `PAYMENTS_PATHS`) and
  // reaches the buyer as an email attachment or through the signed download, a `noindex`,
  // `no-store` route handler that serves the stored bytes and renders nothing.
  {
    match: "invoice",
    surface: "email",
    paths: [
      ...INVOICE_PDF_PATHS,
      "src/app/[locale]/(account)/account/invoices/**",
    ],
  },
  // Spec 011 §14 pointer to A17 (TASK-210): the application and its sent page are `noindex,follow`
  // in every combination and have route files of their own, so their keys reach no indexable page.
  // The landing's `forFlorists.status.*` and the walkthrough's `floristInbox.*` labels stay
  // counted: those pages are indexable by rule (AC-5).
  ...["forFlorists.apply.*", "forFlorists.sent.*"].map((match) => ({
    match,
    surface: "florist",
    paths: FLORIST_FORM_PATHS,
  })),
];

export const NON_INDEXABLE_SCOPE: readonly ScopeEntry[] = Object.freeze(
  ScopeSchema.parse(RAW_NON_INDEXABLE_SCOPE),
);

let scope: readonly ScopeEntry[] = NON_INDEXABLE_SCOPE;

/** The registry in force: the committed list, or the one `withReviewScope` injected. */
export function getReviewScope(): readonly ScopeEntry[] {
  return scope;
}

/**
 * Run `body` with `entries` as the registry (zod-parsed, so a fixture cannot be malformed). The
 * share cache in `review.ts` is keyed by the registry in force, so it never answers across a
 * swap. Module-internal test hook, like `withMessageSource`.
 */
export async function withReviewScope<T>(
  entries: readonly unknown[],
  body: () => T | Promise<T>,
): Promise<T> {
  const previous = scope;
  scope = Object.freeze(ScopeSchema.parse(entries));
  try {
    return await body();
  } finally {
    scope = previous;
  }
}

/** Does `match` reach the dot-path `key`? A namespace matches itself and its subtree. */
export function matchReaches(match: string, key: string): boolean {
  if (match.endsWith(".*")) return key.startsWith(match.slice(0, -1));
  return key === match || key.startsWith(`${match}.`);
}

/**
 * The first entry that matches `key`, or `undefined` when the key counts. Registry order does
 * not matter for counting, only for which entry a check names.
 */
export function scopeEntryFor(
  key: string,
  entries: readonly ScopeEntry[] = scope,
): ScopeEntry | undefined {
  return entries.find((entry) => matchReaches(entry.match, key));
}

/** A key is counted unless an entry classifies it as non-indexable (A17 clause 1). */
export function isCounted(key: string): boolean {
  return scopeEntryFor(key) === undefined;
}
