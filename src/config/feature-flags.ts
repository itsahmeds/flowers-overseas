/**
 * @purpose The feature-flag registry (AC-14)
 * @spec 012
 *
 * The feature-flag registry (spec 012 §2.4, §5.2, AC-14 registry half; decisions log 2026-10-05
 * ruling R5; TASK-219).
 *
 * Flags live in the database (`feature_flag`, `feature_flag_scope`; spec 002 §12), never in env.
 * This file is the list of keys the application **reads and admin may toggle**: each key, the
 * scope kinds it takes, what it does, its risk level, and the cache tags a change dirties. A key
 * the database holds and this file does not name is an orphan: `src/lib/flags.ts` refuses to read
 * it and spec 012's flags page (TASK-220) shows it without a toggle.
 *
 * In v0 it registered exactly the two flags spec 010's checkout reads:
 *
 *  - `checkout.open`, country scope: the demo checkout is open for a destination. A toggle dirties
 *    the destination's `catalog` cache entity (the tag `catalog:{iso2}`, built only by spec 005's
 *    `cacheTagsFor`), so the product pages' demo button follows within 60 s (spec 010 §5.4).
 *  - `checkout.demo_guard`, global and high-risk: every checkout is a demo while it is on. It
 *    dirties no public page (spec 012 §5.4). High-risk means admin-only, with the key typed to
 *    confirm (TASK-220).
 *
 * Spec 013 adds `payments.stripe` (TASK-257), high-risk and global: migration `0009` already
 * seeds its row. A toggle dirties the `trust` entity (spec 004's trust points, TASK-394). The per-method `payments.method.{id}` keys wait for their seed rows (a reader
 * refuses a registered key with no row), so until then no method is on and `startPayment` answers
 * `payments_unavailable` (fail closed; carry-forward in `docs/tasks/TASK-257.md`).
 *
 * Spec 018 (TASK-337, migration `0021_post_purchase`) adds two, neither dirtying a public page
 * (every route they gate is `noindex`, `no-store`):
 *
 *  - `account.open`, global or per locale: the account and privacy surfaces (tasks 4 and 5). Spec
 *    018 §12 calls it `account`; `0009`'s key check needs a dotted key, so it is `account.open`.
 *  - `invoice.issue`, country scope: invoices for live orders to that destination.
 *
 * Spec 022a (TASK-368, migration `0029_reviews_close`) adds `reviews.invite` and
 * `reviews.trustpilot`, global and high-risk.
 *
 * Spec 016 (TASK-327, migration `0030_routing_notifications`) adds its two rollback switches, both
 * on by default and high-risk: `routing.auto` (country scope: off sends a destination's paid
 * orders to the founder instead of to florists) and `notifications.email` (global: off holds every
 * email, never drops one).
 *
 * Spec 030a (TASK-363, migration `0035_payouts_030a`) adds `payouts.accrue`, global and high-risk,
 * on by default: off holds the `payouts` outbox rows (nothing is lost) and dirties no page.
 *
 * Spec 047 (TASK-445, migration `0037_discount_codes`) adds `checkout.discount_codes`, country
 * scope, off by default: the discount code control at checkout. It dirties no page.
 *
 * Spec 030b (TASK-439, migration `0039_finance_crm_030b`) adds `payments.balance_fetch`, global,
 * standard risk, on by default: off holds the balance-fact fetch jobs (finance shows fees
 * pending; nothing is lost). It dirties no page.
 *
 * Spec 023 (TASK-491, migration `0042_analytics_ga4`) adds `analytics.mp_send`, global, standard
 * risk, off by default: the GA4 Measurement Protocol kill switch. It dirties no page.
 *
 * Spec 034 (TASK-449, migration `0040_basket_reminder`) adds `marketing.basket_reminder`, global,
 * standard risk, off by default: the consented basket reminder. It dirties no page.
 *
 * Spec 014 (TASK-501, migration `0065_payments_fallback`) adds `payments.airwallex` (global) and
 * `payments.fallback` (country scope, by destination), both high-risk and off: the fallback
 * processor's kill switch and its per-destination switch. Neither dirties a page.
 *
 * Spec 021 (TASK-493, migration `0043_risk_021`) adds `risk.gate` (global, high risk, on),
 * `risk.strict` (global, standard, off) and `risk.pay_pause` (global, high risk, off). None dirties
 * a page.
 *
 * Spec 046 (TASK-453) adds `merchant.google_feed`, country scope, standard risk, off by default
 * (row seeded by migration `0055_merchant_feed_check`, TASK-454): the Google Merchant feed of a
 * destination. It dirties `catalog`, whose documents carry the feed.
 *
 * Spec 048 (TASK-479, migration `0054_business_enquiry`) adds `business.enquiry_form`, global,
 * standard risk, off by default: the business page's form. It dirties the business page.
 *
 * Spec 013 §14 A-founder-2026-10-25a (TASK-421, migration `0062_checkout_express_channel`) adds
 * `checkout.express_checkout`, locale and country scopes, off by default: the express panel on
 * step 3 shows only with the page's locale and every line's destination on. A live locale stays
 * off until the lawyer confirms the buttons (X.7). It also registers the four method flags,
 * global, off: `payments.method.card`, `.apple_pay`, `.google_pay` and `.link`. None dirties a page
 * (checkout is `no-store`).
 *
 * Spec 045 (TASK-405, TASK-406, migration `0066_product_rank_signal`) adds `ranking.margin_preference`,
 * global, standard risk, on by default: the margin band in search and listing order and the
 * disclosure that names it. A toggle dirties every destination's `catalog` entity (`catalog_all`).
 *
 * No database here (`pnpm check:no-db` scans `src/config`): the reader is `src/lib/flags.ts`.
 */
import { z } from "zod";

import { LAUNCH_LOCALE_DATA, X_DEFAULT_LOCALE } from "./locales.data.ts";
import { SITE_LINKS, type SiteLinkId } from "./site-links.ts";
import { LINK_FLAG_PREFIX, LOCALE_FLAG_PREFIX } from "./site-overlays.ts";

/** `feature_flag_scope.scope` (migration `0009`). */
export const flagScopeKinds = [
  "global",
  "country",
  "locale",
  "payment_method",
  "partner",
] as const;
export type FlagScopeKind = (typeof flagScopeKinds)[number];

/** How careful a toggle must be. `high`: admin only, the key typed to confirm (spec 012 §2.4). */
export const flagRiskLevels = ["standard", "high"] as const;
export type FlagRiskLevel = (typeof flagRiskLevels)[number];

/** `feature_flag_key_check` of migration `0009`, so the registry cannot name a key the table refuses. */
const FLAG_KEY_PATTERN = /^[a-z][a-z_]*(?:[.][a-z0-9_-]+)+$/u;

/**
 * `feature_flag_scope_scope_ref_check` of migration `0009`, one rule per kind: `*` for global,
 * ISO 3166-1 alpha-2 upper case for a country, a lower-case locale code, a slug otherwise.
 */
const SCOPE_REF_PATTERNS: Readonly<Record<FlagScopeKind, RegExp>> = {
  global: /^\*$/u,
  country: /^[A-Z]{2}$/u,
  locale: /^[a-z]{2}(?:-[a-z]{2})?$/u,
  payment_method: /^[a-z0-9][a-z0-9_-]*$/u,
  partner: /^[a-z0-9][a-z0-9_-]*$/u,
};

/**
 * The cache entities a toggle may dirty, each named by its `CacheEntity` kind (spec 005
 * `src/modules/catalog/cache.ts`, the only builder of tags) and keyed by the scope kind that
 * fills it: `catalog` takes the toggled country; `trust` is global, every page carrying the trust
 * points (spec 004 §14 A-founder-2026-10-24a item 11; TASK-394); `catalog_all` is global, the
 * `catalog` entity of every destination (spec 045 §5.2; TASK-406); `business` is global, the
 * business page in every locale (spec 048 §2; TASK-479). The tags themselves are built by
 * `dirtiedTags()` in `src/lib/flags.ts`, never spelled here.
 */
export const flagDirtyKinds = [
  "catalog",
  "catalog_all",
  "trust",
  "business",
] as const;
export type FlagDirtyKind = (typeof flagDirtyKinds)[number];
const DIRTY_SCOPE: Readonly<Record<FlagDirtyKind, FlagScopeKind>> = {
  catalog: "country",
  // Spec 045 §5.2 (TASK-406): a global toggle that dirties every destination's `catalog` entity.
  catalog_all: "global",
  trust: "global",
  business: "global",
};

/** A scope as a reader names it: `{ kind: "country", ref: "PL" }`. */
export const FlagScopeSchema = z
  .object({ kind: z.enum(flagScopeKinds), ref: z.string() })
  .strict()
  .refine((scope) => SCOPE_REF_PATTERNS[scope.kind].test(scope.ref), {
    message: "the scope reference does not match its kind",
    path: ["ref"],
  });
export type FlagScope = z.infer<typeof FlagScopeSchema>;

const FeatureFlagDefinitionSchema = z
  .object({
    key: z.string().regex(FLAG_KEY_PATTERN),
    scopeKinds: z.array(z.enum(flagScopeKinds)).min(1),
    description: z.string().trim().min(1),
    risk: z.enum(flagRiskLevels),
    dirties: z.array(z.enum(flagDirtyKinds)),
    /**
     * `"off"`: the flag may only be turned off, never on again (spec 012b §2.5,
     * `catalogue.placeholder_window`, §13 Q6).
     */
    oneWay: z.literal("off").optional(),
  })
  .strict()
  .superRefine((flag, context) => {
    for (const kind of flag.dirties) {
      if (!flag.scopeKinds.includes(DIRTY_SCOPE[kind])) {
        context.addIssue({
          code: "custom",
          message: `${flag.key}: dirtying ${kind} needs the ${DIRTY_SCOPE[kind]} scope kind`,
          path: ["dirties"],
        });
      }
    }
  });
export type FeatureFlagDefinition = z.infer<typeof FeatureFlagDefinitionSchema>;

/** The registry: one definition per key, no key twice. */
export const FeatureFlagRegistrySchema = z
  .array(FeatureFlagDefinitionSchema)
  .superRefine((flags, context) => {
    const seen = new Set<string>();
    for (const flag of flags) {
      if (seen.has(flag.key)) {
        context.addIssue({
          code: "custom",
          message: `duplicate flag key ${flag.key}`,
        });
      }
      seen.add(flag.key);
    }
  });

const REGISTRY = [
  {
    key: "checkout.open",
    scopeKinds: ["country"],
    description:
      "The demo checkout is open for a destination country (spec 010 checkoutMode()). A toggle refreshes that country's product pages within 60 s.",
    risk: "standard",
    dirties: ["catalog"],
  },
  {
    key: "checkout.demo_guard",
    scopeKinds: ["global"],
    description:
      "Every checkout is a demo while this is on: no card is charged and no florist is paid (spec 010). Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  {
    key: "account.open",
    scopeKinds: ["global", "locale"],
    description:
      "The customer account and self-service privacy (spec 018 tasks 4 and 5): on in preview, then per locale once its strings are reviewed. Off at launch.",
    risk: "standard",
    dirties: [],
  },
  // Spec 018 §14 A-founder-2026-10-22 C.7.3, C.7.4, C.11 (migration `0045_buyer_account`,
  // TASK-352): saved recipients and occasion reminders, each global and off. Every route they
  // gate is `noindex`, `no-store`, so neither dirties a page.
  {
    key: "account.recipients",
    scopeKinds: ["global"],
    description:
      "Saved recipients in the account (spec 018 C.7.3): the save box on an order and the recipients page. Off in production until the founder signs docs/compliance/lia-saved-recipients.md.",
    risk: "standard",
    dirties: [],
  },
  {
    key: "account.reminders",
    scopeKinds: ["global"],
    description:
      "Occasion reminders in the account (spec 018 C.7.4): the reminders page and the daily email. Off until the founder approves the email and the consent line.",
    risk: "standard",
    dirties: [],
  },
  // Spec 018 §14 A-founder-2026-10-25a S.6 (migration `0059_buyer_providers`, TASK-413): the
  // "Continue with Google" and "Continue with Apple" buttons, each global and off. A button renders
  // only while its flag is on and its configuration is present; off keeps every linked account.
  // The routes they touch are `noindex`, `no-store`, so neither dirties a page.
  {
    key: "auth.provider.google",
    scopeKinds: ["global"],
    description:
      "Continue with Google on the account page and checkout (spec 018 S.6). Needs the AUTH_GOOGLE_* configuration; off keeps every linked account.",
    risk: "standard",
    dirties: [],
  },
  {
    key: "auth.provider.apple",
    scopeKinds: ["global"],
    description:
      "Continue with Apple on the account page and checkout (spec 018 S.6). Needs the AUTH_APPLE_* configuration; off keeps every linked account.",
    risk: "standard",
    dirties: [],
  },
  {
    key: "invoice.issue",
    scopeKinds: ["country"],
    description:
      "Issue invoices and credit notes for live orders to a destination (spec 018). On for a country only after docs/compliance/vat-signoff.md records the accountant's answers.",
    risk: "standard",
    dirties: [],
  },
  {
    key: "payments.stripe",
    scopeKinds: ["global"],
    description:
      'Stripe takes payments (spec 013; ADR-0005). Off returns new checkouts to demo while orders already paid keep moving, and removes "Secure payment" from every home and product page. Admin only; type the key to confirm.',
    risk: "high",
    // Spec 004 §14 A-founder-2026-10-24a item 11 (AC-116 (c); TASK-394): the trust points show
    // "Secure payment" only while this is on in live mode, so a toggle purges every page with them.
    dirties: ["trust"],
  },
  // Spec 014 §5.1 item 4, §12 (migration `0065`, TASK-501): the fallback processor, both off and
  // high-risk. Neither is ever flipped by code; `src/modules/payments/processor.ts` is their only
  // reader. Checkout is `no-store`, so neither dirties a page.
  {
    key: "payments.airwallex",
    scopeKinds: ["global"],
    description:
      "Airwallex may take new payments (spec 014). Off stops new Airwallex payments only: payments Airwallex already took keep reconciling and refunding. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  {
    key: "payments.fallback",
    scopeKinds: ["country"],
    description:
      "New checkouts to this destination pay through Airwallex instead of Stripe (spec 014), only while payments.airwallex is on. Orders already paid stay with the processor that took them. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  // Spec 013 §14 A-founder-2026-10-25a X.2, X.6 (migration `0062`, TASK-421): express checkout
  // and the method flags, all off. Checkout is `no-store`, so none dirties a page.
  {
    key: "checkout.express_checkout",
    scopeKinds: ["locale", "country"],
    description:
      'Apple Pay, Google Pay and Link at the top of step 3 "Your details" (spec 013). Shown only when the page\'s locale and every destination in the basket are on. Keep a locale off in live until the lawyer confirms the buttons for it.',
    risk: "standard",
    dirties: [],
  },
  {
    key: "payments.method.card",
    scopeKinds: ["global"],
    description: "Card payments at checkout (spec 013).",
    risk: "standard",
    dirties: [],
  },
  {
    key: "payments.method.apple_pay",
    scopeKinds: ["global"],
    description:
      "Apple Pay at checkout, on step 4 and in express checkout (spec 013).",
    risk: "standard",
    dirties: [],
  },
  {
    key: "payments.method.google_pay",
    scopeKinds: ["global"],
    description:
      "Google Pay at checkout, on step 4 and in express checkout (spec 013).",
    risk: "standard",
    dirties: [],
  },
  {
    key: "payments.method.link",
    scopeKinds: ["global"],
    description:
      "Link at checkout: it fills a saved card on step 4 and pays in express checkout (spec 013).",
    risk: "standard",
    dirties: [],
  },
  // Spec 022a §5.1, §12 (migration `0029_reviews_close`, TASK-368): the two review switches,
  // global, off, high-risk. Display follows data, so neither dirties a page.
  {
    key: "reviews.invite",
    scopeKinds: ["global"],
    description:
      "One review email to every delivered live order, 24 hours after the photo (spec 022a). Turn on only after the founder approves the email copy and the review policy. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  {
    key: "reviews.trustpilot",
    scopeKinds: ["global"],
    description:
      "The review email carries Trustpilot's automatic feedback BCC (spec 022a §13 Q2). Turn on only after the Trustpilot DPA is filed and TRUSTPILOT_AFS_ADDRESS is set. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  // Spec 016 §5.1, §12 (migration `0030_routing_notifications`, TASK-327): the two rollback
  // switches, both on by default and high-risk. Neither dirties a page: routing and email run on
  // the worker and no cached page shows either.
  {
    key: "routing.auto",
    scopeKinds: ["country"],
    description:
      "Paid orders to a destination are offered to florists automatically (spec 016). Off: each paid order there goes to the founder at once and is cancelled and refunded at its grace end if nobody acts. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  {
    key: "notifications.email",
    scopeKinds: ["global"],
    description:
      "Order emails are sent (spec 016). Off: every email waits, held and never dropped, until it is on again. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  {
    key: "payouts.accrue",
    scopeKinds: ["global"],
    description:
      "Florist payouts are written (spec 030a): the amount fixed at acceptance, prepaid payouts and payout lines. Off: the payouts outbox rows wait, held and never dropped, until it is on again. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  // Spec 047 §12 (migration `0037_discount_codes`, TASK-445): the discount code control at
  // checkout, per destination, off by default. Checkout is `no-store`, so it dirties no page.
  {
    key: "checkout.discount_codes",
    scopeKinds: ["country"],
    description:
      'The "Add a discount code" control at checkout for a destination (spec 047). Off until the founder turns it on per destination; codes themselves are made and disabled in Discounts.',
    risk: "standard",
    dirties: [],
  },
  // Spec 025 §5.5, §12 (migration `0038_ops_alerts`, TASK-488): founder alert push, global. Push
  // is sent in production unless a global row turns it off, elsewhere only while one turns it on;
  // email is always sent. Alerts run on the worker, so it dirties no page.
  {
    key: "alerts.push",
    scopeKinds: ["global"],
    description:
      "Founder alerts are pushed to the phone (spec 025). Production pushes unless this is turned off; staging and preview push only while it is on. Email is always sent.",
    risk: "standard",
    dirties: [],
  },
  // Spec 030b §5.1, §12 (migration `0039_finance_crm_030b`, TASK-439): the provider's balance
  // facts (fee, settled amount, FX). Off holds the fetch jobs; admin pages only, no page dirtied.
  {
    key: "payments.balance_fetch",
    scopeKinds: ["global"],
    description:
      "Fetches each payment's fee, settled amount and FX from the provider's balance transactions (spec 030b). Off: the fetch jobs wait and finance shows fees pending; nothing is lost.",
    risk: "standard",
    dirties: [],
  },
  // Spec 023 §5.2, §12 (migration `0042_analytics_ga4`, TASK-491): the GA4 Measurement Protocol
  // kill switch, global, off by default. Off: each `analytics.ga4` delivery is recorded as skipped
  // `disabled`, never held and never silent. Server side only, so no page is dirtied.
  {
    key: "analytics.mp_send",
    scopeKinds: ["global"],
    description:
      "Sends purchase and refund to GA4 by Measurement Protocol for buyers who accepted analytics (spec 023). Off: each delivery is recorded as skipped (disabled); nothing is sent.",
    risk: "standard",
    dirties: [],
  },
  // Spec 034 §5.1 E, §12 (migration `0040_basket_reminder`, TASK-449): the one consented basket
  // reminder email. Off hides the step 3 box and stops scheduling and sending; restore and
  // unsubscribe always work. The auto-pause turns it off; only a person turns it on. The box sits
  // on a `no-store` checkout step, so no page is dirtied.
  {
    key: "marketing.basket_reminder",
    scopeKinds: ["global"],
    description:
      "One basket reminder email, only to buyers who ticked the box on checkout step 3 (spec 034). Off: the box is hidden and nothing is scheduled or sent; restore and unsubscribe links keep working.",
    risk: "standard",
    dirties: [],
  },
  // Spec 021 §5.2 "Flags", §12 (migration `0043_risk_021`, TASK-493): the fraud gate (on; off is
  // shadow mode), the stricter thresholds (off) and the payment pause (off). All three act on the
  // worker and the pay step, so none dirties a page.
  {
    key: "risk.gate",
    scopeKinds: ["global"],
    description:
      "The fraud gate before routing acts on its decision (spec 021). Off is shadow mode: every order is assessed and recorded, never held or cancelled.",
    risk: "high",
    dirties: [],
  },
  {
    key: "risk.strict",
    scopeKinds: ["global"],
    description:
      "Stricter fraud thresholds (spec 021): hold at a score of 20 and every first order at or above the strict band.",
    risk: "standard",
    dirties: [],
  },
  {
    key: "risk.pay_pause",
    scopeKinds: ["global"],
    description:
      'Refuse every new payment while on (spec 021). Nothing is charged; buyers read "Payments are not available right now".',
    risk: "high",
    dirties: [],
  },
  // Spec 012b §12 "Feature flags" (migration `0046_placeholder_window`, TASK-295): one way.
  {
    key: "catalogue.placeholder_window",
    scopeKinds: ["global"],
    description:
      "Placeholder products may be retired, removed from a country and renamed freely while on, and a publish may remove their URLs (spec 012b). Admin only, one way: turned off when the site opens to search engines, never on again.",
    risk: "high",
    dirties: [],
    oneWay: "off",
  },
  // Spec 046 §5.1 "Registry and seed" (TASK-453): the Google Merchant feed per destination, off by
  // default. Its seed row (off) travels with TASK-454's migration; until then the reader in
  // `src/lib/merchant-feed.ts` answers an unseeded flag as off. A toggle purges the country's
  // catalogue documents, the feed among them.
  {
    key: "merchant.google_feed",
    scopeKinds: ["country"],
    description:
      "Google Merchant Center feed for this destination: on serves items, off serves an empty feed so Google removes the listings at its next fetch",
    risk: "standard",
    dirties: ["catalog"],
  },
  // Spec 049 §5.1, §12 (migration `0052_subscriptions`, TASK-481): monthly flowers. `open` per
  // destination, off, high-risk (the accountant's and lawyer's sign-off come first); `materialise`
  // global, on: off delays paid deliveries, so only with the founder's say.
  {
    key: "subscriptions.open",
    scopeKinds: ["country"],
    description:
      "Monthly flowers are sold for this destination (spec 049): the plan page and the plan checkout. Off: the page answers 404; paid plans keep delivering.",
    risk: "high",
    dirties: ["catalog"],
  },
  {
    key: "subscriptions.materialise",
    scopeKinds: ["global"],
    description:
      "Monthly-flowers deliveries become orders 7 days ahead (spec 049). Off delays deliveries already paid for: only with the founder's say.",
    risk: "high",
    dirties: [],
  },
  // Spec 024 §12 (migration `0053_calendar_capacity`, TASK-496): florist capacity decides which
  // dates can be ordered, per destination, off by default and high-risk. Nothing cached reads it
  // until spec 024's date picker (TASK-497) does, so it dirties no page yet.
  {
    key: "delivery.capacity",
    scopeKinds: ["country"],
    description:
      "Florist capacity decides which dates can be ordered for a destination (spec 024). Off: no date is ever fully booked there and placement does not check capacity; routing still uses each florist's capacity on the date. Admin only; type the key to confirm.",
    risk: "high",
    dirties: [],
  },
  // Spec 048 §2 "The form switch", §5.1 (TASK-479, migration `0054_business_enquiry`): the business
  // page's enquiry form, off by default. A toggle dirties the business page (`business`), which
  // draws the form or the direct-contact block.
  {
    key: "business.enquiry_form",
    scopeKinds: ["global"],
    description:
      "The business page's enquiry form (spec 048). Off: the page shows the phone and WhatsApp block in its place and the form action writes nothing. Turn on once migration 0055 is applied.",
    risk: "standard",
    dirties: ["business"],
  },
  // Spec 050 §2.1, §5.1 (TASK-484): the referral programme, global, off, high-risk. Turning it on
  // is refused until `referralSwitchReadiness()` finds nothing missing (`REFERRALS_NOT_READY`).
  {
    key: "referrals.enabled",
    scopeKinds: ["global"],
    description:
      "The referral programme (spec 050): new codes, invite cookies and friend offers. Off: referrals already placed are still rewarded and granted credit stays usable. Turning it on needs the amounts, the programme terms and the VAT answer.",
    risk: "high",
    dirties: [],
  },
  // Spec 045 §2.5, §5.2, §12 (TASK-405, TASK-406; row seeded by `0066_product_rank_signal`): the
  // margin preference, global, on by default. Off reads every band as 0 and selects the ranking
  // disclosure without the margin sentence; a toggle purges every destination's catalogue pages.
  {
    key: "ranking.margin_preference",
    scopeKinds: ["global"],
    description:
      'Bouquets that earn us more come first among equally relevant ones, in search and in every shop listing (spec 045). Off: every margin band reads 0 and the "How we sort" text drops its margin sentence. A toggle refreshes every country\'s shop pages.',
    risk: "standard",
    dirties: ["catalog_all"],
  },
] as const satisfies readonly FeatureFlagDefinition[];

/**
 * Spec 012b §2.9 (AC-34; TASK-304; rows seeded by `0068_cms_overlays_editors`): one switch per
 * launch locale but the `x-default` one, over its `shown` (`site-overlays.ts`). High risk: off
 * takes the locale out of the index. Its purge is the overlay's own (`src/modules/admin/overlays.ts`).
 */
export const LOCALE_OVERLAY_FLAGS: readonly FeatureFlagDefinition[] =
  LAUNCH_LOCALE_DATA.filter(
    (locale) => locale.isLaunch && locale.code !== X_DEFAULT_LOCALE.code,
  ).map((locale) => ({
    key: `${LOCALE_FLAG_PREFIX}${locale.code}`,
    scopeKinds: ["global"],
    description: `${locale.name} is offered to visitors, indexable, in every hreflang cluster and in the sitemaps (spec 012b). Off: its pages still answer, with noindex. Admin only.`,
    risk: "high",
    dirties: [],
  }));

/**
 * Spec 012b §2.9 (AC-35; TASK-304): one switch per site link, over its `published`. Turning one
 * on is refused while the link's target page does not exist (`linkTargetPaths()`).
 */
export const LINK_OVERLAY_FLAGS: readonly FeatureFlagDefinition[] =
  SITE_LINKS.map((link) => ({
    key: `${LINK_FLAG_PREFIX}${link.id}`,
    scopeKinds: ["global"],
    description: `The site may link to "${link.id}" (spec ${link.owningSpec}): off, no page draws the link (spec 012b). On only while its page exists.`,
    risk: "standard",
    dirties: [],
  }));

/** The file value a switch overlays: a locale's `shown`, a link's `published`. */
export function overlayFileValue(key: string): boolean | undefined {
  if (key.startsWith(LOCALE_FLAG_PREFIX)) {
    const code = key.slice(LOCALE_FLAG_PREFIX.length);
    return LAUNCH_LOCALE_DATA.find((locale) => locale.code === code)?.shown;
  }
  if (key.startsWith(LINK_FLAG_PREFIX)) {
    const id = key.slice(LINK_FLAG_PREFIX.length);
    return SITE_LINKS.find((link) => link.id === id)?.published;
  }
  return undefined;
}

/** The keys written out in the registry above (not generated from another registry). */
export type AuthoredFlagKey = (typeof REGISTRY)[number]["key"];

/** Every registered key. */
export type FlagKey =
  | AuthoredFlagKey
  | `${typeof LOCALE_FLAG_PREFIX}${string}`
  | `${typeof LINK_FLAG_PREFIX}${SiteLinkId}`;

/** The registry, parsed once at module load: a malformed entry fails the first import. */
export const FEATURE_FLAGS: readonly FeatureFlagDefinition[] = Object.freeze(
  FeatureFlagRegistrySchema.parse([
    ...REGISTRY,
    ...LOCALE_OVERLAY_FLAGS,
    ...LINK_OVERLAY_FLAGS,
  ]),
);

const BY_KEY: ReadonlyMap<string, FeatureFlagDefinition> = new Map(
  FEATURE_FLAGS.map((flag) => [flag.key, flag]),
);

/** Thrown for a key the registry does not name: it cannot be read or toggled. */
export class UnregisteredFlagError extends Error {
  constructor(key: string) {
    // The key is a code identifier, never personal data; bounded so a hostile string stays short.
    super(`feature flag "${key.slice(0, 80)}" is not registered`);
    this.name = "UnregisteredFlagError";
  }
}

/** Whether `key` is a registered flag key. */
export function isRegisteredFlagKey(key: string): key is FlagKey {
  return BY_KEY.has(key);
}

/** The definition of a registered key; throws `UnregisteredFlagError` for any other string. */
export function flagDefinition(key: FlagKey): FeatureFlagDefinition {
  const flag = BY_KEY.get(key);
  if (flag === undefined) throw new UnregisteredFlagError(String(key));
  return flag;
}

/**
 * A toggle as the flags page submits it (spec 012 §5.2; TASK-220 writes it): a registered key, a
 * scope of a kind that key takes, and the new value. The typed confirmation of a high-risk key is
 * the page's concern and is checked there.
 */
export const FlagToggleSchema = z
  .object({
    key: z.string().refine(isRegisteredFlagKey, "unregistered flag key"),
    scope: FlagScopeSchema,
    enabled: z.boolean(),
  })
  .strict()
  .refine(
    (toggle) =>
      !isRegisteredFlagKey(toggle.key) ||
      flagDefinition(toggle.key).scopeKinds.includes(toggle.scope.kind),
    { message: "this flag does not take that scope kind", path: ["scope"] },
  );
export type FlagToggle = z.infer<typeof FlagToggleSchema>;
