/**
 * Who may read what: the row-level-security map of migration `0011_rls_policies.sql` (spec 002
 * §2 "RLS and roles", §8, §13 Q4, AC-16, AC-17, AC-18; `plan/07` §1.1; `plan/12` §4; TASK-023).
 *
 * Every application table has RLS enabled and a `<table>_staff` policy (`app.role` `admin` or
 * `system`: everything). Beyond that, a table is in exactly one of the sets below, and the
 * migration grants exactly what its set says. Nothing else is readable: deny by default.
 *
 * `tests/unit/rls-policies.test.ts` holds this file, the migration and the Drizzle mirror equal;
 * `tests/integration/rls-policies.test.ts` proves each set against a migrated database as
 * `app_web`. TASK-027's `db:check` RLS-coverage rule reads `RLS_EXEMPT_TABLES`.
 */

/** Read by anyone, `app.role = 'public'` included: the catalogue and geo reference data. */
export const PUBLIC_REFERENCE_TABLES = [
  "addon",
  "addon_country_price",
  "addon_translation",
  "category",
  "category_translation",
  "city",
  "city_translation",
  "country",
  // spec 024 §5.1 (migration `0053_calendar_capacity`, TASK-496): peak and closed days are public
  // facts a page renders; staff write them.
  "country_calendar_day",
  "country_holiday",
  "country_locale_content",
  "country_price",
  "country_translation",
  "currency",
  "fx_rate",
  "locale",
  "occasion",
  "occasion_country",
  "occasion_translation",
  "order_status",
  "order_transition",
  "postcode_zone",
  "product",
  "product_category",
  "product_media",
  "product_media_alt",
  "product_occasion",
  "product_tier",
  "product_translation",
  "region",
] as const;

/**
 * Read by anyone, but only some rows: the condition is the migration's. `review` left this set in
 * spec 022a §5.1 (migration `0029_reviews_close`, TASK-368): the public reads published reviews
 * through the `public_review` view (`PUBLIC_VIEWS`), and the table itself is staff only.
 */
export const PUBLIC_FILTERED_TABLES = {
  // spec 044 §5.1 item 7 (migration `0024_blog`, TASK-321): a post only once published; a
  // revision only as the published revision of a published post; a tag only of such a post.
  blog_post: "status = 'published'",
  blog_post_country: "its post is published",
  blog_post_occasion: "its post is published",
  blog_post_revision: "the published revision of a published post",
  media_asset: "visibility = 'public'",
  media_variant: "its media_asset is readable (public)",
} as const;

/**
 * Partner-filtered (`app.role = 'partner'`): a table whose rows are otherwise hidden or public by
 * condition, of which a partner also sees the rows tied to an order it holds an open or accepted
 * offer for. Spec 011 §5.1 (migration `0022_florists_v0`, TASK-211): the delivery photo of such an
 * order, so a florist can see their own photo and nothing else widens. The policy is
 * `<table>_partner`, its correlation a `SECURITY DEFINER` lookup.
 */
export const PARTNER_FILTERED_TABLES = {
  media_asset:
    "kind = 'delivery_proof' and the photo of an order the partner sees (app_partner_sees_media)",
} as const;

/**
 * Insert-only for the public (`app.role` unset or `public`): a visitor adds a row and reads,
 * changes and deletes nothing, not even their own (spec 011 §5.1, AC-14; migration
 * `0022_florists_v0`, TASK-211). One `<table>_public_insert` policy `FOR INSERT … WITH CHECK`
 * beside the staff policy; no partner or customer policy.
 */
export const PUBLIC_INSERT_ONLY_TABLES = {
  partner_application:
    "status = 'new', no converted partner, no decision time (the WITH CHECK)",
  // spec 048 §5.1 (migration `0054_business_enquiry`, TASK-479): the business page's enquiry, as
  // `new` or as link-rule `spam` (reason `links`); the founder reads it in admin.
  business_enquiry:
    "status = 'new', or status = 'spam' with reason 'links' (the WITH CHECK)",
} as const;

/**
 * The build role (spec 012b §5.1 item 1, AC-4; migration `0018_catalogue_build_role`, TASK-292).
 * `next build` connects as `app_build`, which may `SELECT` exactly these tables and write nothing:
 * the public reference set above without the order machine's two reference tables (no order
 * table of any kind, §5.1), plus the two flag tables the build reads to decide which flagged
 * routes exist. Each has a `<table>_build_read` policy `TO app_build`.
 */
export const BUILD_ROLE = "app_build";

export const BUILD_ROLE_READ_TABLES = [
  ...PUBLIC_REFERENCE_TABLES.filter(
    (table) => table !== "order_status" && table !== "order_transition",
  ),
  "feature_flag",
  "feature_flag_scope",
].sort();

/**
 * The build role's filtered reads granted by `0018`: the same rows a public render sees
 * (`PUBLIC_FILTERED_TABLES`, without the blog's, which `0024` grants). `0018`'s
 * `review_build_read` is gone since `0047` (spec 022a's display task, TASK-373): the build reads
 * published reviews through `public_review` (`PUBLIC_VIEWS`), as every public render does.
 */
export const BUILD_ROLE_FILTERED_TABLES = {
  media_asset: PUBLIC_FILTERED_TABLES.media_asset,
  media_variant: PUBLIC_FILTERED_TABLES.media_variant,
} as const;

/**
 * The blog tables the build reads (spec 044 §5.1 item 7; migration `0024_blog`, TASK-321): the
 * rows a public render sees, each with a `<table>_build_read` policy equal to its public read.
 * Authors are read through `PUBLIC_VIEWS` only.
 */
export const BUILD_ROLE_BLOG_TABLES = [
  "blog_post",
  "blog_post_country",
  "blog_post_occasion",
  "blog_post_revision",
] as const;

/**
 * Partner-scoped (`app.role = 'partner'`, the row's partner in `app.partner_ids`). `write` tables
 * are the partner's own availability (`FOR ALL`): coverage and blackouts, nothing with money in
 * it. Everything else is read-only, because order, assignment and money records change only
 * through spec 010's engine and the payments module, in a system transaction (spec 011 §2: "the
 * partner role is read-only on every order table"; review round 1, item 2: the catalogue mapping
 * holds `partner_payout_minor`, so it is read-only too). `delivery_proof` and `substitution_note`
 * are visible only while the partner's offer is open or accepted. `"order"` and `order_line` are
 * not here: partners read them through `PARTNER_VIEWS`.
 */
export const PARTNER_SCOPED_TABLES = {
  fulfillment_partner: "read",
  partner_translation: "read",
  partner_member: "read",
  partner_coverage: "write",
  partner_blackout: "write",
  // spec 024 §5.1 (migration `0053_calendar_capacity`, TASK-496): the florist's capacity per date.
  partner_capacity_day: "write",
  partner_catalog_mapping: "read",
  payout: "read",
  payout_line: "read",
  // Spec 002 §14 A10.3 (`0027_cancel_window_a10`, TASK-258): read-only, like every money record.
  payout_adjustment: "read",
  order_assignment: "read",
  delivery_proof: "read",
  substitution_note: "read",
} as const;

/**
 * Customer-scoped (`app.role = 'customer'`, through `customer.user_id = app.user_id`). The address
 * book is the buyer's to edit; orders and their records are read-only.
 */
export const CUSTOMER_SCOPED_TABLES = {
  customer: "read_update",
  address: "write",
  recipient: "write",
  recipient_address: "write",
  order: "read",
  order_line: "read",
  delivery_proof: "read",
  substitution_note: "read",
  payment: "read",
  refund: "read",
  // spec 018 §5.1 (migration `0021_post_purchase`, TASK-337): the buyer's own invoices and
  // credit notes, read-only (an invoice never changes).
  invoice: "read",
  // spec 018 §14 C.11 (migration `0045_buyer_account`, TASK-352): the buyer's saved recipients
  // and occasion reminders, theirs to add and remove.
  saved_recipient: "write",
  occasion_reminder: "write",
  // spec 018 §5.1 (migration `0049_privacy_requests`, TASK-345): the buyer's own privacy requests,
  // read-only (the history on the privacy page); every write is `system`.
  privacy_request: "read",
} as const;

/**
 * The column-limited read paths: `security_barrier` views owned by `app_owner`, filtered by a
 * `SECURITY DEFINER` lookup, `SELECT` only for `app_web`. Each lists exactly the columns it shows.
 */
export const PARTNER_VIEWS = {
  partner_order: [
    "id",
    "status",
    "mode",
    "destination_country_id",
    "destination_city_id",
    "destination_postcode",
    "delivery_date",
    "delivery_window",
    "recipient_snapshot",
    "created_at",
    "updated_at",
  ],
  partner_order_line: [
    "id",
    "order_id",
    "kind",
    "product_id",
    "addon_id",
    "tier_key",
    "qty",
    "partner_payout_minor",
    "payout_currency_code",
  ],
} as const;

/**
 * The public's column-limited read paths: `security_barrier` views owned by `app_owner`, each
 * listing exactly the columns it shows.
 *
 *  - `blog_author_public` (spec 044 §5.1 item 7, migration `0024_blog`, TASK-321): `SELECT` only
 *    for `app_web` and `app_build`.
 *  - `public_review` (spec 022a §5.1, migration `0029_reviews_close`, TASK-368, AC-19): the
 *    published reviews, for everyone, with the text `NULL` when withheld and no private column
 *    (no order, partner, moderation note or moderator). Filtered by
 *    `moderation_status = 'published'` rather than a lookup: every role sees the same published
 *    set.
 */
export const PUBLIC_VIEWS = {
  blog_author_public: ["id", "display_name"],
  public_review: [
    "id",
    "rating",
    "text",
    "display_name",
    "locale_code",
    "published_at",
    "delivered_month",
    "destination_country_id",
    "product_id",
    "response_text",
    "response_at",
    // `0047` (TASK-373): the reason of a review published without its text, else `NULL`.
    "withheld_reason",
  ],
  // spec 012b §5.1 item 3 (migration `0044_catalogue_cms`, TASK-294, advisor F3): what a real
  // florist can make, ids only, so neither public role reads a partner table (AC-39).
  saleable_offer: ["product_id", "tier_key", "country_id"],
} as const;

/** The buyer's order timeline without the internal payload and actor (review round 1, nit 3). */
export const CUSTOMER_VIEWS = {
  customer_order_event: [
    "order_id",
    "seq",
    "type",
    "from_status",
    "to_status",
    "occurred_at",
  ],
} as const;

/**
 * Spec 030b §5.1 (migration `0039_finance_crm_030b`, TASK-439): the finance read model.
 * `security_invoker` views filtered to `app_is_staff()`, `SELECT` only for `app_web`: a florist,
 * a buyer and the public read no row (AC-4).
 */
export const STAFF_VIEWS = [
  "finance_order_facts",
  "finance_partner_position",
  // spec 050 §5.1 (migration `0056_referrals`, TASK-484): each grant's remaining credit.
  "store_credit_balance",
] as const;

/** Columns a partner must never read, whatever the path (spec 002 §8). */
export const PARTNER_FORBIDDEN_COLUMNS = [
  "buyer_snapshot",
  "customer_id",
  "public_token",
  "buyer_total_minor",
  "base_total_minor",
  "unit_retail_minor",
  // spec 010 §14 A-founder-2026-10-22 (AC-69): the purchase would name a florist's sibling orders.
  "purchase_id",
] as const;

/** Readable by the signed-in person themself (`customer` or `partner` role, `app.user_id` matches). */
export const SELF_SCOPED_TABLES = [
  "users",
  "user_role",
  "partner_member",
] as const;

/** Staff only (`admin`, `system`): no other policy. */
export const STAFF_ONLY_TABLES = [
  "accounts",
  // spec 050 §5.1 (migration `0056_referrals`, TASK-484): the programme, its amounts, codes,
  // referrals, the store credit ledger and the referral reductions of an order. System and admin
  // only: a buyer reads their credit through server functions scoped to their session.
  "order_reduction",
  "referral",
  "referral_code",
  "referral_programme",
  "referral_setting",
  "store_credit_grant",
  "store_credit_movement",
  // spec 049 §5.1 (migration `0052_subscriptions`, TASK-481): monthly-flowers plans, their
  // deliveries, transitions and events; system and admin only (the buyer reads a plan through
  // its signed token page, never through RLS).
  "subscription",
  "subscription_delivery",
  "subscription_event",
  "subscription_transition",
  // spec 025 §5.1 (migration `0038_ops_alerts`, TASK-488): the founder's alert log, its
  // notifications and the quiet-hours setting. Staff only (classified here by TASK-449, whose
  // suite found them unlisted on main).
  "ops_alert",
  "ops_alert_notification",
  "ops_alert_setting",
  // spec 021 §5.1 (migration `0043_risk_021`, TASK-493): the review queue and the blocklist, the
  // two risk tables an admin decides on (approve, cancel, block), audited by `audit_row_change()`.
  "risk_review",
  "risk_blocklist",
  // spec 012b §14.9 (migration `0063_catalogue_import`, TASK-319): one bulk upload and its preview;
  // admin reads and the import commands write, `system` for the payload sweep. Audited.
  "catalogue_import",
  // spec 012 (migration `0014_admin_identity`, TASK-217): the admin profile and the sign-in
  // core's send log. RLS and the staff policy are in `0014` itself, not in `0011`.
  "admin_profile",
  // spec 020a §5.1 (migration `0031_admin_order_actions`, TASK-359): the record of each admin
  // order action, append-only and audited. No partner, customer or public policy.
  "admin_order_action",
  "audit_log",
  "auth_email_send",
  // spec 044 §5.1 item 7 (migration `0024_blog`, TASK-321): the author record holds the user id
  // and the agreement date; the public reads `id` and `display_name` of an author with a
  // published post only through the view `blog_author_public` (`PUBLIC_VIEWS`).
  "blog_author",
  "consent_log",
  "db_usage_sample",
  // spec 047 §5.1 (migration `0037_discount_codes`, TASK-445): the codes, their currencies and
  // scope, and each order's share of a discount. Admin and system only: a florist never sees what
  // the buyer paid or which code was used.
  "discount_code",
  "discount_code_country",
  "discount_code_currency",
  "discount_code_product",
  "feature_flag",
  "feature_flag_scope",
  // spec 018 §5.1 (migration `0021_post_purchase`, TASK-337): the issuer's VAT registrations,
  // the invoice profiles and the numbering series are admin and system only; `public` reads none.
  "invoice_profile",
  "invoice_series",
  "message_catalog",
  // spec 016 §5.1 (migration `0030_routing_notifications`, TASK-327): what was sent and what
  // Resend said, and each invoice a B1 carried. No partner, customer or public policy.
  "notification_delivery",
  "notification_delivery_invoice",
  "order_discount",
  "order_event",
  // spec 030b §5.1 (migration `0039_finance_crm_030b`, TASK-439): the founder's notes and contact
  // log on a florist, and the provider's balance facts. Admin and system only: a florist never
  // reads our notes or our money.
  "partner_contact_log",
  // spec 030b §14.5 (migration `0041_partner_contracts`, TASK-442): the signed florist contracts.
  // Staff only, no build grant (classified here by TASK-522, whose sweep found it unlisted).
  "partner_contract",
  "partner_note",
  "payment_balance_txn",
  "outbox",
  "outbox_attempt",
  // spec 013 / spec 002 §14 A7.5 (migration `0017_payments_a7`, TASK-254): a chargeback on a
  // payment. Partners, customers and the public read nothing.
  "payment_dispute",
  // spec 030a §5.1 (migration `0035_payouts_030a`, TASK-363): which sent payouts went into which
  // Wise file. Partners, customers and the public read nothing.
  "payout_export",
  // spec 030b §14.3 (migration `0048_product_origin`, TASK-443): which florist makes a bouquet.
  // Staff only, no build grant (classified here by TASK-522, whose sweep found it unlisted).
  "product_origin",
  // spec 012b §2.3 (migration `0044_catalogue_cms`, TASK-294): structural publish runs; the admin
  // publish page and the `catalogue.publish` job read and write them, the public reads none.
  "publish_run",
  "retention_policy",
  // spec 012b (migration `0023_review_attestation`, TASK-293): the review ledger and the reviewer
  // locales. Runtime review lookups run in `withSystemContext('attestations.read')`; the ledger
  // is append-only by trigger, so the staff policy never means update or delete.
  "review_attestation",
  "reviewer_locale",
  // spec 022a §5.1 (migration `0029_reviews_close`, TASK-368): a review is staff only once its
  // public read moved to `public_review`; an invite (one per order, a token hash) never was public.
  "review",
  "review_invite",
  "sessions",
  "tax_registration",
  "verification_tokens",
  "webhook_inbox",
] as const;

/**
 * The system role only (`app.role = 'system'`): one policy, `<table>_system`, and no staff policy
 * either, so not even an admin session reads them. Spec 010 §5.1 B (migration
 * `0015_checkout_draft`, TASK-203): an unfinished checkout holds a stranger's typed details for at
 * most 24 hours and only the checkout's own system transactions read it.
 */
export const SYSTEM_ONLY_TABLES = [
  "checkout_draft",
  // spec 010 §14 A-founder-2026-10-22 (migration `0020_checkout_draft_lines`, TASK-348): a
  // basket's lines, with the same single policy as their draft.
  "checkout_draft_line",
  // spec 002 §14 A7.7 (migration `0017_payments_a7`, TASK-254): one row per outbox target, read
  // and written only by the dispatcher's system transactions.
  "outbox_delivery",
  // spec 023 §5.1 (migration `0042_analytics_ga4`, TASK-491): the GA4 consent snapshot and ids,
  // and the dispatch outcomes, read and written only by placement and the outbox handler.
  "order_analytics",
  "analytics_dispatch",
  // spec 034 §5.1 C (migration `0040_basket_reminder`, TASK-449): an address that stopped basket
  // emails, as its keyed hash. Read and written only by the reminder's system transactions.
  "email_suppression",
  // spec 024 §5.2 (migration `0061_capacity_watch`, TASK-499): the capacity watch's record per
  // destination date (states and alerted thresholds), read and written only by the watch.
  "capacity_watch",
  // spec 018 §14 S.7 (migration `0059_buyer_providers`, TASK-413): an unconfirmed provider
  // sign-in's pending link and an added address's claim, each short-lived and personal; "RLS on
  // both: `app.role = 'system'` only", so not even admin reads them (classified by TASK-526).
  "auth_pending_link",
  "buyer_email_claim",
] as const;

/**
 * The system role writes, an admin session reads, nobody else sees a row: one `<table>_system`
 * policy (all, `app.role = 'system'`) and one `<table>_admin` policy (select, `app.role =
 * 'admin'`), and no staff policy, so an admin cannot write one. Spec 010 §14 A-founder-2026-10-22
 * item 2 A (migration `0019_purchase`, TASK-347): a purchase groups a buyer's orders, so no
 * partner, customer or public policy exists and a florist never sees a sibling order through it.
 */
export const SYSTEM_WRITE_ADMIN_READ_TABLES = [
  "purchase",
  // spec 034 §5.1 B (migration `0040_basket_reminder`, TASK-449): the reminders, read by the
  // admin metrics page; no email, name or money column.
  "basket_reminder",
  // spec 021 §5.1 (migration `0043_risk_021`, TASK-493): keyed identity hashes, assessments and
  // payment pauses, written by the risk module's system transactions and read by an admin.
  "risk_identity",
  "risk_assessment",
  "risk_pause",
  // spec 004 §14 A-founder-2026-10-24a item 3 (migration `0050_commerce_structure`, TASK-395): the
  // waitlist, written by the signup's system transactions; an admin reads counts (TASK-396).
  "waitlist_signup",
  // spec 046 §5.1 (migration `0055_merchant_feed_check`, TASK-454): the feed parity runs, written by
  // `merchant.feed.verify`'s system transactions; an admin reads the last runs (TASK-455).
  "merchant_feed_check",
  // spec 045 §5.1 (migration `0064_search_insights`, TASK-407): site search's anonymised counts,
  // written by the insights flush's system transaction; an admin reads them (`/admin/search`).
  "search_query_daily",
  "search_day_total",
] as const;

/**
 * The system role writes; the public, a buyer and an admin read; a florist sees nothing. One
 * `<table>_system` policy (all, `app.role = 'system'`) and one `<table>_public` policy (select,
 * `app.role` in `public`, `customer`, `admin`), and no staff policy, so an admin cannot write one.
 * Spec 045 §5.1 (migration `0066_product_rank_signal`, TASK-405): the margin band, written by the
 * `search.rank_signals` job; a page reads the band, never the money it came from.
 */
export const SYSTEM_WRITE_PUBLIC_READ_TABLES = ["product_rank_signal"] as const;

/**
 * The build's reads beyond the public reference set: each table here has a `<table>_build_read`
 * policy `TO app_build` reading every row and a `GRANT SELECT`, nothing more. Spec 045 §5.1 and
 * §5.5's pointer on spec 012b §5.1 item 1 (`0066`, TASK-405): the build orders the prebuilt
 * listings by the margin band.
 */
export const BUILD_ROLE_SIGNAL_TABLES = SYSTEM_WRITE_PUBLIC_READ_TABLES;

/**
 * Tables without RLS, and why. `schema_migrations` is the runner's bookkeeping: created and owned
 * by the connecting login, granted to nobody, absent from `db/schema/` (`db/migrations/README.md`).
 */
export const RLS_EXEMPT_TABLES = {
  schema_migrations:
    "migration runner bookkeeping; owned by the connecting login, no grant to app_web",
} as const;
