/**
 * Minimal row builders for the schema suites (spec 002 §10; TASK-019 … TASK-023).
 *
 * Each builder inserts the fewest columns its table's constraints allow and returns the id, so a
 * test reads as the property it checks rather than as a page of `INSERT`s. They run as whatever
 * role the transaction is in — normally the server's superuser, before `asApp()` narrows it.
 * Values are fixed and obviously fake: no real person, address or phone number appears here
 * (`CLAUDE.md`: no PII), and phone numbers are from reserved fiction ranges.
 */
import { randomBytes, randomUUID } from "node:crypto";

import type { Tx } from "./scratch-db.ts";

let counter = 0;
/** A short unique token for natural keys inside one database. */
export function unique(prefix: string): string {
  counter += 1;
  return `${prefix}${String(counter)}${randomUUID().slice(0, 6)}`;
}

/** The currencies and locales most tables need. Idempotent within a database. */
export async function base(tx: Tx): Promise<void> {
  await tx`INSERT INTO currency (code, minor_unit_exponent) VALUES ('EUR', 2), ('PLN', 2), ('GBP', 2)
           ON CONFLICT DO NOTHING`;
  await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English'), ('pl', 'pl-PL', 'Polski')
           ON CONFLICT DO NOTHING`;
}

export async function country(tx: Tx, iso2 = "PL"): Promise<string> {
  await base(tx);
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone)
    VALUES (${iso2}, 'PLN', 800, 'Europe/Warsaw')
    ON CONFLICT (iso2) DO UPDATE SET iso2 = EXCLUDED.iso2
    RETURNING id`;
  return row?.id ?? "";
}

export async function customer(tx: Tx, userId?: string): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised, user_id)
    VALUES (${`${unique("buyer")}@example.test`}, ${userId ?? null})
    RETURNING id`;
  return row?.id ?? "";
}

export async function recipient(tx: Tx, customerId: string): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO recipient (customer_id, full_name, phone_e164)
    VALUES (${customerId}, 'Test Recipient', '+48500000000')
    RETURNING id`;
  return row?.id ?? "";
}

export type PartnerStatus =
  "demo" | "onboarding" | "active" | "paused" | "offboarded";

export async function partner(
  tx: Tx,
  countryId: string,
  status: PartnerStatus = "demo",
): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO fulfillment_partner (code, legal_name, city_label, country_id, status,
                                     contact_email, payout_currency_code, capacity_per_day)
    VALUES (${unique("florist-")}, 'Test Florist', 'Warszawa', ${countryId}, ${status},
            'florist@example.test', 'PLN', 15)
    RETURNING id`;
  return row?.id ?? "";
}

/**
 * A current signed agreement for `partnerId` (spec 030b §14.3; TASK-442), so the activation gate
 * (`partner_activation_requires_agreement`) lets the florist go `active`. Its uploader is a fresh
 * fake user; the object key is never fetched.
 */
export async function agreement(tx: Tx, partnerId: string): Promise<string> {
  const uploader = randomUUID();
  await tx`INSERT INTO users (id, email) VALUES (${uploader}, ${`${unique("admin")}@example.test`})`;
  await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English') ON CONFLICT DO NOTHING`;
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO partner_contract (partner_id, doc_kind, version_no, template_version, language_code,
                                  signed_on, effective_on, bucket, object_key, bytes, page_count,
                                  checksum_sha256, uploaded_by)
    VALUES (${partnerId}, 'agreement', 1, 'pa-test-1', 'en', '2026-10-01', '2026-10-01',
            'fo-private-test', ${`originals/contract/${randomUUID()}`}, 1000, 1, ${"0".repeat(64)},
            ${uploader})
    RETURNING id`;
  return row?.id ?? "";
}

export interface AssetOptions {
  readonly kind?: "product" | "delivery_proof" | "brand" | "partner";
  readonly visibility?: "public" | "private";
  readonly exifStripped?: boolean;
}

export async function mediaAsset(
  tx: Tx,
  options: AssetOptions = {},
): Promise<string> {
  const id = randomUUID();
  const kind = options.kind ?? "delivery_proof";
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO media_asset (id, kind, bucket, object_key, mime, width, height, bytes,
                             checksum_sha256, visibility, source, depicts, exif_stripped)
    VALUES (${id}, ${kind}, 'fo-media-test', ${`${kind.replace("_", "-")}/${id}/original`},
            'image/jpeg', 1200, 1500, 48213, ${"a".repeat(64)},
            ${options.visibility ?? "private"},
            ${kind === "product" ? "photo" : "partner"},
            ${kind === "delivery_proof" ? "delivery" : "product"},
            ${options.exifStripped ?? true})
    RETURNING id`;
  return row?.id ?? "";
}

/**
 * A public product photo approved the way `attest()` approves one (`0023`): the attestation row
 * first, then the review columns under the transaction-local switch, which is reset after.
 */
export async function approvedProductPhoto(tx: Tx): Promise<string> {
  const checksum = randomBytes(32).toString("hex");
  await tx`
    INSERT INTO review_attestation (subject_kind, subject_ref, value_hash, decision,
                                    attester_name, channel)
    VALUES ('media_asset', ${checksum}, ${checksum}, 'approved', 'integration test', 'import')`;
  await tx`SELECT set_config('app.allow_review_write', 'on', true)`;
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO media_asset (kind, bucket, object_key, mime, width, height, bytes,
                             checksum_sha256, visibility, source, review_state, depicts,
                             reviewed_by, reviewed_at)
    VALUES ('product', 'fo-media', ${`it/${randomUUID()}.jpg`}, 'image/jpeg', 800, 800, 1000,
            ${checksum}, 'public', 'photo', 'approved', 'product', 'integration test', now())
    RETURNING id`;
  await tx`SELECT set_config('app.allow_review_write', '', true)`;
  return row?.id ?? "";
}

/** An order's parents: a country, a buyer and a recipient. */
export async function orderParents(
  tx: Tx,
  userId?: string,
): Promise<{ countryId: string; customerId: string; recipientId: string }> {
  const countryId = await country(tx);
  const customerId = await customer(tx, userId);
  const recipientId = await recipient(tx, customerId);
  return { countryId, customerId, recipientId };
}

/**
 * The columns a `partner_application` row needs since `0022_florists_v0` (spec 011 §5.1;
 * TASK-211), as a SQL fragment's values. Fictional applicant, reserved phone range.
 */
export const APPLICATION_REQUIRED = {
  contact_name: "Test Applicant",
  contact_email: "applicant@example.test",
  contact_phone: "+48 500 000 000",
  privacy_notice_version: "2026-10-04",
} as const;

export interface ApplicationOptions {
  readonly countryId: string;
  readonly languageCode?: string;
  readonly businessName?: string;
  readonly status?: "new" | "contacted" | "rejected" | "converted";
  readonly convertedPartnerId?: string | null;
  /** How long ago the row last changed, in days (sets `updated_at`). */
  readonly changedDaysAgo?: number;
}

/** One valid florist application; returns its id. `updated_at` is set at insert (no trigger). */
export async function application(
  tx: Tx,
  options: ApplicationOptions,
): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO partner_application (business_name, city, country_id, language_code,
                                     contact_name, contact_email, contact_phone,
                                     privacy_notice_version, status, converted_partner_id,
                                     created_at, updated_at)
    VALUES (${options.businessName ?? unique("Kwiaty ")}, 'Warszawa', ${options.countryId},
            ${options.languageCode ?? "pl"}, ${APPLICATION_REQUIRED.contact_name},
            ${APPLICATION_REQUIRED.contact_email}, ${APPLICATION_REQUIRED.contact_phone},
            ${APPLICATION_REQUIRED.privacy_notice_version}, ${options.status ?? "new"},
            ${options.convertedPartnerId ?? null},
            now() - make_interval(days => ${options.changedDaysAgo ?? 0}),
            now() - make_interval(days => ${options.changedDaysAgo ?? 0}))
    RETURNING id`;
  return row?.id ?? "";
}
