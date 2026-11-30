/**
 * `business_enquiry` (spec 048 §5.1; migration `0055_business_enquiry.sql`; TASK-479).
 *
 * The typed mirror of the hand-written migration, as every file here is: one enquiry from the
 * business page's form and its pipeline status. RLS (public insert only, staff everything) and the
 * audit trigger are the migration's; `db/rls.ts` lists the table under `PUBLIC_INSERT_ONLY_TABLES`.
 */
import { sql } from "drizzle-orm";
import {
  char,
  check,
  date,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { locale } from "./i18n.ts";

/** `business_enquiry.volume_band`: the yearly volume bands of spec 048 §2. */
export const businessEnquiryVolumeBands = [
  "1-10",
  "11-50",
  "51-200",
  "200+",
] as const;

/** `business_enquiry.needs`: what the gifts are for. */
export const businessEnquiryNeeds = [
  "employees",
  "clients",
  "team_occasions",
  "condolences",
  "events",
] as const;

/** `business_enquiry.status`: the pipeline (spec 048 §5.2 `setBusinessEnquiryStatus`). */
export const businessEnquiryStatuses = [
  "new",
  "contacted",
  "won",
  "lost",
  "spam",
] as const;

export const businessEnquiry = pgTable(
  "business_enquiry",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    localeCode: text("locale_code").notNull(),
    companyName: text("company_name").notNull(),
    contactName: text("contact_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    companyCountry: char("company_country", { length: 2 }).notNull(),
    destinationCountries: text("destination_countries").array().notNull(),
    volumeBand: text("volume_band", {
      enum: businessEnquiryVolumeBands,
    }).notNull(),
    needs: text("needs", { enum: businessEnquiryNeeds })
      .array()
      .notNull()
      .default(sql`'{}'`),
    firstDate: date("first_date"),
    message: text("message"),
    status: text("status", { enum: businessEnquiryStatuses })
      .notNull()
      .default("new"),
    statusReason: text("status_reason"),
    privacyNoticeVersion: text("privacy_notice_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "business_enquiry_locale_code_locale_code_fk",
      columns: [table.localeCode],
      foreignColumns: [locale.code],
    }).onDelete("restrict"),
    check(
      "business_enquiry_destination_countries_check",
      sql`cardinality(${table.destinationCountries}) between 1 and 40`,
    ),
    check(
      "business_enquiry_volume_band_check",
      sql`${table.volumeBand} in ('1-10', '11-50', '51-200', '200+')`,
    ),
    check(
      "business_enquiry_needs_check",
      sql`${table.needs} <@ array['employees', 'clients', 'team_occasions', 'condolences', 'events']::text[]`,
    ),
    check(
      "business_enquiry_message_check",
      sql`char_length(${table.message}) <= 4000`,
    ),
    check(
      "business_enquiry_status_check",
      sql`${table.status} in ('new', 'contacted', 'won', 'lost', 'spam')`,
    ),
    check(
      "business_enquiry_status_reason_check",
      sql`${table.status} not in ('lost', 'spam') or ${table.statusReason} is not null`,
    ),
    check(
      "business_enquiry_fields_check",
      sql`char_length(${table.companyName}) between 1 and 600 and char_length(${table.contactName}) between 1 and 600 and char_length(${table.email}) between 3 and 254 and (${table.phone} is null or char_length(${table.phone}) between 7 and 20) and ${table.companyCountry} ~ '^[A-Z]{2}$' and char_length(${table.privacyNoticeVersion}) between 1 and 64`,
    ),
    index("business_enquiry_created_at_idx").on(table.createdAt.desc()),
    index("business_enquiry_status_idx").on(table.status),
  ],
);
