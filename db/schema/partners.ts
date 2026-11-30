/**
 * Drizzle definitions for the `partners` tables — `fulfillment_partner`, `partner_translation`,
 * `partner_member`, `partner_coverage`, `partner_blackout`, `partner_catalog_mapping`,
 * `partner_application`, `payout` and `payout_line` (spec 002 §5.1 "`partners`"; spec 010 §5.1 A;
 * migration `0005_partners.sql`; TASK-018).
 *
 * The typed mirror of the migration, as `media.ts` is of `0004`: the applied SQL is hand-written
 * and `pnpm db:check` compares the two sides table by table (AC-26). What to read off this file:
 *
 *  - **status is data** — `partnerStatuses` includes `demo`, which spec 010 §5.1 A's assignment
 *    trigger routes demo and test orders to; the column has no default;
 *  - **`partnerMember` is the org scope** of `plan/11` §1 (AC-16's policies, migration `0011`);
 *  - **money is `bigint` minor units beside a currency** (AC-5), always the partner's: a mapping
 *    references the partner by `(partner_id, currency_code)`, a payout is checked by the
 *    migration's `payout_currency_check()` trigger, and a `payoutLine` references its payout by
 *    `(payout_id, currency_code)`;
 *  - **`partnerApplication.mediaAssetIds`** references `media_asset` through the two trigger
 *    functions in the migration, which Drizzle does not model (an array element has no foreign key).
 *
 * `partnerMember.userId` references `users` (`0010`, TASK-022) and `payoutLine.orderId`
 * references `"order"` (`0007`, TASK-019): each key was deferred until its parent table existed.
 *
 * Migration `0022_florists_v0` (spec 011 §5.1; TASK-211) adds `partnerMember.localeCode` and the
 * application form's columns and constraints (`contactName`, `weekendDelivery`,
 * `privacyNoticeVersion`, `decidedAt`; `mediaAssetIds` constrained empty in Phase 0).
 */
import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth.ts";
import { product, productTier } from "./catalog.ts";
import { city, country, currency, postcodeZone, rowSources } from "./geo.ts";
import { locale, timestamps } from "./i18n.ts";
import { mediaAsset } from "./media.ts";
import { order, orderAssignment } from "./orders.ts";

/* -------------------------------------------------------------------------- */
/* The closed value sets (CHECK lists, never a Postgres enum — AC-7)          */
/* -------------------------------------------------------------------------- */

/**
 * `fulfillment_partner.status` — §5.1's list. Go-live is a data flip in admin (`plan/10` §4).
 * `demo` partners receive only demo and test orders, `active` ones only live orders (spec 010 §5.1
 * A, `ASSIGNMENT_MODE_MISMATCH`).
 */
export const partnerStatuses = [
  "demo",
  "onboarding",
  "active",
  "paused",
  "offboarded",
] as const;

/** `fulfillment_partner.notification_channel`. */
export const partnerNotificationChannels = ["email", "whatsapp"] as const;

/** `partner_member.role` — the owner/staff split spec 026 builds its permission matrix on. */
export const partnerMemberRoles = ["owner", "staff"] as const;

/** `partner_application.status`. */
export const partnerApplicationStatuses = [
  "new",
  "contacted",
  "rejected",
  "converted",
] as const;

/** `partner_application.preferred_channel` (`0022`). */
export const partnerApplicationChannels = [
  "email",
  "whatsapp",
  "phone",
] as const;

/** `partner_application.weekend_delivery` (`0022`; `plan/10` §6's weekend question). */
export const partnerApplicationWeekendAnswers = [
  "yes",
  "sometimes",
  "no",
] as const;

/** `partner_member.locale_code` (`0022`): the languages the florist surface speaks (spec 011 §7). */
export const partnerMemberLocales = ["en", "pl", "de"] as const;

/** `payout.status`. */
export const payoutStatuses = ["draft", "statement_sent", "paid"] as const;

/** `payout.kind` (spec 030a §5.1, `0035`): one weekly statement, or one order paid on its own. */
export const payoutKinds = ["weekly", "prepaid", "per_order"] as const;

/** `fulfillment_partner.payout_cadence` (spec 030a §2.1, `0035`): after the prepaid orders. */
export const payoutCadences = ["weekly", "per_order"] as const;

/** `payout_line.review_reason` (spec 030a §2.4, `0035`). */
export const payoutLineReviewReasons = ["unpriced_lines"] as const;

/** `payout_line.kind`. An `adjustment` may be negative; the other two are positive. */
export const payoutLineKinds = ["order", "adjustment", "goodwill"] as const;

/** `('a', 'b')` for a `CHECK … IN` list, from the tuples above. */
function valueList(values: readonly string[]): string {
  return `(${values.map((value) => `'${value}'`).join(", ")})`;
}

/** E.164: a plus, a non-zero country digit, at most fifteen digits in all. */
export const E164_PATTERN = String.raw`^\+[1-9][0-9]{1,14}$`;
/** An ISO 4217 code, as every money pair in the schema checks it. */
const CURRENCY_PATTERN = "^[A-Z]{3}$";

/* -------------------------------------------------------------------------- */
/* fulfillment_partner                                                        */
/* -------------------------------------------------------------------------- */

export const fulfillmentPartner = pgTable(
  "fulfillment_partner",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The seed's natural key (`plan/10` §4), a lowercase slug. */
    code: text("code").notNull(),
    legalName: text("legal_name").notNull(),
    cityLabel: text("city_label").notNull(),
    countryId: uuid("country_id")
      .notNull()
      .references(() => country.id, { onDelete: "restrict" }),
    /** No default: a forgotten status fails the insert. */
    status: text("status").notNull(),
    publicProfileOptIn: boolean("public_profile_opt_in")
      .notNull()
      .default(false),
    notificationChannel: text("notification_channel")
      .notNull()
      .default("email"),
    contactEmail: text("contact_email").notNull(),
    contactPhone: text("contact_phone"),
    payoutCurrencyCode: text("payout_currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    capacityPerDay: integer("capacity_per_day").notNull(),
    rating90dBp: integer("rating_90d_bp"),
    acceptanceRateBp: integer("acceptance_rate_bp"),
    source: text("source").notNull().default("seed"),
    ...timestamps,
    /**
     * Spec 018 §5.1 (`0021`, TASK-337): the first name the buyer sees once the order is being
     * made, set with the florist's agreement; null reads "Made by our florist in {city}".
     */
    displayFirstName: text("display_first_name"),
    // `0033_partner_terms_and_retention` (spec 012 §5.1; TASK-221): the signed partner agreement.
    /** The day the florist signed the agreement; set with `termsVersion` or not at all. */
    termsSignedAt: date("terms_signed_at", { mode: "string" }),
    termsVersion: text("terms_version"),
    // `0035_payouts_030a` (spec 030a §2.1; TASK-363): the payout terms. No bank detail is stored.
    payoutCadence: text("payout_cadence").notNull().default("weekly"),
    /** The florist's first N accepted live orders are paid at acceptance (0 to 50). */
    prepaidOrderLimit: integer("prepaid_order_limit").notNull().default(5),
    /** The saved-recipient id in our Wise Business account, digits only. */
    wiseRecipientId: text("wise_recipient_id"),
    // `0039_finance_crm_030b` (spec 030b §5.1; TASK-439): the person we speak to, and the
    // retention clock of the CRM rows (set once by `partner_offboarded_at`, never cleared).
    contactName: text("contact_name"),
    offboardedAt: timestamp("offboarded_at", { withTimezone: true }),
  },
  (table) => [
    unique("fulfillment_partner_code_key").on(table.code),
    /** The key `partner_catalog_mapping_partner_currency_fkey` references. */
    unique("fulfillment_partner_id_payout_currency_key").on(
      table.id,
      table.payoutCurrencyCode,
    ),
    check(
      "fulfillment_partner_code_check",
      sql.raw(`code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    ),
    check(
      "fulfillment_partner_status_check",
      sql.raw(`status in ${valueList(partnerStatuses)}`),
    ),
    check(
      "fulfillment_partner_notification_channel_check",
      sql.raw(
        `notification_channel in ${valueList(partnerNotificationChannels)}`,
      ),
    ),
    check(
      "fulfillment_partner_contact_phone_check",
      sql.raw(`contact_phone ~ '${E164_PATTERN}'`),
    ),
    check(
      "fulfillment_partner_whatsapp_phone_check",
      sql`${table.notificationChannel} <> 'whatsapp' or ${table.contactPhone} is not null`,
    ),
    check(
      "fulfillment_partner_payout_currency_code_check",
      sql.raw(`payout_currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
    check(
      "fulfillment_partner_terms_pair_check",
      sql`(${table.termsSignedAt} is null) = (${table.termsVersion} is null)`,
    ),
    check(
      "fulfillment_partner_payout_cadence_check",
      sql.raw(`payout_cadence in ${valueList(payoutCadences)}`),
    ),
    check(
      "fulfillment_partner_prepaid_order_limit_check",
      sql`${table.prepaidOrderLimit} between 0 and 50`,
    ),
    check(
      "fulfillment_partner_wise_recipient_id_check",
      sql.raw(`wise_recipient_id ~ '^[0-9]{1,20}$'`),
    ),
    check(
      "fulfillment_partner_contact_name_check",
      sql`${table.contactName} is null or char_length(btrim(${table.contactName})) between 2 and 120`,
    ),
    check(
      "fulfillment_partner_display_first_name_check",
      sql`${table.displayFirstName} is null or btrim(${table.displayFirstName}) <> ''`,
    ),
    check(
      "fulfillment_partner_capacity_per_day_check",
      sql`${table.capacityPerDay} > 0`,
    ),
    check(
      "fulfillment_partner_rating_90d_bp_check",
      sql`${table.rating90dBp} between 0 and 10000`,
    ),
    check(
      "fulfillment_partner_acceptance_rate_bp_check",
      sql`${table.acceptanceRateBp} between 0 and 10000`,
    ),
    check(
      "fulfillment_partner_source_check",
      sql.raw(`source in ${valueList(rowSources)}`),
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_translation                                                        */
/* -------------------------------------------------------------------------- */

export const partnerTranslation = pgTable(
  "partner_translation",
  {
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "cascade" }),
    localeCode: text("locale_code")
      .notNull()
      .references(() => locale.code, { onDelete: "restrict" }),
    displayName: text("display_name").notNull(),
    blurbMd: text("blurb_md"),
    reviewed: boolean("reviewed").notNull().default(false),
    ...timestamps,
  },
  (table) => [
    primaryKey({
      name: "partner_translation_pkey",
      columns: [table.partnerId, table.localeCode],
    }),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_member                                                             */
/* -------------------------------------------------------------------------- */

export const partnerMember = pgTable(
  "partner_member",
  {
    /** `users.id`: the key `0010` adds (TASK-022); a deleted user's memberships go with them. */
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    role: text("role").notNull(),
    invitedAt: timestamp("invited_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    ...timestamps,
    /**
     * The florist's language for the inbox and the sign-in email (`0022`, spec 011 §7). After the
     * timestamps: `ADD COLUMN` appends, and the mirror keeps the database's column order.
     */
    localeCode: text("locale_code")
      .notNull()
      .default("en")
      .references(() => locale.code, { onDelete: "restrict" }),
  },
  (table) => [
    /** Leads with the user: a member's partners are loaded on every florist request. */
    primaryKey({
      name: "partner_member_pkey",
      columns: [table.userId, table.partnerId],
    }),
    check(
      "partner_member_role_check",
      sql.raw(`role in ${valueList(partnerMemberRoles)}`),
    ),
    check(
      "partner_member_accepted_at_check",
      sql`${table.acceptedAt} >= ${table.invitedAt}`,
    ),
    check(
      "partner_member_locale_code_check",
      sql.raw(`locale_code in ${valueList(partnerMemberLocales)}`),
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_coverage                                                           */
/* -------------------------------------------------------------------------- */

export const partnerCoverage = pgTable(
  "partner_coverage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    cityId: uuid("city_id").references(() => city.id, {
      onDelete: "restrict",
    }),
    postcodeZoneId: uuid("postcode_zone_id").references(() => postcodeZone.id, {
      onDelete: "restrict",
    }),
    /** Per-area override; null means the partner's own `capacity_per_day`. */
    capacityPerDay: integer("capacity_per_day"),
    ...timestamps,
  },
  (table) => [
    /** A row naming both a city and a zone names a zone in that city. */
    foreignKey({
      name: "partner_coverage_zone_city_fkey",
      columns: [table.postcodeZoneId, table.cityId],
      foreignColumns: [postcodeZone.id, postcodeZone.cityId],
    }).onDelete("restrict"),
    check(
      "partner_coverage_target_check",
      sql`${table.cityId} is not null or ${table.postcodeZoneId} is not null`,
    ),
    check(
      "partner_coverage_capacity_per_day_check",
      sql`${table.capacityPerDay} > 0`,
    ),
    /** The seed's natural key. The migration adds `NULLS NOT DISTINCT`. */
    uniqueIndex("partner_coverage_partner_target_idx").on(
      table.partnerId,
      table.cityId,
      table.postcodeZoneId,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_blackout                                                           */
/* -------------------------------------------------------------------------- */

export const partnerBlackout = pgTable(
  "partner_blackout",
  {
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    date: date("date").notNull(),
    reason: text("reason"),
    ...timestamps,
  },
  (table) => [
    primaryKey({
      name: "partner_blackout_pkey",
      columns: [table.partnerId, table.date],
    }),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_capacity_day (`0053`, spec 024 §5.1)                               */
/* -------------------------------------------------------------------------- */

/** `partner_capacity_day.set_by_role`: who set a florist's capacity for a date. */
export const capacitySetByRoles = ["florist", "admin"] as const;

/** A florist's capacity on one date, over its default `capacity_per_day`. Upserted. */
export const partnerCapacityDay = pgTable(
  "partner_capacity_day",
  {
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    date: date("date", { mode: "string" }).notNull(),
    capacity: integer("capacity").notNull(),
    setByRole: text("set_by_role").notNull(),
    setBy: uuid("set_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [
    primaryKey({
      name: "partner_capacity_day_pkey",
      columns: [table.partnerId, table.date],
    }),
    check(
      "partner_capacity_day_capacity_check",
      sql`${table.capacity} between 0 and 500`,
    ),
    check(
      "partner_capacity_day_set_by_role_check",
      sql.raw(`set_by_role in ${valueList(capacitySetByRoles)}`),
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_catalog_mapping                                                    */
/* -------------------------------------------------------------------------- */

export const partnerCatalogMapping = pgTable(
  "partner_catalog_mapping",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => product.id, { onDelete: "restrict" }),
    tierKey: text("tier_key"),
    canFulfil: boolean("can_fulfil").notNull().default(true),
    partnerPayoutMinor: bigint("partner_payout_minor", {
      mode: "bigint",
    }).notNull(),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    source: text("source").notNull().default("seed"),
    ...timestamps,
  },
  (table) => [
    /** A named tier must be one the product offers; a null tier skips the check. */
    foreignKey({
      name: "partner_catalog_mapping_tier_fkey",
      columns: [table.productId, table.tierKey],
      foreignColumns: [productTier.productId, productTier.tierKey],
    }).onDelete("restrict"),
    /** A mapping is in its partner's payout currency. */
    foreignKey({
      name: "partner_catalog_mapping_partner_currency_fkey",
      columns: [table.partnerId, table.currencyCode],
      foreignColumns: [
        fulfillmentPartner.id,
        fulfillmentPartner.payoutCurrencyCode,
      ],
    }).onDelete("restrict"),
    check(
      "partner_catalog_mapping_currency_code_check",
      sql.raw(`currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
    check(
      "partner_catalog_mapping_partner_payout_minor_check",
      sql`${table.partnerPayoutMinor} >= 0`,
    ),
    check(
      "partner_catalog_mapping_source_check",
      sql.raw(`source in ${valueList(rowSources)}`),
    ),
    /** §5.1's unique tuple. The migration adds `NULLS NOT DISTINCT`. */
    uniqueIndex("partner_catalog_mapping_partner_product_tier_idx").on(
      table.partnerId,
      table.productId,
      table.tierKey,
    ),
    /** `0048_product_origin` (spec 030b §14.3): mappings read by product (Made by, Supply). */
    index("partner_catalog_mapping_product_tier_idx").on(
      table.productId,
      table.tierKey,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_application                                                        */
/* -------------------------------------------------------------------------- */

export const partnerApplication = pgTable(
  "partner_application",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessName: text("business_name").notNull(),
    city: text("city").notNull(),
    countryId: uuid("country_id")
      .notNull()
      .references(() => country.id, {
        onDelete: "restrict",
      }),
    coverageNote: text("coverage_note"),
    capacityPerDay: integer("capacity_per_day"),
    registrationNumber: text("registration_number"),
    instagramUrl: text("instagram_url"),
    websiteUrl: text("website_url"),
    preferredChannel: text("preferred_channel"),
    languageCode: text("language_code")
      .notNull()
      .references(() => locale.code, { onDelete: "restrict" }),
    contactEmail: text("contact_email").notNull(),
    contactPhone: text("contact_phone").notNull(),
    /**
     * `media_asset` ids (private, `kind = 'partner'`), held honest by `0005`'s triggers, and
     * constrained empty by `0022` until a spec adds an upload (spec 011 §13 Q5).
     */
    mediaAssetIds: uuid("media_asset_ids")
      .array()
      .notNull()
      .default(sql`'{}'`),
    status: text("status").notNull().default("new"),
    convertedPartnerId: uuid("converted_partner_id"),
    ...timestamps,
    // `0022_florists_v0` (spec 011 §5.1), appended after the timestamps as `ADD COLUMN` does.
    /** The person we call. */
    contactName: text("contact_name").notNull(),
    /** `yes` | `sometimes` | `no`. */
    weekendDelivery: text("weekend_delivery"),
    /** Which Art. 13 notice the applicant was shown (spec 011 §8). */
    privacyNoticeVersion: text("privacy_notice_version").notNull(),
    /** Set when the row is rejected or converted. */
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    // `0033_partner_terms_and_retention` (spec 012 §2.5; TASK-221).
    /** Why the application was rejected, written with the status. */
    statusReason: text("status_reason"),
  },
  (table) => [
    foreignKey({
      name: "partner_application_converted_partner_fkey",
      columns: [table.convertedPartnerId],
      foreignColumns: [fulfillmentPartner.id],
    }).onDelete("restrict"),
    check(
      "partner_application_status_check",
      sql.raw(`status in ${valueList(partnerApplicationStatuses)}`),
    ),
    check(
      "partner_application_converted_check",
      sql`(${table.status} = 'converted') = (${table.convertedPartnerId} is not null)`,
    ),
    check(
      "partner_application_capacity_per_day_check",
      sql`${table.capacityPerDay} > 0`,
    ),
    check(
      "partner_application_media_asset_ids_check",
      sql`array_position(${table.mediaAssetIds}, null) is null`,
    ),
    check(
      "partner_application_weekend_delivery_check",
      sql.raw(
        `weekend_delivery in ${valueList(partnerApplicationWeekendAnswers)}`,
      ),
    ),
    check(
      "partner_application_preferred_channel_check",
      sql.raw(`preferred_channel in ${valueList(partnerApplicationChannels)}`),
    ),
    check(
      "partner_application_capacity_per_day_range_check",
      sql`${table.capacityPerDay} between 1 and 500`,
    ),
    check(
      "partner_application_media_asset_ids_empty_check",
      sql`cardinality(${table.mediaAssetIds}) = 0`,
    ),
    check(
      "partner_application_lengths_check",
      sql`char_length(${table.businessName}) between 1 and 200
        and char_length(${table.contactName}) between 1 and 200
        and char_length(${table.city}) between 1 and 200
        and char_length(${table.coverageNote}) <= 1000
        and char_length(${table.registrationNumber}) <= 100
        and char_length(${table.instagramUrl}) <= 300
        and char_length(${table.websiteUrl}) <= 300
        and char_length(${table.contactEmail}) between 3 and 254
        and char_length(${table.contactPhone}) between 7 and 32
        and char_length(${table.privacyNoticeVersion}) between 1 and 64`,
    ),
    index("partner_application_media_asset_ids_idx").using(
      "gin",
      table.mediaAssetIds,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* payout_export, payout, payout_line                                         */
/* -------------------------------------------------------------------------- */

/**
 * Which sent payouts went into which Wise bulk-payment file (spec 030a §2.6, `0035`). No money
 * column; the file is generated on request and never stored. RLS: staff only.
 */
export const payoutExport = pgTable(
  "payout_export",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceCurrencyCode: text("source_currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  () => [
    check(
      "payout_export_source_currency_code_check",
      sql.raw(`source_currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
  ],
);

export const payout = pgTable(
  "payout",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    status: text("status").notNull().default("draft"),
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    statementMediaAssetId: uuid("statement_media_asset_id").references(
      () => mediaAsset.id,
      { onDelete: "restrict" },
    ),
    ...timestamps,
    // `0035_payouts_030a` (spec 030a §5.1; TASK-363): the kind and the lifecycle.
    kind: text("kind").notNull().default("weekly"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    /** `P-NNNNNN`, assigned at send from `payout_statement_number_seq`. */
    statementNumber: text("statement_number"),
    exportId: uuid("export_id").references(() => payoutExport.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    /** Replaces `0005`'s `payout_partner_period_key`: one-order payouts may share a date. */
    uniqueIndex("payout_weekly_period_idx")
      .on(table.partnerId, table.periodStart, table.periodEnd)
      .where(sql`kind = 'weekly'`),
    /** At most one open weekly payout per florist. */
    uniqueIndex("payout_open_weekly_idx")
      .on(table.partnerId)
      .where(sql`kind = 'weekly' and closed_at is null`),
    index("payout_export_id_idx").on(table.exportId),
    unique("payout_statement_number_key").on(table.statementNumber),
    unique("payout_id_currency_code_key").on(table.id, table.currencyCode),
    check("payout_kind_check", sql.raw(`kind in ${valueList(payoutKinds)}`)),
    check(
      "payout_kind_period_check",
      sql`${table.kind} = 'weekly' or ${table.periodStart} = ${table.periodEnd}`,
    ),
    check(
      "payout_statement_number_check",
      sql.raw(`statement_number ~ '^P-[0-9]{6}$'`),
    ),
    check(
      "payout_sent_check",
      sql`(${table.status} = 'draft') = (${table.sentAt} is null)`,
    ),
    check(
      "payout_statement_number_status_check",
      sql`(${table.status} = 'draft') = (${table.statementNumber} is null)`,
    ),
    check(
      "payout_paid_check",
      sql`(${table.status} = 'paid') = (${table.paidAt} is not null)`,
    ),
    check(
      "payout_closed_check",
      sql`${table.status} = 'draft' or ${table.closedAt} is not null`,
    ),
    check(
      "payout_export_status_check",
      sql`${table.exportId} is null or ${table.status} <> 'draft'`,
    ),
    check(
      "payout_status_check",
      sql.raw(`status in ${valueList(payoutStatuses)}`),
    ),
    check(
      "payout_currency_code_check",
      sql.raw(`currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
    check(
      "payout_period_check",
      sql`${table.periodEnd} >= ${table.periodStart}`,
    ),
  ],
);

export const payoutLine = pgTable(
  "payout_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    payoutId: uuid("payout_id").notNull(),
    /** `"order".id`: the key `0007` adds (TASK-019), `RESTRICT` like every other. */
    orderId: uuid("order_id").references(() => order.id, {
      onDelete: "restrict",
    }),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    note: text("note"),
    ...timestamps,
    // `0035_payouts_030a` (spec 030a §2.4; TASK-363): an order with add-ons waits for the founder.
    reviewReason: text("review_reason"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by").references(() => users.id, {
      onDelete: "restrict",
    }),
  },
  (table) => [
    /** A line is in its payout's currency. */
    foreignKey({
      name: "payout_line_payout_fkey",
      columns: [table.payoutId, table.currencyCode],
      foreignColumns: [payout.id, payout.currencyCode],
    }).onDelete("restrict"),
    check(
      "payout_line_currency_code_check",
      sql.raw(`currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
    check(
      "payout_line_kind_check",
      sql.raw(`kind in ${valueList(payoutLineKinds)}`),
    ),
    check(
      "payout_line_order_check",
      sql`${table.kind} <> 'order' or ${table.orderId} is not null`,
    ),
    check(
      "payout_line_amount_minor_check",
      sql`case ${table.kind} when 'adjustment' then ${table.amountMinor} <> 0 else ${table.amountMinor} > 0 end`,
    ),
    check(
      "payout_line_review_reason_check",
      sql.raw(`review_reason in ${valueList(payoutLineReviewReasons)}`),
    ),
    check(
      "payout_line_reviewed_check",
      sql`${table.reviewedAt} is null or ${table.reviewReason} is not null`,
    ),
    check(
      "payout_line_reviewed_pair_check",
      sql`(${table.reviewedAt} is null) = (${table.reviewedBy} is null)`,
    ),
    check(
      "payout_line_note_check",
      sql`${table.kind} = 'order' or length(btrim(coalesce(${table.note}, ''))) > 0`,
    ),
    index("payout_line_payout_id_idx").on(table.payoutId),
    /** An order is paid once, across every payout. */
    uniqueIndex("payout_line_order_once_idx")
      .on(table.orderId)
      .where(sql`kind = 'order'`),
  ],
);

/* -------------------------------------------------------------------------- */
/* payout_adjustment (spec 002 §14 A10.3, `0027_cancel_window_a10`)            */
/* -------------------------------------------------------------------------- */

/** `payout_adjustment.kind`: the one case A10 records. */
export const payoutAdjustmentKinds = [
  "withdrawn_by_buyer_after_acceptance",
] as const;
/** `payout_adjustment.status`: the payouts spec settles or waives an open row. */
export const payoutAdjustmentStatuses = ["open", "settled", "waived"] as const;

/**
 * What a florist who accepted an order the buyer then cancelled may be owed (A10.3). No amount
 * column, on purpose: the florist agreement decides it, and a `payout_line` of kind `adjustment`
 * carries it once settled. One row per accepted assignment. RLS: staff all; a partner reads its
 * own rows.
 */
export const payoutAdjustment = pgTable(
  "payout_adjustment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "restrict" }),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => orderAssignment.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("open"),
    payoutLineId: uuid("payout_line_id").references(() => payoutLine.id, {
      onDelete: "restrict",
    }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique("payout_adjustment_assignment_id_key").on(table.assignmentId),
    check(
      "payout_adjustment_kind_check",
      sql.raw(`kind in ${valueList(payoutAdjustmentKinds)}`),
    ),
    check(
      "payout_adjustment_status_check",
      sql.raw(`status in ${valueList(payoutAdjustmentStatuses)}`),
    ),
    check(
      "payout_adjustment_resolved_check",
      sql`(${table.status} = 'open') = (${table.resolvedAt} is null)`,
    ),
    check(
      "payout_adjustment_settled_line_check",
      sql`${table.status} <> 'settled' or ${table.payoutLineId} is not null`,
    ),
    index("payout_adjustment_order_id_idx").on(table.orderId),
    index("payout_adjustment_partner_id_idx").on(table.partnerId),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_note, partner_contact_log (`0039_finance_crm_030b`, spec 030b §5.1)  */
/* -------------------------------------------------------------------------- */

/** `partner_contact_log.channel` (spec 030b §5.1). */
export const contactLogChannels = [
  "phone",
  "email",
  "whatsapp",
  "video",
  "in_person",
  "other",
] as const;

/** `partner_contact_log.direction`. */
export const contactLogDirections = ["inbound", "outbound"] as const;

/** `partner_contact_log.topic`. */
export const contactLogTopics = [
  "onboarding",
  "order_issue",
  "payout",
  "pricing",
  "quality",
  "other",
] as const;

/** The founder's notes on a florist. Staff only; `body` is masked in `audit_log`. */
export const partnerNote = pgTable(
  "partner_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [
    check(
      "partner_note_body_check",
      sql`char_length(btrim(${table.body})) between 1 and 2000`,
    ),
    index("partner_note_partner_idx").on(
      table.partnerId,
      table.pinned.desc(),
      table.createdAt.desc(),
    ),
  ],
);

/** The contact log and its follow-ups. Staff only; `summary` is masked in `audit_log`. */
export const partnerContactLog = pgTable(
  "partner_contact_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    channel: text("channel").notNull(),
    direction: text("direction").notNull(),
    topic: text("topic").notNull(),
    summary: text("summary").notNull(),
    followUpOn: date("follow_up_on", { mode: "string" }),
    followUpDoneAt: timestamp("follow_up_done_at", { withTimezone: true }),
    authorUserId: uuid("author_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (table) => [
    check(
      "partner_contact_log_channel_check",
      sql.raw(`channel in ${valueList(contactLogChannels)}`),
    ),
    check(
      "partner_contact_log_direction_check",
      sql.raw(`direction in ${valueList(contactLogDirections)}`),
    ),
    check(
      "partner_contact_log_topic_check",
      sql.raw(`topic in ${valueList(contactLogTopics)}`),
    ),
    check(
      "partner_contact_log_summary_check",
      sql`char_length(btrim(${table.summary})) between 1 and 1000`,
    ),
    check(
      "partner_contact_log_follow_up_check",
      sql`${table.followUpDoneAt} is null or ${table.followUpOn} is not null`,
    ),
    index("partner_contact_log_partner_idx").on(
      table.partnerId,
      table.occurredAt.desc(),
    ),
    index("partner_contact_log_follow_up_idx")
      .on(table.followUpOn)
      .where(sql`follow_up_on is not null and follow_up_done_at is null`),
  ],
);

/* -------------------------------------------------------------------------- */
/* partner_contract (spec 030b §14.3, `0041_partner_contracts`, TASK-442)     */
/* -------------------------------------------------------------------------- */

/** The kinds of stored florist document (spec 030b §14.2 A). */
export const contractDocKinds = ["agreement", "dpa_addendum", "annex"] as const;

/**
 * The florist contract register: one row per stored PDF version; the file lives in the private
 * bucket at `object_key`. Staff only; `note` is masked in `audit_log`. File facts are immutable
 * (`partner_contract_guard`).
 */
export const partnerContract = pgTable(
  "partner_contract",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    docKind: text("doc_kind").notNull(),
    versionNo: integer("version_no").notNull(),
    templateVersion: text("template_version").notNull(),
    languageCode: text("language_code")
      .notNull()
      .references(() => locale.code, { onDelete: "restrict" }),
    includesDpa: boolean("includes_dpa").notNull().default(false),
    signedOn: date("signed_on", { mode: "string" }).notNull(),
    effectiveOn: date("effective_on", { mode: "string" }).notNull(),
    reviewOn: date("review_on", { mode: "string" }),
    noticeDays: integer("notice_days").notNull().default(30),
    note: text("note"),
    bucket: text("bucket").notNull(),
    objectKey: text("object_key").notNull(),
    bytes: integer("bytes").notNull(),
    pageCount: integer("page_count").notNull(),
    checksumSha256: text("checksum_sha256").notNull(),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    supersededAt: timestamp("superseded_at", { withTimezone: true }),
    /** Deferred to commit in the migration (`DEFERRABLE INITIALLY DEFERRED`). */
    supersededBy: uuid("superseded_by").references(
      (): AnyPgColumn => partnerContract.id,
      { onDelete: "no action" },
    ),
    ...timestamps,
  },
  (table) => [
    unique("partner_contract_object_key_key").on(table.objectKey),
    unique("partner_contract_partner_kind_version_key").on(
      table.partnerId,
      table.docKind,
      table.versionNo,
    ),
    check(
      "partner_contract_doc_kind_check",
      sql.raw(`doc_kind in ('agreement', 'dpa_addendum', 'annex')`),
    ),
    check("partner_contract_version_no_check", sql`${table.versionNo} >= 1`),
    check(
      "partner_contract_template_version_check",
      sql.raw(`template_version ~ '^[a-z0-9][a-z0-9.-]{0,39}$'`),
    ),
    check(
      "partner_contract_notice_days_check",
      sql`${table.noticeDays} between 0 and 365`,
    ),
    check(
      "partner_contract_note_check",
      sql`${table.note} is null or char_length(btrim(${table.note})) between 1 and 500`,
    ),
    check(
      "partner_contract_object_key_check",
      sql.raw(
        `object_key ~ '^originals/contract/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`,
      ),
    ),
    check(
      "partner_contract_bytes_check",
      sql`${table.bytes} between 1 and 10485760`,
    ),
    check("partner_contract_page_count_check", sql`${table.pageCount} >= 1`),
    check(
      "partner_contract_checksum_sha256_check",
      sql.raw(`checksum_sha256 ~ '^[0-9a-f]{64}$'`),
    ),
    check(
      "partner_contract_review_on_check",
      sql`${table.reviewOn} is null or ${table.reviewOn} > ${table.effectiveOn}`,
    ),
    check(
      "partner_contract_includes_dpa_check",
      sql.raw(`doc_kind = 'agreement' or not includes_dpa`),
    ),
    check(
      "partner_contract_superseded_check",
      sql`(${table.supersededAt} is null) = (${table.supersededBy} is null)`,
    ),
    check(
      "partner_contract_annex_check",
      sql.raw(`doc_kind <> 'annex' or superseded_at is null`),
    ),
    check(
      "partner_contract_superseded_self_check",
      sql`${table.supersededBy} is null or ${table.supersededBy} <> ${table.id}`,
    ),
    uniqueIndex("partner_contract_current_idx")
      .on(table.partnerId, table.docKind)
      .where(
        sql.raw(
          `superseded_at is null and doc_kind in ('agreement', 'dpa_addendum')`,
        ),
      ),
    index("partner_contract_review_idx")
      .on(table.reviewOn)
      .where(sql.raw(`superseded_at is null and review_on is not null`)),
    index("partner_contract_superseded_by_idx").on(table.supersededBy),
  ],
);

/* -------------------------------------------------------------------------- */
/* product_origin (spec 030b §14.3, `0048_product_origin`, TASK-443)          */
/* -------------------------------------------------------------------------- */

/** How a bouquet's florist was recorded (spec 030b §14.3). */
export const productOriginSources = [
  "backfill",
  "supplier_save",
  "import",
  "admin",
] as const;

/**
 * Which florist a bouquet **belongs to** (whose design it is): at most one per product, who must
 * map it (`setProductOrigin`). Staff only, never readable by the public or build roles (spec 012b
 * AC-17). Audited by `product_origin_audit` (ids only).
 */
export const productOrigin = pgTable(
  "product_origin",
  {
    productId: uuid("product_id")
      .primaryKey()
      .references(() => product.id, { onDelete: "restrict" }),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => fulfillmentPartner.id, { onDelete: "restrict" }),
    source: text("source").notNull(),
    setBy: uuid("set_by").references(() => users.id, { onDelete: "restrict" }),
    setAt: timestamp("set_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      "product_origin_source_check",
      sql.raw(`source in ${valueList(productOriginSources)}`),
    ),
    check(
      "product_origin_set_by_check",
      sql.raw(`source = 'backfill' or set_by is not null`),
    ),
    index("product_origin_partner_id_idx").on(table.partnerId),
  ],
);
