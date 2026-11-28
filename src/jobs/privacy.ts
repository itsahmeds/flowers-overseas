/**
 * The privacy jobs (spec 018 §5.2 "Erasure semantics", "Export", "Other jobs", the `privacy`
 * outbox row; §14 A-founder-2026-10-22 C.9; AC-29, AC-30, AC-31, AC-59, AC-60; TASK-345).
 *
 *  - `privacy.export {requestId}`: builds `PrivacyExportV1`, stores it privately at
 *    `exports/{requestId}.json`, records the 7-day expiry and sends T17 with the signed `export`
 *    link. The object is deleted at expiry by `retention.sweep` (`privacy_export`).
 *  - `privacy.erase {requestId}`: `eraseCustomer`, or `waiting_open_orders` while any of the
 *    buyer's orders is outside Settled.
 *  - `privacy.resume {}` (hourly, from the minute tick): every erasure that was waiting runs again,
 *    and completes once the buyer has no open order left. **Declared deviation from §5.2's outbox
 *    row** (`privacy` on the arrows into Settled): spec 022a AC-5 holds that `order.closed` writes
 *    no outbox row, so the resume scans instead; an hour's delay is far inside the one-month
 *    deadline. Escalated in the brief.
 *  - `privacy.sla_check {}` (daily): one alert per open request due within 5 days.
 *
 * Erasure keeps only what the law requires: `order`, `payment`, `refund`, `invoice` (and its PDF),
 * `consent_log` and `privacy_request`. Saved recipients and reminders are deleted; the sign-in
 * user, its links and sessions are deleted; a customer with no order is deleted, one with orders
 * is pseudonymised with every snapshot, recipient, review text and delivery photo of theirs. No
 * order status changes here. Logs carry ids and counts only.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { LocaleCode } from "../config/locales";
import { isLocaleCode } from "../config/locales";
import { logger } from "../lib/logger";
import type { Storage } from "../lib/storage";
import {
  type AccountExecutor,
  type AccountRunner,
  buildPrivacyExport,
  EXPORT_LINK_MS,
  exportLinkToken,
  SETTLED_STATUSES,
  SLA_ALERT_DAYS,
} from "../modules/customers";
import type { Mailer } from "../modules/notifications";
import { renderPrivacyExportReadyEmail } from "../modules/notifications/emails";
import type { RawRow } from "../modules/orders";
import { redactForCustomer, reviewTags } from "../modules/reviews";
import {
  DISPUTE_OPEN_STATUSES,
  initialsOf,
  pseudonymiseBuyerSnapshot,
  pseudonymiseRecipientSnapshot,
  redactedEmail,
} from "./retention";

/** The private bucket the export is written to, and where delivery photos are deleted. */
export interface PrivateStore {
  readonly storage: Storage;
  readonly bucket: string;
}

export type ErasureOutcome = "completed" | "waiting_open_orders";

export interface ErasureResult {
  readonly outcome: ErasureOutcome;
  /** Delivery photos left because no store was given (counted, never silent). */
  readonly photosKept: number;
  /** Cache tags of the reviews whose text and name were removed. */
  readonly reviewTags: readonly string[];
}

function ts(date: Date): ReturnType<typeof sql> {
  return sql`${date.toISOString()}::timestamptz`;
}

const SETTLED_LIST = sql.join(
  SETTLED_STATUSES.map((status) => sql`${status}`),
  sql`, `,
);
const DISPUTE_LIST = sql.join(
  DISPUTE_OPEN_STATUSES.map((status) => sql`${status}`),
  sql`, `,
);

const CountSchema = z.object({ count: z.coerce.number().int() });

async function count(db: AccountExecutor, query: ReturnType<typeof sql>) {
  const [row] = await db.execute(query);
  return CountSchema.parse(row).count;
}

/** Live and test orders of the buyer outside Settled: an erasure waits for them (§5.2). */
export async function openOrderCount(
  db: AccountExecutor,
  customerId: string,
): Promise<number> {
  return count(
    db,
    sql`SELECT count(*)::int AS count FROM public."order"
        WHERE customer_id = ${customerId}::uuid AND mode <> 'demo'
          AND status NOT IN (${SETTLED_LIST})`,
  );
}

const CustomerSchema = z.object({
  email_normalised: z.string(),
  user_id: z.uuid().nullable(),
});

/** The sign-in user goes with the buyer, unless it is also staff or a florist member. */
async function deleteBuyerUser(
  db: AccountExecutor,
  userId: string,
): Promise<void> {
  await db.execute(sql`
    DELETE FROM public.users u WHERE u.id = ${userId}::uuid
      AND NOT EXISTS (SELECT 1 FROM public.user_role r WHERE r.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM public.partner_member m WHERE m.user_id = u.id)`);
  await db.execute(sql`
    UPDATE public.customer SET user_id = NULL WHERE user_id = ${userId}::uuid`);
}

/** A customer no order references: the row and everything only it pointed at. */
async function deleteCustomer(
  db: AccountExecutor,
  customerId: string,
): Promise<void> {
  const id = sql`${customerId}::uuid`;
  await db.execute(sql`DELETE FROM public.address WHERE customer_id = ${id}`);
  await db.execute(sql`
    DELETE FROM public.recipient_address
    WHERE recipient_id IN (SELECT r.id FROM public.recipient r WHERE r.customer_id = ${id})`);
  await db.execute(
    sql`UPDATE public.recipient SET linked_customer_id = NULL WHERE linked_customer_id = ${id}`,
  );
  await db.execute(sql`DELETE FROM public.recipient WHERE customer_id = ${id}`);
  await db.execute(sql`DELETE FROM public.customer WHERE id = ${id}`);
}

const SnapshotRowSchema = z.object({
  id: z.uuid(),
  buyer: z.record(z.string(), z.unknown()),
  recipient: z.record(z.string(), z.unknown()),
});
const RecipientRowSchema = z.object({ id: z.uuid(), full_name: z.string() });
const PhotoRowSchema = z.object({
  id: z.uuid(),
  asset_id: z.uuid(),
  bucket: z.string(),
  object_key: z.string(),
  variant_keys: z.array(z.string()).nullable(),
});

/** Every order snapshot of the buyer: name initialised, street, phone, postcode and email gone. */
async function pseudonymiseOrders(
  db: AccountExecutor,
  customerId: string,
  now: Date,
): Promise<void> {
  const orders = (
    await db.execute(sql`
      SELECT id, buyer_snapshot AS buyer, recipient_snapshot AS recipient FROM public."order"
      WHERE customer_id = ${customerId}::uuid ORDER BY id`)
  ).map((row) => SnapshotRowSchema.parse(row));
  for (const order of orders) {
    const buyer = pseudonymiseBuyerSnapshot(order.buyer, now);
    const recipient = pseudonymiseRecipientSnapshot(order.recipient, now);
    await db.execute(sql`
      UPDATE public."order"
      SET buyer_snapshot = ${JSON.stringify(buyer)}::text::jsonb,
          recipient_snapshot = ${JSON.stringify(recipient)}::text::jsonb
      WHERE id = ${order.id}::uuid`);
  }
}

/** The recipients the buyer entered: initials, no phone, no street, postcode or note. */
async function pseudonymiseRecipients(
  db: AccountExecutor,
  customerId: string,
  now: Date,
): Promise<void> {
  const recipients = (
    await db.execute(sql`
      SELECT id, full_name FROM public.recipient
      WHERE customer_id = ${customerId}::uuid ORDER BY id`)
  ).map((row) => RecipientRowSchema.parse(row));
  for (const recipient of recipients) {
    await db.execute(sql`
      UPDATE public.recipient
      SET full_name = ${initialsOf(recipient.full_name)}, phone_e164 = NULL,
          contact_redacted = true, contact_redacted_at = COALESCE(contact_redacted_at, ${ts(now)})
      WHERE id = ${recipient.id}::uuid`);
  }
  await db.execute(sql`
    UPDATE public.recipient_address SET lines = '{}'::text[], postal_code = NULL,
                                        delivery_note = NULL
    WHERE recipient_id IN (SELECT id FROM public.recipient
                           WHERE customer_id = ${customerId}::uuid)`);
}

/**
 * The buyer's delivery photos, objects first, except on an order with a dispute open (Art.
 * 17(3)(e), §13 Q8). Without a store nothing is deleted and the count says so.
 */
async function deletePhotos(
  db: AccountExecutor,
  customerId: string,
  store: PrivateStore | undefined,
): Promise<number> {
  const photos = (
    await db.execute(sql`
      SELECT p.id, a.id AS asset_id, a.bucket, a.object_key,
             (SELECT array_agg(v.object_key ORDER BY v.object_key)
                FROM public.media_variant v WHERE v.media_asset_id = a.id) AS variant_keys
      FROM public.delivery_proof p
      JOIN public.media_asset a ON a.id = p.media_asset_id
      JOIN public."order" o ON o.id = p.order_id
      WHERE o.customer_id = ${customerId}::uuid AND o.status NOT IN (${DISPUTE_LIST})
      ORDER BY p.id`)
  ).map((row) => PhotoRowSchema.parse(row));
  if (store === undefined) return photos.length;
  for (const photo of photos) {
    for (const key of photo.variant_keys ?? []) {
      await store.storage.delete({ bucket: photo.bucket, objectKey: key });
    }
    await store.storage.delete({
      bucket: photo.bucket,
      objectKey: photo.object_key,
    });
    await db.execute(
      sql`DELETE FROM public.delivery_proof WHERE id = ${photo.id}::uuid`,
    );
    await db.execute(
      sql`DELETE FROM public.media_asset WHERE id = ${photo.asset_id}::uuid`,
    );
  }
  return 0;
}

/** The buyer row kept for the invoices: no name, phone, address, preference or consent. */
async function pseudonymiseCustomer(
  db: AccountExecutor,
  customerId: string,
  now: Date,
): Promise<void> {
  await db.execute(sql`
    UPDATE public.customer
    SET name = NULL, phone_e164 = NULL, email_normalised = ${redactedEmail(customerId)},
        marketing_consent = false, reminder_consent = false, reminder_unsubscribe_token = NULL,
        preferred_locale = NULL, preferred_currency = NULL, last_signed_in_at = NULL,
        redacted = true, redacted_at = ${ts(now)}
    WHERE id = ${customerId}::uuid`);
  await db.execute(sql`
    UPDATE public.address SET lines = '{}'::text[], postal_code = NULL
    WHERE customer_id = ${customerId}::uuid`);
}

/**
 * Spec 018 §5.2's erasure of one buyer, in the caller's `system` transaction. Waits (changing
 * nothing) while a live or test order is outside Settled.
 */
export async function eraseCustomer(
  db: AccountExecutor,
  customerId: string,
  now: Date,
  store?: PrivateStore,
): Promise<ErasureResult> {
  const id = z.uuid().parse(customerId);
  const [row] = await db.execute(sql`
    SELECT email_normalised, user_id FROM public.customer WHERE id = ${id}::uuid FOR UPDATE`);
  if (row === undefined) {
    return { outcome: "completed", photosKept: 0, reviewTags: [] };
  }
  if ((await openOrderCount(db, id)) > 0) {
    return { outcome: "waiting_open_orders", photosKept: 0, reviewTags: [] };
  }
  const customer = CustomerSchema.parse(row);
  const email = customer.email_normalised.toLowerCase();
  await db.execute(
    sql`DELETE FROM public.saved_recipient WHERE customer_id = ${id}::uuid`,
  );
  await db.execute(
    sql`DELETE FROM public.occasion_reminder WHERE customer_id = ${id}::uuid`,
  );
  if (customer.user_id !== null) await deleteBuyerUser(db, customer.user_id);
  await db.execute(
    sql`DELETE FROM public.verification_tokens WHERE lower(identifier) = ${email}`,
  );
  await db.execute(
    sql`DELETE FROM public.checkout_draft WHERE lower(buyer ->> 'email') = ${email}`,
  );
  // A purchase always holds its orders; counted too, so a customer is deleted only when nothing
  // of the accounting record points at them.
  const referenced = await count(
    db,
    sql`SELECT (SELECT count(*) FROM public."order" WHERE customer_id = ${id}::uuid)
             + (SELECT count(*) FROM public.purchase WHERE customer_id = ${id}::uuid) AS count`,
  );
  if (referenced === 0) {
    await deleteCustomer(db, id);
    return { outcome: "completed", photosKept: 0, reviewTags: [] };
  }
  await pseudonymiseOrders(db, id, now);
  await pseudonymiseRecipients(db, id, now);
  const photosKept = await deletePhotos(db, id, store);
  const redacted = await redactForCustomer(
    {
      execute: async (query) =>
        (await db.execute(query)) as unknown as readonly RawRow[],
    },
    id,
    now,
  );
  await pseudonymiseCustomer(db, id, now);
  return {
    outcome: "completed",
    photosKept,
    reviewTags: [...new Set(redacted.flatMap(reviewTags))],
  };
}

/* -------------------------------------------------------------------------- */
/* The jobs                                                                   */
/* -------------------------------------------------------------------------- */

export interface PrivacyJobDeps {
  /** The `system` database context. */
  readonly system: AccountRunner;
  readonly now: Date;
  readonly store?: PrivateStore;
  readonly mailer?: Mailer;
  /** The site origin for T17's link, without a trailing slash. */
  readonly origin?: string;
  readonly alert?: (
    alert: string,
    fields: Readonly<Record<string, string>>,
  ) => void;
  readonly onReviewsRedacted?: (tags: readonly string[]) => void;
}

const RequestSchema = z.object({
  id: z.uuid(),
  kind: z.enum(["export", "erase"]),
  customer_id: z.uuid().nullable(),
  status: z.string(),
});

const OPEN = sql`status IN ('received', 'verified', 'in_progress', 'waiting_open_orders')`;

async function openRequest(
  db: AccountExecutor,
  requestId: string,
  kind: "export" | "erase",
) {
  const [row] = await db.execute(sql`
    SELECT id, kind, customer_id, status FROM public.privacy_request
    WHERE id = ${z.uuid().parse(requestId)}::uuid AND kind = ${kind} AND ${OPEN}
    FOR UPDATE`);
  return row === undefined ? null : RequestSchema.parse(row);
}

async function finish(
  db: AccountExecutor,
  requestId: string,
  now: Date,
  status: "completed" | "waiting_open_orders" | "rejected",
  note?: string,
): Promise<void> {
  await db.execute(sql`
    UPDATE public.privacy_request
    SET status = ${status},
        completed_at = ${status === "completed" ? ts(now) : sql`NULL`},
        note = COALESCE(${note ?? null}, note)
    WHERE id = ${requestId}::uuid`);
}

/** One erasure request, in one `system` transaction. Idempotent: a closed request is skipped. */
export async function eraseInTransaction(
  db: AccountExecutor,
  requestId: string,
  deps: Omit<PrivacyJobDeps, "system">,
): Promise<ErasureOutcome | null> {
  const request = await openRequest(db, requestId, "erase");
  if (request === null) return null;
  if (request.customer_id === null) {
    await finish(db, request.id, deps.now, "completed");
    return "completed";
  }
  const result = await eraseCustomer(
    db,
    request.customer_id,
    deps.now,
    deps.store,
  );
  await finish(db, request.id, deps.now, result.outcome);
  if (result.reviewTags.length > 0) deps.onReviewsRedacted?.(result.reviewTags);
  logger.info(
    {
      job: "privacy.erase",
      request_id: request.id,
      outcome: result.outcome,
      photos_kept: result.photosKept,
    },
    "privacy.erase",
  );
  return result.outcome;
}

/** `privacy.erase {requestId}`. */
export async function runPrivacyErase(
  requestId: string,
  deps: PrivacyJobDeps,
): Promise<ErasureOutcome | null> {
  return deps.system((db) => eraseInTransaction(db, requestId, deps));
}

/**
 * `privacy.resume {}`: every erasure that was waiting runs again; one whose buyer has no open
 * order left completes. Returns how many completed.
 */
export async function resumeWaitingErasures(
  db: AccountExecutor,
  deps: Omit<PrivacyJobDeps, "system">,
): Promise<number> {
  const waiting = await db.execute(sql`
    SELECT id FROM public.privacy_request
    WHERE kind = 'erase' AND status = 'waiting_open_orders'
    ORDER BY received_at, id`);
  let completed = 0;
  for (const row of waiting) {
    const id = z.object({ id: z.uuid() }).parse(row).id;
    if ((await eraseInTransaction(db, id, deps)) === "completed") {
      completed += 1;
    }
  }
  return completed;
}

const ExportRowSchema = z.object({
  email_normalised: z.string(),
  preferred_locale: z.string().nullable(),
});

/** The language of T17: the buyer's own choice, else English. */
function exportLocale(preferred: string | null): LocaleCode {
  return preferred !== null && isLocaleCode(preferred) ? preferred : "en";
}

/** `exports/{requestId}.json` (§5.2 "Export"). */
export function exportObjectKey(requestId: string): string {
  return `exports/${z.uuid().parse(requestId)}.json`;
}

/**
 * `privacy.export {requestId}`: the file, its 7-day expiry, then T17, in one `system`
 * transaction, so a failed send leaves the request open and the job retries (the object is
 * overwritten, the email keyed by request).
 */
export async function runPrivacyExport(
  requestId: string,
  deps: PrivacyJobDeps,
): Promise<boolean> {
  const { store, mailer } = deps;
  if (store === undefined || mailer === undefined) {
    throw new Error("PRIVACY_EXPORT_UNCONFIGURED: no private store or mailer");
  }
  return deps.system(async (db) => {
    const request = await openRequest(db, requestId, "export");
    if (request === null) return false;
    if (request.customer_id === null) {
      await finish(db, request.id, deps.now, "rejected", "customer erased");
      return false;
    }
    const payload = await buildPrivacyExport(db, request.customer_id, deps.now);
    const objectKey = exportObjectKey(request.id);
    await store.storage.put({
      bucket: store.bucket,
      objectKey,
      body: new TextEncoder().encode(JSON.stringify(payload)),
      mime: "application/json",
    });
    const expiresAt = new Date(deps.now.getTime() + EXPORT_LINK_MS);
    await db.execute(sql`
      UPDATE public.privacy_request
      SET export_object_key = ${objectKey}, export_expires_at = ${ts(expiresAt)}
      WHERE id = ${request.id}::uuid`);
    await finish(db, request.id, deps.now, "completed");
    const [row] = await db.execute(sql`
      SELECT email_normalised, preferred_locale FROM public.customer
      WHERE id = ${request.customer_id}::uuid`);
    const customer = ExportRowSchema.parse(row);
    const locale = exportLocale(customer.preferred_locale);
    const t = encodeURIComponent(exportLinkToken(request.id, expiresAt));
    const email = renderPrivacyExportReadyEmail({
      locale,
      link: `${deps.origin ?? ""}/${locale}/account/privacy/export?t=${t}`,
      expiresAt,
    });
    await mailer.send({
      tag: "privacy_export_ready",
      to: customer.email_normalised,
      subject: email.subject,
      text: email.text,
      html: email.html,
      idempotencyKey: `privacy_export_ready:${request.id}`,
    });
    logger.info(
      { job: "privacy.export", request_id: request.id },
      "privacy.export",
    );
    return true;
  });
}

const DueRowSchema = z.object({ id: z.uuid(), due_at: z.coerce.date() });

/**
 * `privacy.sla_check {}`: the open requests due within 5 days of `now`, one alert each (AC-31).
 * Returns their ids.
 */
export async function runPrivacySlaCheck(
  deps: PrivacyJobDeps,
): Promise<string[]> {
  const horizon = new Date(deps.now.getTime() + SLA_ALERT_DAYS * 86_400_000);
  const rows = await deps.system((db) =>
    db.execute(sql`
      SELECT id, due_at FROM public.privacy_request
      WHERE status NOT IN ('completed', 'rejected') AND due_at <= ${ts(horizon)}
      ORDER BY due_at, id`),
  );
  const due = rows.map((row) => DueRowSchema.parse(row));
  for (const request of due) {
    deps.alert?.("privacy.sla_due", {
      request_id: request.id,
      due_at: request.due_at.toISOString(),
    });
  }
  return due.map((request) => request.id);
}

/* -------------------------------------------------------------------------- */
/* The sweep's inactive accounts (C.9, AC-60)                                 */
/* -------------------------------------------------------------------------- */

/**
 * Accounts whose last sign-in and latest order are both at or before `cutoff`, with reminder
 * consent off: each is closed with erasure semantics. An account with an open order waits.
 */
export async function closeInactiveAccounts(
  db: AccountExecutor,
  cutoff: Date,
  now: Date,
  options: {
    dryRun: boolean;
    store?: PrivateStore;
    onReviewsRedacted?: (tags: readonly string[]) => void;
  },
): Promise<{ closed: number; waiting: number }> {
  const candidates = (
    await db.execute(sql`
      SELECT c.id FROM public.customer c
      WHERE c.user_id IS NOT NULL AND NOT c.redacted AND NOT c.reminder_consent
        AND COALESCE(c.last_signed_in_at, c.created_at) <= ${ts(cutoff)}
        AND COALESCE((SELECT max(o.created_at) FROM public."order" o
                      WHERE o.customer_id = c.id), c.created_at) <= ${ts(cutoff)}
      ORDER BY c.id`)
  ).map((row) => z.object({ id: z.uuid() }).parse(row).id);
  let closed = 0;
  let waiting = 0;
  for (const id of candidates) {
    if ((await openOrderCount(db, id)) > 0) {
      waiting += 1;
      continue;
    }
    closed += 1;
    if (options.dryRun) continue;
    const result = await eraseCustomer(db, id, now, options.store);
    if (result.reviewTags.length > 0) {
      options.onReviewsRedacted?.(result.reviewTags);
    }
  }
  return { closed, waiting };
}
