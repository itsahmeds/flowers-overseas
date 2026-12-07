/**
 * The buyer's GDPR requests (spec 018 §5.1 `privacy_request`, §5.2 "Export", the privacy server
 * actions, §14 A-founder-2026-10-22 C.9; AC-29, AC-30, AC-31; TASK-345): what is recorded, what
 * the export holds, and the two signed links.
 *
 *  - A request row holds no address: `email_hash` is HMAC-SHA-256 hex of the normalised address
 *    under `SIGNED_LINK_SECRET`. `due_at` is one calendar month after `received_at`, in UTC, the
 *    way the migration's check computes it (Postgres clamps 31 January to the month's last day).
 *  - Erasure needs a session signed in less than 15 minutes ago: `sessions.created_at`, never the
 *    rolling `expires` (spec 002 §14 A8).
 *  - The guest's link is signed for the `privacy` purpose and lasts 24 hours; the export's link
 *    for `export`, 7 days. Each carries a row id, never an address.
 *  - The export (`PrivacyExportV1`) carries buyer projections only, never an internal status, a
 *    risk score or a fraud signal (§8).
 *
 * The erasure itself and the jobs are `src/jobs/privacy.ts`.
 */
import { createHmac } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { signedLinkSecret } from "@/lib/env.signed-link";
import { sign, type SignedLinkOptions, verify } from "@/lib/signed-link";

import type { AccountExecutor, AccountRunner } from "./buyer-account";
import { normaliseEmail } from "./writers";

/** How recent a sign-in erasure needs (spec 018 §5.2, AC-30). */
export const RECENT_SIGN_IN_MS = 15 * 60 * 1000;
/** How long the guest's verified link opens the choice (AC-31). */
export const PRIVACY_LINK_MS = 24 * 60 * 60 * 1000;
/** How long the export file and its link last (§5.2 "Export", AC-29). */
export const EXPORT_LINK_MS = 7 * 24 * 60 * 60 * 1000;
/** `privacy.sla_check` alerts for an open request due within this many days (AC-31). */
export const SLA_ALERT_DAYS = 5;
/** Guest privacy links per address per hour (the core's send counter, scope `privacy`). */
export const GUEST_PRIVACY_SEND_LIMIT = 3;

/**
 * Settled (spec 018 §5.2): `closed` and A6.4's terminal statuses. An erasure waits while any of
 * the buyer's orders is outside this set.
 */
export const SETTLED_STATUSES = [
  "closed",
  "chargeback_won",
  "chargeback_lost",
  "payment_failed",
  "abandoned",
  "cancelled",
  "cancelled_refunded",
] as const;

export const PrivacyKindSchema = z.enum(["export", "erase"]);
export type PrivacyKind = z.infer<typeof PrivacyKindSchema>;
export const PrivacyChannelSchema = z.enum(["account", "email_link", "admin"]);
export type PrivacyChannel = z.infer<typeof PrivacyChannelSchema>;
export const PrivacyStatusSchema = z.enum([
  "received",
  "verified",
  "in_progress",
  "waiting_open_orders",
  "completed",
  "rejected",
]);
export type PrivacyStatus = z.infer<typeof PrivacyStatusSchema>;

/** HMAC-SHA-256 hex of the normalised address: the only trace of it a request keeps. */
export function privacyEmailHash(
  email: string,
  secret: string = signedLinkSecret(process.env),
): string {
  return createHmac("sha256", secret)
    .update(normaliseEmail(email), "utf8")
    .digest("hex");
}

/** Whether a session created at `createdAt` was signed in less than 15 minutes before `now`. */
export function signedInRecently(createdAt: Date, now: Date): boolean {
  const age = now.getTime() - createdAt.getTime();
  return age >= 0 && age < RECENT_SIGN_IN_MS;
}

/** The `created_at` of a live session row, or `null` (AC-30: never `expires`). */
export async function sessionCreatedAt(
  db: AccountExecutor,
  sessionToken: string,
  now: Date,
): Promise<Date | null> {
  const [row] = await db.execute(sql`
    SELECT created_at FROM public.sessions
    WHERE session_token = ${sessionToken} AND expires > ${now.toISOString()}::timestamptz`);
  const parsed = z.object({ created_at: z.coerce.date() }).safeParse(row);
  return parsed.success ? parsed.data.created_at : null;
}

export const NewPrivacyRequestSchema = z
  .object({
    kind: PrivacyKindSchema,
    customerId: z.uuid(),
    emailHash: z.string().regex(/^[0-9a-f]{64}$/u),
    channel: PrivacyChannelSchema,
    now: z.date(),
  })
  .strict();
export type NewPrivacyRequest = z.infer<typeof NewPrivacyRequestSchema>;

const InsertedSchema = z.object({ id: z.uuid(), due_at: z.coerce.date() });

/**
 * Records one request as `verified` (the session or the signed link verified it), received now,
 * due one calendar month later in UTC. Runs in the `system` context.
 */
export async function recordPrivacyRequest(
  db: AccountExecutor,
  input: NewPrivacyRequest,
): Promise<{ id: string; dueAt: Date }> {
  const request = NewPrivacyRequestSchema.parse(input);
  const at = sql`${request.now.toISOString()}::timestamptz`;
  const [row] = await db.execute(sql`
    INSERT INTO public.privacy_request
      (kind, customer_id, email_hash, channel, status, received_at, verified_at, due_at)
    VALUES (${request.kind}, ${request.customerId}::uuid, ${request.emailHash},
            ${request.channel}, 'verified', ${at}, ${at},
            ((${at} AT TIME ZONE 'UTC') + interval '1 month') AT TIME ZONE 'UTC')
    RETURNING id, due_at`);
  const inserted = InsertedSchema.parse(row);
  return { id: inserted.id, dueAt: inserted.due_at };
}

export const PrivacyRequestRowSchema = z
  .object({
    id: z.uuid(),
    kind: PrivacyKindSchema,
    status: PrivacyStatusSchema,
    receivedAt: z.date(),
    dueAt: z.date(),
    completedAt: z.date().nullable(),
    exportExpiresAt: z.date().nullable(),
  })
  .strict();
export type PrivacyRequestRow = z.infer<typeof PrivacyRequestRowSchema>;

const HistoryRowSchema = z
  .object({
    id: z.uuid(),
    kind: PrivacyKindSchema,
    status: PrivacyStatusSchema,
    received_at: z.coerce.date(),
    due_at: z.coerce.date(),
    completed_at: z.coerce.date().nullable(),
    export_expires_at: z.coerce.date().nullable(),
  })
  .transform((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    receivedAt: row.received_at,
    dueAt: row.due_at,
    completedAt: row.completed_at,
    exportExpiresAt: row.export_expires_at,
  }));

/** The buyer's requests, newest first, under their `customer` context (RLS reads only theirs). */
export async function readPrivacyRequests(
  run: AccountRunner,
  customerId: string,
): Promise<PrivacyRequestRow[]> {
  const rows = await run((db) =>
    db.execute(sql`
      SELECT id, kind, status, received_at, due_at, completed_at, export_expires_at
      FROM public.privacy_request
      WHERE customer_id = ${customerId}::uuid
      ORDER BY received_at DESC, id`),
  );
  return rows.map((row) => HistoryRowSchema.parse(row));
}

/** The non-redacted customer of an address, for the guest link (AC-31), or `null`. */
export async function customerIdForEmail(
  db: AccountExecutor,
  email: string,
): Promise<string | null> {
  const [row] = await db.execute(sql`
    SELECT id FROM public.customer
    WHERE lower(email_normalised) = ${normaliseEmail(email)} AND NOT redacted
    LIMIT 1`);
  const parsed = z.object({ id: z.uuid() }).safeParse(row);
  return parsed.success ? parsed.data.id : null;
}

/** The address of a non-redacted customer, for the request's hash, or `null`. `system` context. */
export async function customerEmailOf(
  db: AccountExecutor,
  customerId: string,
): Promise<string | null> {
  const [row] = await db.execute(sql`
    SELECT email_normalised FROM public.customer
    WHERE id = ${z.uuid().parse(customerId)}::uuid AND NOT redacted`);
  const parsed = z.object({ email_normalised: z.string() }).safeParse(row);
  return parsed.success ? parsed.data.email_normalised : null;
}

/* -------------------------------------------------------------------------- */
/* The two signed links                                                       */
/* -------------------------------------------------------------------------- */

const PrivacyLinkPayload = z.object({ customerId: z.uuid() }).strict();
const ExportLinkPayload = z.object({ requestId: z.uuid() }).strict();
/** A token is base64url and one dot; anything else is refused before the MAC is computed. */
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{1,512}\.[A-Za-z0-9_-]{1,64}$/u;

/** T15's token: the guest's verified link to the export or erase choice, 24 hours. */
export function privacyLinkToken(
  customerId: string,
  now: Date,
  options?: SignedLinkOptions,
): string {
  const payload = PrivacyLinkPayload.parse({ customerId });
  return sign(
    "privacy",
    payload,
    new Date(now.getTime() + PRIVACY_LINK_MS),
    options,
  );
}

/** The customer a live `privacy` token names, or `null` for every failure alike. */
export function openPrivacyLink(
  token: string | null,
  options?: SignedLinkOptions,
): string | null {
  if (token === null || !TOKEN_SHAPE.test(token)) return null;
  const verified = verify("privacy", token, options);
  if (!verified.ok || verified.expiresAt === undefined) return null;
  const payload = PrivacyLinkPayload.safeParse(verified.payload);
  return payload.success ? payload.data.customerId : null;
}

/** T17's token: the export's download link, until the file's own expiry. */
export function exportLinkToken(
  requestId: string,
  expiresAt: Date,
  options?: SignedLinkOptions,
): string {
  return sign(
    "export",
    ExportLinkPayload.parse({ requestId }),
    expiresAt,
    options,
  );
}

/** The request a live `export` token names, or `null` for every failure alike. */
export function openExportLink(
  token: string | null,
  options?: SignedLinkOptions,
): string | null {
  if (token === null || !TOKEN_SHAPE.test(token)) return null;
  const verified = verify("export", token, options);
  if (!verified.ok || verified.expiresAt === undefined) return null;
  const payload = ExportLinkPayload.safeParse(verified.payload);
  return payload.success ? payload.data.requestId : null;
}

export interface GuestPrivacyDeps {
  /** The `system` database context. */
  readonly system: AccountRunner;
  readonly now: Date;
  /** The core's send counter (scope `privacy`); false when the address is over its limit. */
  readonly claim: (email: string) => Promise<boolean>;
  /** Sends T15 with the signed token to the address we hold. */
  readonly send: (email: string, token: string) => Promise<void>;
}

/**
 * The guest form's work (AC-31): T15 to an address we hold, nothing to any other, and the same
 * answer either way (the caller's one redirect). Over the send limit nothing is sent.
 */
export async function requestGuestPrivacy(
  entry: string,
  deps: GuestPrivacyDeps,
): Promise<void> {
  const parsed = z.email().max(254).safeParse(normaliseEmail(entry));
  if (!parsed.success) return;
  const customerId = await deps.system((db) =>
    customerIdForEmail(db, parsed.data),
  );
  if (customerId === null || !(await deps.claim(parsed.data))) return;
  await deps.send(parsed.data, privacyLinkToken(customerId, deps.now));
}

/**
 * The stored export a live `export` token opens (AC-29): its object key while the file lasts, else
 * `null` for every cause alike (forged, expired, swept, another kind). `system` context.
 */
export async function openExport(
  db: AccountExecutor,
  token: string | null,
  now: Date,
  options?: SignedLinkOptions,
): Promise<string | null> {
  const requestId = openExportLink(token, options);
  if (requestId === null) return null;
  const [row] = await db.execute(sql`
    SELECT export_object_key FROM public.privacy_request
    WHERE id = ${requestId}::uuid AND kind = 'export'
      AND export_expires_at > ${now.toISOString()}::timestamptz`);
  const parsed = z.object({ export_object_key: z.string() }).safeParse(row);
  return parsed.success ? parsed.data.export_object_key : null;
}

/* -------------------------------------------------------------------------- */
/* The export                                                                 */
/* -------------------------------------------------------------------------- */

const IsoDate = z.iso.datetime({ offset: true });

/** `PrivacyExportV1` (spec 018 §5.2 "Export", AC-29 as amended by §14 C.9). */
export const PrivacyExportV1 = z
  .object({
    schema: z.literal("privacy-export/v1"),
    generatedAt: IsoDate,
    customer: z
      .object({
        email: z.string(),
        name: z.string().nullable(),
        phone: z.string().nullable(),
        countryIso2: z.string().nullable(),
        createdAt: IsoDate,
        addresses: z.array(
          z
            .object({
              lines: z.array(z.string()),
              postalCode: z.string().nullable(),
              city: z.string(),
              countryIso2: z.string(),
            })
            .strict(),
        ),
      })
      .strict(),
    details: z
      .object({
        preferredLocale: z.string().nullable(),
        preferredCurrency: z.string().nullable(),
        marketingConsent: z.boolean(),
        reminderConsent: z.boolean(),
        lastSignedInAt: IsoDate.nullable(),
      })
      .strict(),
    orders: z.array(
      z
        .object({
          reference: z.string(),
          placedAt: IsoDate,
          deliveryDate: z.string(),
          status: z.enum([
            "placed",
            "confirmed",
            "being_made",
            "on_its_way",
            "delivered",
            "closed",
            "cancelled",
          ]),
          totalMinor: z.number().int(),
          currencyCode: z.string(),
          recipient: z.record(z.string(), z.unknown()),
        })
        .strict(),
    ),
    consents: z.array(
      z
        .object({
          choices: z.unknown(),
          policyVersion: z.number().int(),
          occurredAt: IsoDate,
        })
        .strict(),
    ),
    invoices: z.array(
      z
        .object({
          kind: z.enum(["invoice", "credit_note"]),
          number: z.string(),
          orderReference: z.string(),
          issuedAt: IsoDate,
          totalMinor: z.number().int(),
          currencyCode: z.string(),
        })
        .strict(),
    ),
    refunds: z.array(
      z
        .object({
          orderReference: z.string().nullable(),
          amountMinor: z.number().int(),
          currencyCode: z.string(),
          status: z.string(),
          succeededAt: IsoDate.nullable(),
        })
        .strict(),
    ),
    savedRecipients: z.array(
      z
        .object({
          fullName: z.string(),
          phone: z.string(),
          lines: z.array(z.string()),
          postalCode: z.string().nullable(),
          city: z.string(),
          countryIso2: z.string(),
          lastUsedAt: IsoDate,
        })
        .strict(),
    ),
    reminders: z.array(
      z
        .object({
          occasion: z.string(),
          day: z.number().int(),
          month: z.number().int(),
          leadDays: z.number().int(),
        })
        .strict(),
    ),
    privacyRequests: z.array(
      z
        .object({
          kind: PrivacyKindSchema,
          channel: PrivacyChannelSchema,
          status: PrivacyStatusSchema,
          receivedAt: IsoDate,
          dueAt: IsoDate,
          completedAt: IsoDate.nullable(),
        })
        .strict(),
    ),
    /** The account's Google and Apple links (§14 A-founder-2026-10-25a S.8, AC-72). */
    signInMethods: z.array(
      z
        .object({
          provider: z.string(),
          providerAccountId: z.string(),
          linkedAt: IsoDate,
        })
        .strict(),
    ),
    /**
     * The addresses the account added (S.4, AC-72), each with when it joined the account; `null`
     * for a link made before migration 0067 recorded it.
     */
    addedEmails: z.array(
      z.object({ email: z.string(), addedAt: IsoDate.nullable() }).strict(),
    ),
  })
  .strict();
export type PrivacyExportV1 = z.infer<typeof PrivacyExportV1>;

type Row = Readonly<Record<string, unknown>>;

/** A `bigint` money column, which the driver returns as text: integer minor units, never a float. */
const MinorUnits = z.coerce.number().int();

function iso(value: unknown): string {
  return new Date(value as string | Date).toISOString();
}

function isoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : iso(value);
}

/** A `date` column as `YYYY-MM-DD`, whichever way the driver returned it. */
function day(value: unknown): string {
  return typeof value === "string"
    ? value.slice(0, 10)
    : iso(value).slice(0, 10);
}

/** `uuid IN (...)` over a non-empty list of customer ids. */
function customerIdList(ids: readonly string[]): ReturnType<typeof sql> {
  return sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
}

/**
 * Everything we hold about `customerId`, as `PrivacyExportV1`. Runs in the `system` context. The
 * order status is the folded buyer projection read from `order_status` (spec 002 A6.4), never the
 * internal status; `with_florist` reads `confirmed`, as `buyerStep` folds it.
 *
 * For an account's primary the orders, invoices and refunds cover every non-redacted customer the
 * account added (S.4), with the same fields, as the account's order list does (AC-69); the other
 * sections stay the primary's own (C.4 as amended by S.4).
 */
export async function buildPrivacyExport(
  db: AccountExecutor,
  customerId: string,
  now: Date,
): Promise<PrivacyExportV1> {
  const id = z.uuid().parse(customerId);
  const [customer] = await db.execute(sql`
    SELECT c.email_normalised, c.name, c.phone_e164, c.country_iso2, c.created_at,
           c.preferred_locale, c.preferred_currency, c.marketing_consent, c.reminder_consent,
           c.last_signed_in_at,
           CASE WHEN lower(u.email) = lower(c.email_normalised) THEN u.id END AS account_id
    FROM public.customer c LEFT JOIN public.users u ON u.id = c.user_id
    WHERE c.id = ${id}::uuid`);
  if (customer === undefined) throw new RangeError("no such customer");
  // The account's own rows belong to its primary customer only (C.4 as amended by S.4).
  const accountId = z.uuid().nullable().parse(customer["account_id"]);
  const query = (statement: ReturnType<typeof sql>) => db.execute(statement);
  const added =
    accountId === null
      ? []
      : await query(sql`SELECT id, email_normalised, user_linked_at FROM public.customer
                        WHERE user_id = ${accountId}::uuid AND id <> ${id}::uuid AND NOT redacted
                        ORDER BY email_normalised, id`);
  const ownIds = customerIdList([
    id,
    ...added.map((row: Row) => z.uuid().parse(row["id"])),
  ]);
  const [
    addresses,
    orders,
    consents,
    invoices,
    refunds,
    saved,
    reminders,
    requests,
    links,
  ] = await Promise.all([
    query(sql`SELECT lines, postal_code, city, country_iso2 FROM public.address
                WHERE customer_id = ${id}::uuid ORDER BY created_at, id`),
    query(sql`SELECT order_reference(o.id) AS reference, o.created_at, o.delivery_date,
                       CASE s.buyer_projection WHEN 'with_florist' THEN 'confirmed'
                            ELSE s.buyer_projection END AS status,
                       o.buyer_total_minor, o.buyer_currency_code, o.recipient_snapshot
                FROM public."order" o JOIN public.order_status s ON s.key = o.status
                WHERE o.customer_id IN (${ownIds}) AND o.mode <> 'demo'
                ORDER BY o.created_at, o.id`),
    query(sql`SELECT choices, policy_version, occurred_at FROM public.consent_log
                WHERE subject_kind = 'customer' AND subject_ref = ${id}::uuid
                ORDER BY occurred_at, id`),
    query(sql`SELECT i.kind, i.number, order_reference(i.order_id) AS reference, i.issued_at,
                       i.total_minor, i.currency_code
                FROM public.invoice i JOIN public."order" o ON o.id = i.order_id
                WHERE o.customer_id IN (${ownIds}) ORDER BY i.issued_at, i.id`),
    query(sql`SELECT CASE WHEN r.order_id IS NULL THEN NULL
                            ELSE order_reference(r.order_id) END AS reference,
                       r.amount_minor, r.currency_code, r.status, r.succeeded_at
                FROM public.refund r
                WHERE r.order_id IN (SELECT id FROM public."order"
                                     WHERE customer_id IN (${ownIds}))
                   OR r.purchase_id IN (SELECT id FROM public.purchase
                                        WHERE customer_id IN (${ownIds}))
                ORDER BY r.created_at, r.id`),
    query(sql`SELECT sr.full_name, sr.phone_e164, sr.lines, sr.postal_code, sr.city,
                       c.iso2 AS country_iso2, sr.last_used_at
                FROM public.saved_recipient sr JOIN public.country c ON c.id = sr.country_id
                WHERE sr.customer_id = ${id}::uuid ORDER BY sr.created_at, sr.id`),
    query(sql`SELECT occasion_key, day, month, lead_days FROM public.occasion_reminder
                WHERE customer_id = ${id}::uuid ORDER BY month, day, id`),
    query(sql`SELECT kind, channel, status, received_at, due_at, completed_at
                FROM public.privacy_request
                WHERE customer_id = ${id}::uuid ORDER BY received_at, id`),
    accountId === null
      ? Promise.resolve([])
      : query(sql`SELECT provider, provider_account_id, linked_at FROM public.accounts
                  WHERE user_id = ${accountId}::uuid ORDER BY linked_at, provider`),
  ]);
  return PrivacyExportV1.parse({
    schema: "privacy-export/v1",
    generatedAt: now.toISOString(),
    customer: {
      email: customer["email_normalised"],
      name: customer["name"],
      phone: customer["phone_e164"],
      countryIso2: customer["country_iso2"],
      createdAt: iso(customer["created_at"]),
      addresses: addresses.map((row: Row) => ({
        lines: row["lines"],
        postalCode: row["postal_code"],
        city: row["city"],
        countryIso2: row["country_iso2"],
      })),
    },
    details: {
      preferredLocale: customer["preferred_locale"],
      preferredCurrency: customer["preferred_currency"],
      marketingConsent: customer["marketing_consent"],
      reminderConsent: customer["reminder_consent"],
      lastSignedInAt: isoOrNull(customer["last_signed_in_at"]),
    },
    orders: orders.map((row: Row) => ({
      reference: row["reference"],
      placedAt: iso(row["created_at"]),
      deliveryDate: day(row["delivery_date"]),
      status: row["status"],
      totalMinor: MinorUnits.parse(row["buyer_total_minor"]),
      currencyCode: row["buyer_currency_code"],
      recipient: row["recipient_snapshot"],
    })),
    consents: consents.map((row: Row) => ({
      choices: row["choices"],
      policyVersion: Number(row["policy_version"]),
      occurredAt: iso(row["occurred_at"]),
    })),
    invoices: invoices.map((row: Row) => ({
      kind: row["kind"],
      number: row["number"],
      orderReference: row["reference"],
      issuedAt: iso(row["issued_at"]),
      totalMinor: MinorUnits.parse(row["total_minor"]),
      currencyCode: row["currency_code"],
    })),
    refunds: refunds.map((row: Row) => ({
      orderReference: row["reference"],
      amountMinor: MinorUnits.parse(row["amount_minor"]),
      currencyCode: row["currency_code"],
      status: row["status"],
      succeededAt: isoOrNull(row["succeeded_at"]),
    })),
    savedRecipients: saved.map((row: Row) => ({
      fullName: row["full_name"],
      phone: row["phone_e164"],
      lines: row["lines"],
      postalCode: row["postal_code"],
      city: row["city"],
      countryIso2: row["country_iso2"],
      lastUsedAt: iso(row["last_used_at"]),
    })),
    reminders: reminders.map((row: Row) => ({
      occasion: row["occasion_key"],
      day: Number(row["day"]),
      month: Number(row["month"]),
      leadDays: Number(row["lead_days"]),
    })),
    privacyRequests: requests.map((row: Row) => ({
      kind: row["kind"],
      channel: row["channel"],
      status: row["status"],
      receivedAt: iso(row["received_at"]),
      dueAt: iso(row["due_at"]),
      completedAt: isoOrNull(row["completed_at"]),
    })),
    signInMethods: links.map((row: Row) => ({
      provider: row["provider"],
      providerAccountId: row["provider_account_id"],
      linkedAt: iso(row["linked_at"]),
    })),
    addedEmails: added.map((row: Row) => ({
      email: row["email_normalised"],
      addedAt: isoOrNull(row["user_linked_at"]),
    })),
  });
}
