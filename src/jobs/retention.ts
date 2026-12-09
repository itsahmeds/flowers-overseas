/**
 * `retention.sweep` (spec 002 §8 "Retention", AC-20, T-20; `plan/07` §1.2, §1.5, §10; TASK-025).
 *
 * Retention is implemented, not promised: the sweep reads every `retention_policy` row (`0009`)
 * and applies the one handler its `key` names, on an **injected clock**, so a changed period is a
 * data edit (§13 Q7: numbers may move, the mechanism does not) and a test can stand 91 days in the
 * future without waiting for it.
 *
 * What each key does (the cut-off is `now − retention_days`):
 *
 *  - `recipient_contact` (90 days after delivery, pseudonymise). Delivery is the first
 *    `order_event` whose `to_status` is `delivered`. Per order: `recipient_snapshot` becomes the
 *    recipient's initials and the allow-listed city-level keys (street, postcode, phone, delivery
 *    note and every unknown key dropped; §8 "name initialised, phone dropped, street dropped, city
 *    kept"). Per recipient, once **every** order of theirs qualifies: `full_name` → initials,
 *    `phone_e164` → null, `contact_redacted` set; their `recipient_address` rows lose `lines`,
 *    `postal_code` and `delivery_note` and keep city, country and zone. Skipped: a dispute-open
 *    order (`disputed`, `chargeback_open`), and a recipient who became a customer
 *    (`linked_customer_id` set) or is the buyer (`is_self`) — `plan/07` §1.2's "unless the
 *    recipient created an account or a dispute is open". The order, its lines, its events and its
 *    payment are never touched (the accounting obligation).
 *  - `delivery_photo` (2 years after upload, delete): the R2 objects (every variant, then the
 *    original) through the storage seam, then the `delivery_proof` row and its `media_asset`
 *    (variants cascade). Objects go first: a failure after them leaves a row whose objects are
 *    gone, which the next sweep finishes (deleting an absent object succeeds), never an object
 *    nothing points at. Dispute-open orders keep their photos (dispute evidence). With no storage
 *    supplied the policy deletes nothing and says so (`storage_unavailable`): the R2 adapter is
 *    spec 006's (TASK-082).
 *  - `buyer_personal` (3 years after the buyer's last order, pseudonymise): `customer.name` and
 *    `phone_e164` → null, `email_normalised` → a non-deliverable placeholder (frees the address,
 *    `customer_email_normalised_idx` is partial on `redacted = false`), `marketing_consent` off,
 *    `redacted` set; billing `address` rows lose `lines` and `postal_code`; each order's
 *    `buyer_snapshot` keeps initials and country; the buyer's reviews lose text and first name
 *    (`reviews.redactForCustomer`, spec 022a AC-29). Skipped: a buyer with a dispute-open order, and
 *    a buyer with an account (`user_id` set), whose erasure is account deletion (spec 018/019).
 *  - `fraud_signals` (12 months, delete): `webhook_inbox` rows received before the cut-off
 *    (§8: the 12-month row covers `webhook_inbox.raw`, which is `NOT NULL`, so the row goes).
 *  - `consent_records` (5 years after withdrawal, delete): a `consent_log` row is withdrawn when a
 *    later record for the same subject supersedes it; it is deleted once that later record is
 *    older than the cut-off. The latest record per subject is never deleted (it is the proof).
 *  - `partner_application` (365 days after its last change, delete; spec 011 §5.1, §13 Q9;
 *    TASK-211): florist applications whose `updated_at` is at or before the cut-off, **unless
 *    converted** (`status = 'converted'`: the applicant became a partner, and the row is the
 *    record of how). The only copy of this rule; spec 012's admin list uses it and keeps none.
 *  - `auth_session`, `auth_verification_token` (one day after `expires`, delete; spec 011 §8;
 *    TASK-211): `sessions` and `verification_tokens` rows of both sign-in surfaces whose `expires`
 *    is at or before the cut-off. A live session or an unexpired link is never touched. The only
 *    copy of the session rule (spec 012 keeps none).
 *  - `review_attestation` (3 years after the attester's `admin_profile.deactivated_at`,
 *    pseudonymise; spec 012b §8, AC-28): every ledger row of a deactivated signed-in attester has
 *    `attester_name` replaced by "Reviewer {n}", n the same for every row of that user — the n
 *    already on any of their rows, else one more than the highest n in the ledger, assigned in
 *    user-id order. Nothing else in the row changes: the ledger is append-only, and its trigger
 *    (`0023`) admits exactly this update, once per row, in this policy's session
 *    (`app.role = 'system'`, `app.retention_policy = 'review_attestation'`). Imported rows carry
 *    no user and are never selected.
 *  - `invoice_archive` (`keep`): nothing.
 *  - `checkout_draft_personal` (1 day after the draft's last activity, pseudonymise; spec 010
 *    §14 A-founder-2026-10-22 item 2 C, AC-35; TASK-207): `checkout_draft.buyer` and every
 *    line's `recipient` and `card` become null; the lines keep product, tier, destination, date
 *    and add-ons.
 *  - `checkout_draft` (30 days after the last activity, delete): the draft, and its lines by
 *    cascade. A placed line's order is untouched (the line points at it, not the reverse).
 *  - `demo_order_personal` (1 day after placement on the production seed, 7 on staging and PR
 *    environments, pseudonymise; spec 010 §5.1 A, AC-35): for orders with `mode` `demo` or
 *    `test`, both snapshots as the 90-day and 3-year rules leave them; a `recipient` whose every
 *    order is such an order, as `recipient_contact` leaves one; a `customer` with no account
 *    whose every order is such an order, as `buyer_personal` leaves one. The order, its lines,
 *    its events and its purchase are kept; a `live` order, and anyone with one, is never touched.
 *  - `demo_order` (30 days after placement, delete; spec 011 §5.1; TASK-567, the ruling on
 *    TASK-211's escalation): the photos and other assets of demo and test orders, objects first
 *    through the private store's storage seam, then their `delivery_proof` and `media_asset` rows
 *    (a substitution note keeps its text). The orders and their append-only events stay. Run only
 *    in a non-production environment (`options.environment`); in `production`, or with no
 *    environment given, it is `environment_refused` and reads nothing. With no private store it
 *    deletes nothing (`storage_unavailable`).
 *  - `audit_log` (3 years after the row was written, delete; spec 012 §5.1, §8 item 4, §13 Q5;
 *    TASK-221): `audit_log` rows whose `at` is at or before the cut-off **and** older than the
 *    period by the database's own clock. The table is append-only; its trigger (`0033`) admits
 *    exactly this DELETE in this policy's session (`app.role = 'system'`,
 *    `app.retention_policy = 'audit_log'`), and only of a row the database itself finds old
 *    enough, so an injected clock ahead of real time selects nothing younger.
 *  - `auth_email_send` (7 days after the send, delete; spec 012 §2.2, §8 item 1; TASK-221): the
 *    sign-in send log of both surfaces, whose rows hold a hashed address and a time.
 *  - `auth_pending_link` and `buyer_email_claim` (one day after `expires_at`, delete; spec 018 §14
 *    A-founder-2026-10-25a S.7; TASK-413): the pending provider links and add-email claims.
 *  - `basket_reminder_tokens` (60 days after the send, clear), `basket_reminder` (395 days,
 *    delete) and `email_suppression` (5 years after `updated_at`, delete): spec 034 §5.1 E, AC-27;
 *    TASK-449. `checkout_draft_personal` also clears the draft's reminder consent (AC-9).
 *  - `ops_alert` (12 months after the resolve, delete; spec 025 §5.1, AC-36; TASK-488): resolved
 *    alerts and their notifications. Open alerts are never swept.
 *  - `order_analytics_ga_ids` (60 days after placement, pseudonymise; spec 023 §5.1, AC-30;
 *    TASK-491): the GA client id and session id of an order become null, `ids_cleared_at` set.
 *  - `partner_contract` (3650 days, read as 10 calendar years, after the florist's `offboarded_at`,
 *    delete; spec 030b §14.3, AC-44; TASK-442): every contract of a florist offboarded at or before
 *    `now - 10 years`, the object first (the contract store, `contractStorage`), then the row. A
 *    florist that is not offboarded keeps every version. When an object delete fails, that
 *    florist's rows all stay (the versions link to each other) and the next sweep retries; each
 *    failure is one `audit_log` row (`partner_contract.purge_failed`, the attempt number), and the
 *    third raises `alert=partners.contract_purge_failed` once. With no contract store supplied the
 *    policy deletes nothing (`storage_unavailable`).
 *  - `risk_identity_email_card` (12 months), `risk_identity_recipient_address` (90 days),
 *    `risk_assessment` and `risk_review` (12 months; an open review and its assessment are never
 *    swept), `risk_blocklist` (12 months after the last match) and `risk_pause` (30 days after
 *    its end): spec 021 §5.1 A11 (c), AC-33; TASK-493.
 *  - `saved_recipient` (730 days after `last_used_at`, delete; spec 018 §14 A-founder-2026-10-22
 *    C.7.3, C.11, AC-55; TASK-352): a buyer's saved copy of a recipient that nobody used for two
 *    years. The order's own `recipient` keeps `recipient_contact`'s 90 days with no exemption.
 *    `occasion_reminder` is `keep`.
 *  - `buyer_account_inactive` (730 days, pseudonymise; spec 018 §14 C.9, AC-60; TASK-345): an
 *    account (a customer with a sign-in user) whose last sign-in and latest order are both at or
 *    before the cut-off, with reminder consent off, is closed with the erasure semantics of
 *    `eraseCustomer` (`./privacy.ts`). One with an order outside Settled is skipped until it settles.
 *  - `privacy_export` (spec 018 §5.1, AC-29; TASK-345): every export file whose
 *    `export_expires_at` has passed is deleted from the private bucket, then the row forgets the
 *    key. With no private store supplied nothing is deleted (`storage_unavailable`).
 *  - `privacy_request` (3 years after receipt, delete; spec 018 §5.1): closed requests only.
 *  - `business_enquiry` (365 days after `updated_at`, delete; spec 048 §2 "Retention").
 *  - `waitlist_unconfirmed` (7 days, delete), `waitlist_notified` (30 days after the launch email)
 *    and `waitlist_confirmed` (24 months after confirmation): spec 004 §14 A-founder-2026-10-24a
 *    item 3, AC-86; TASK-395. The 7-day rule also takes a row 7 days after its unsubscribe.
 *  - `subscription_recipient` (90 days after the later of a completed or cancelled plan's last
 *    delivery date and its cancellation) and `subscription_unpaid` (7 days after an unpaid plan
 *    expired), pseudonymise: spec 049 §5.1, AC-26; TASK-481. The plan's recipient snapshot and
 *    card; for an unpaid plan also its buyer snapshot.
 *  - `merchant_feed_check` (90 days after the run started, delete; spec 046 §5.1, AC-24;
 *    TASK-454): the Google feed parity runs, which hold public values only.
 *  - `catalogue_import_payload` (1 day after upload; spec 012b §14.9, AC-47; TASK-319): an upload's
 *    cell text becomes null and a `previewed` upload `expired`; the counts stay.
 *  - `search_query_daily` (90 days after `day`) and `search_day_total` (400 days after `day`),
 *    delete: spec 045 §2.10, AC-24; TASK-407. Site search's anonymised counts; the row of the
 *    cut-off's own UTC day is kept.
 *  A key with no handler here is reported `no_handler` and nothing is written for it.
 *
 * `dryRun` writes nothing — no row, no object — and reports the same counts, because every count
 * comes from the selection a real run would then act on.
 *
 * `audit_log` is append-only (`0009`): the sweep never edits `before`/`after` (a migration-owned
 * path, carried forward on the brief). It logs counts and policy keys only, never an id, a name
 * or a value (§8 "Logs and PII").
 */
import { sql, type SQL } from "drizzle-orm";

import type { DeploymentEnvironment } from "../lib/env.schema";
import type { Logger } from "../lib/logger";
import type { RawRow } from "../modules/orders";
import { redactForCustomer, reviewTags } from "../modules/reviews";
import type { Storage } from "../lib/storage";

/** Order statuses in which a dispute is open (`0007`'s `order_status`). */
export const DISPUTE_OPEN_STATUSES = ["disputed", "chargeback_open"] as const;

/** Snapshot keys that are city-level or coarser, kept for analytics (`plan/07` §1.2). */
export const RECIPIENT_SNAPSHOT_KEEP = [
  "city",
  "city_id",
  "cityId",
  "country",
  "country_id",
  "countryId",
  "country_iso2",
  "countryIso2",
] as const;

/** Buyer snapshot keys kept after the 3-year rule: the country (invoicing, analytics). */
export const BUYER_SNAPSHOT_KEEP = [
  "country",
  "country_iso2",
  "countryIso2",
] as const;

/** Snapshot keys that carry a person's name, replaced by its initials. */
const NAME_KEYS = ["name", "full_name", "fullName"] as const;

const DAY_MS = 86_400_000;

/**
 * A name reduced to its initials: the first character of each whitespace-separated word, each
 * followed by a dot — "Anna Maria Nowak" → "A. M. N.". Never empty (the name columns require a
 * non-blank value): a name with no word becomes "X.".
 */
export function initialsOf(name: string): string {
  const initials = name
    .normalize("NFC")
    .trim()
    .split(/\s+/u)
    .map((word) => Array.from(word)[0])
    .filter((first): first is string => first !== undefined && first !== "")
    .map((first) => `${first.toLocaleUpperCase()}.`);
  return initials.length === 0 ? "X." : initials.join(" ");
}

type Snapshot = Readonly<Record<string, unknown>>;

/** True when a snapshot already carries the sweep's marker. */
export function isRedactedSnapshot(snapshot: unknown): boolean {
  return (
    typeof snapshot === "object" &&
    snapshot !== null &&
    (snapshot as Snapshot)["redacted"] === true
  );
}

function pseudonymise(
  snapshot: Snapshot,
  keep: readonly string[],
  at: Date,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keep) {
    if (Object.hasOwn(snapshot, key)) out[key] = snapshot[key];
  }
  for (const key of NAME_KEYS) {
    const value = snapshot[key];
    if (typeof value === "string" && value.trim() !== "") {
      out[key] = initialsOf(value);
    }
  }
  out["redacted"] = true;
  out["redacted_at"] = at.toISOString();
  return out;
}

/**
 * The recipient snapshot after the 90-day rule: an allow-list, so a key nobody listed (a
 * street, a phone, a postcode, a note, a future field) is dropped rather than kept by default.
 */
export function pseudonymiseRecipientSnapshot(
  snapshot: Snapshot,
  at: Date,
): Record<string, unknown> {
  return pseudonymise(snapshot, RECIPIENT_SNAPSHOT_KEEP, at);
}

/** The buyer snapshot after the 3-year rule: initials and country only. */
export function pseudonymiseBuyerSnapshot(
  snapshot: Snapshot,
  at: Date,
): Record<string, unknown> {
  return pseudonymise(snapshot, BUYER_SNAPSHOT_KEEP, at);
}

/** The placeholder a pseudonymised buyer's email becomes: unique, valid shape, undeliverable. */
export function redactedEmail(customerId: string): string {
  return `redacted-${customerId}@redacted.invalid`;
}

/** One `retention_policy` row as the sweep reads it. */
export interface RetentionPolicyRow {
  readonly key: string;
  readonly retentionDays: number | null;
  readonly action: "delete" | "pseudonymise" | "keep";
}

export type PolicyStatus =
  | "applied"
  | "dry_run"
  | "environment_refused"
  | "kept"
  | "no_handler"
  | "storage_unavailable";

/** What one policy did (or, on a dry run, would do). Counts only. */
export interface PolicyOutcome {
  readonly key: string;
  readonly status: PolicyStatus;
  /** Rows (or objects) written, by what was written. Equal on a dry run and a real run. */
  readonly counts: Readonly<Record<string, number>>;
  /** Rows the rule would have reached but an exception kept, by reason. */
  readonly skipped: Readonly<Record<string, number>>;
}

export interface RetentionSweepResult {
  readonly dryRun: boolean;
  readonly now: string;
  readonly policies: readonly PolicyOutcome[];
}

export interface RetentionSweepOptions {
  /** The injected clock. */
  readonly now: Date;
  readonly dryRun: boolean;
  /** The R2 seam; absent until spec 006's adapter exists, and then photos are not deleted. */
  readonly storage?: Storage;
  /** Spec 030b's contract store (the private bucket); absent, contracts are not deleted. */
  readonly contractStorage?: Storage;
  /** The private bucket of spec 018's export files and delivery photos (TASK-345). */
  readonly privateStore?: {
    readonly storage: Storage;
    readonly bucket: string;
  };
  /** Raises a founder alert by name with ids only (`alert=partners.contract_purge_failed`). */
  readonly alert?: (
    alert: string,
    fields: Readonly<Record<string, string>>,
  ) => void;
  /**
   * Told the cache tags of every review the buyer redaction touched (spec 022a AC-30, §5.4;
   * TASK-372's carry-forward, fixed by TASK-373). The caller invalidates them once the sweep's
   * transaction has committed, so a public page never shows a redacted name for its hour.
   */
  readonly onReviewsRedacted?: (tags: readonly string[]) => void;
  /**
   * The deployment environment the sweep runs in (`appEnvironment()`). `demo_order` runs only in
   * a non-production one; absent, it is refused (TASK-567).
   */
  readonly environment?: DeploymentEnvironment;
  readonly log?: Logger;
}

/**
 * What the sweep runs its statements through: Drizzle's transaction handle from
 * `withSystemContext` in production (its `execute` resolves to the rows), or any runner that
 * renders a Drizzle `SQL` and returns its rows (the integration suite's).
 */
export interface RetentionDb {
  execute(query: SQL): Promise<unknown>;
}

interface PolicyContext {
  readonly db: RetentionDb;
  readonly now: Date;
  readonly cutoff: Date;
  /** The policy's `retention_days`, for a rule that reads it as calendar years. */
  readonly retentionDays?: number;
  readonly dryRun: boolean;
  readonly storage: Storage | undefined;
  readonly contractStorage?: Storage | undefined;
  readonly privateStore?: RetentionSweepOptions["privateStore"];
  readonly alert?: RetentionSweepOptions["alert"];
  readonly onReviewsRedacted?: RetentionSweepOptions["onReviewsRedacted"];
  readonly environment?: DeploymentEnvironment | undefined;
}

type PolicyHandler = (
  context: PolicyContext,
) => Promise<Omit<PolicyOutcome, "key">>;

type Row = Record<string, unknown>;

async function rows<T extends Row>(db: RetentionDb, query: SQL): Promise<T[]> {
  const result = await db.execute(query);
  return Array.from(result as unknown as Iterable<T>);
}

function ts(date: Date): SQL {
  return sql`${date.toISOString()}::timestamptz`;
}

const DISPUTE_LIST = sql.join(
  DISPUTE_OPEN_STATUSES.map((status) => sql`${status}`),
  sql`, `,
);

/** `o.id` has a delivery event at or before `cutoff`. */
function deliveredBy(cutoff: Date): SQL {
  return sql`EXISTS (
    SELECT 1 FROM public.order_event e
    WHERE e.order_id = o.id AND e.to_status = 'delivered' AND e.occurred_at <= ${ts(cutoff)})`;
}

function uuidArray(ids: readonly string[]): SQL {
  return sql`ARRAY[${sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  )}]::uuid[]`;
}

const recipientContact: PolicyHandler = async ({ db, now, cutoff, dryRun }) => {
  const candidates = await rows<{
    id: string;
    snapshot: Snapshot;
    dispute: boolean;
    customer: boolean;
  }>(
    db,
    sql`SELECT o.id, o.recipient_snapshot AS snapshot,
               o.status IN (${DISPUTE_LIST}) AS dispute,
               (r.linked_customer_id IS NOT NULL OR r.is_self) AS customer
        FROM public."order" o
        JOIN public.recipient r ON r.id = o.recipient_id
        WHERE ${deliveredBy(cutoff)}
          AND COALESCE(o.recipient_snapshot -> 'redacted', 'false'::jsonb) <> 'true'::jsonb
        ORDER BY o.id`,
  );
  const orders = candidates.filter((row) => !row.dispute && !row.customer);
  const recipients = await rows<{ id: string; full_name: string }>(
    db,
    sql`SELECT r.id, r.full_name FROM public.recipient r
        WHERE NOT r.contact_redacted
          AND r.linked_customer_id IS NULL AND NOT r.is_self
          AND EXISTS (SELECT 1 FROM public."order" o WHERE o.recipient_id = r.id)
          AND NOT EXISTS (
            SELECT 1 FROM public."order" o
            WHERE o.recipient_id = r.id
              AND (o.status IN (${DISPUTE_LIST}) OR NOT ${deliveredBy(cutoff)}))
        ORDER BY r.id`,
  );
  const recipientIds = recipients.map((row) => row.id);
  const addresses =
    recipientIds.length === 0
      ? []
      : await rows<{ id: string }>(
          db,
          sql`SELECT a.id FROM public.recipient_address a
              WHERE a.recipient_id = ANY(${uuidArray(recipientIds)})
              ORDER BY a.id`,
        );
  if (!dryRun) {
    for (const order of orders) {
      const next = pseudonymiseRecipientSnapshot(order.snapshot, now);
      await db.execute(
        sql`UPDATE public."order" SET recipient_snapshot = ${JSON.stringify(next)}::text::jsonb
            WHERE id = ${order.id}::uuid`,
      );
    }
    for (const recipient of recipients) {
      await db.execute(
        sql`UPDATE public.recipient
            SET full_name = ${initialsOf(recipient.full_name)}, phone_e164 = NULL,
                contact_redacted = true, contact_redacted_at = ${ts(now)}
            WHERE id = ${recipient.id}::uuid`,
      );
    }
    if (recipientIds.length > 0) {
      await db.execute(
        sql`UPDATE public.recipient_address
            SET lines = '{}'::text[], postal_code = NULL, delivery_note = NULL
            WHERE recipient_id = ANY(${uuidArray(recipientIds)})`,
      );
    }
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: {
      order_snapshots: orders.length,
      recipients: recipients.length,
      recipient_addresses: addresses.length,
    },
    skipped: {
      dispute_open: candidates.filter((row) => row.dispute).length,
      recipient_is_customer: candidates.filter(
        (row) => !row.dispute && row.customer,
      ).length,
    },
  };
};

const deliveryPhoto: PolicyHandler = async ({
  db,
  cutoff,
  dryRun,
  storage,
}) => {
  const photos = await rows<{
    id: string;
    asset_id: string;
    bucket: string;
    object_key: string;
    variant_keys: string[] | null;
    dispute: boolean;
  }>(
    db,
    sql`SELECT p.id, a.id AS asset_id, a.bucket, a.object_key,
               (SELECT array_agg(v.object_key ORDER BY v.object_key)
                  FROM public.media_variant v WHERE v.media_asset_id = a.id) AS variant_keys,
               o.status IN (${DISPUTE_LIST}) AS dispute
        FROM public.delivery_proof p
        JOIN public.media_asset a ON a.id = p.media_asset_id
        JOIN public."order" o ON o.id = p.order_id
        WHERE p.uploaded_at <= ${ts(cutoff)}
        ORDER BY p.id`,
  );
  const due = photos.filter((row) => !row.dispute);
  const objects = due.reduce(
    (total, row) => total + 1 + (row.variant_keys?.length ?? 0),
    0,
  );
  const skipped = { dispute_open: photos.length - due.length };
  if (storage === undefined) {
    return {
      status: "storage_unavailable",
      counts: { photos: 0, objects: 0 },
      skipped: { ...skipped, storage_unavailable: due.length },
    };
  }
  if (!dryRun) {
    for (const photo of due) {
      for (const key of photo.variant_keys ?? []) {
        await storage.delete({ bucket: photo.bucket, objectKey: key });
      }
      await storage.delete({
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
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { photos: due.length, objects },
    skipped,
  };
};

const buyerPersonal: PolicyHandler = async ({
  db,
  now,
  cutoff,
  dryRun,
  onReviewsRedacted,
}) => {
  const candidates = await rows<{
    id: string;
    dispute: boolean;
    account: boolean;
  }>(
    db,
    sql`SELECT c.id,
               EXISTS (SELECT 1 FROM public."order" o
                       WHERE o.customer_id = c.id AND o.status IN (${DISPUTE_LIST})) AS dispute,
               c.user_id IS NOT NULL AS account
        FROM public.customer c
        WHERE NOT c.redacted
          AND GREATEST(c.created_at,
                       COALESCE((SELECT max(o.created_at) FROM public."order" o
                                 WHERE o.customer_id = c.id), c.created_at)) <= ${ts(cutoff)}
        ORDER BY c.id`,
  );
  const customers = candidates.filter((row) => !row.dispute && !row.account);
  const ids = customers.map((row) => row.id);
  const addresses =
    ids.length === 0
      ? []
      : await rows<{ id: string }>(
          db,
          sql`SELECT id FROM public.address WHERE customer_id = ANY(${uuidArray(ids)}) ORDER BY id`,
        );
  const snapshots =
    ids.length === 0
      ? []
      : await rows<{ id: string; snapshot: Snapshot }>(
          db,
          sql`SELECT o.id, o.buyer_snapshot AS snapshot FROM public."order" o
              WHERE o.customer_id = ANY(${uuidArray(ids)})
                AND COALESCE(o.buyer_snapshot -> 'redacted', 'false'::jsonb) <> 'true'::jsonb
              ORDER BY o.id`,
        );
  if (!dryRun) {
    for (const id of ids) {
      await db.execute(
        sql`UPDATE public.customer
            SET name = NULL, phone_e164 = NULL, email_normalised = ${redactedEmail(id)},
                marketing_consent = false, redacted = true, redacted_at = ${ts(now)}
            WHERE id = ${id}::uuid`,
      );
      // Spec 022a §8 "Erasure", AC-29 (TASK-372): the buyer's reviews lose their text and first
      // name; each rating stays as an anonymous verified rating.
      const redacted = await redactForCustomer(
        {
          execute: async (query) =>
            (await db.execute(query)) as unknown as readonly RawRow[],
        },
        id,
        now,
      );
      if (redacted.length > 0) {
        onReviewsRedacted?.([...new Set(redacted.flatMap(reviewTags))]);
      }
    }
    if (ids.length > 0) {
      await db.execute(
        sql`UPDATE public.address SET lines = '{}'::text[], postal_code = NULL
            WHERE customer_id = ANY(${uuidArray(ids)})`,
      );
    }
    for (const order of snapshots) {
      const next = pseudonymiseBuyerSnapshot(order.snapshot, now);
      await db.execute(
        sql`UPDATE public."order" SET buyer_snapshot = ${JSON.stringify(next)}::text::jsonb
            WHERE id = ${order.id}::uuid`,
      );
    }
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: {
      customers: customers.length,
      addresses: addresses.length,
      buyer_snapshots: snapshots.length,
    },
    skipped: {
      dispute_open: candidates.filter((row) => row.dispute).length,
      account_holder: candidates.filter((row) => !row.dispute && row.account)
        .length,
    },
  };
};

const fraudSignals: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.webhook_inbox
        WHERE received_at <= ${ts(cutoff)}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`DELETE FROM public.webhook_inbox WHERE received_at <= ${ts(cutoff)}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { webhook_inbox: due[0]?.count ?? 0 },
    skipped: {},
  };
};

/** A consent record superseded by a later one for its subject, that later one before `cutoff`. */
function withdrawnBefore(cutoff: Date): SQL {
  return sql`EXISTS (
    SELECT 1 FROM public.consent_log n
    WHERE n.subject_kind = c.subject_kind
      AND COALESCE(n.subject_ref, n.anonymous_id) = COALESCE(c.subject_ref, c.anonymous_id)
      AND (n.occurred_at, n.id) > (c.occurred_at, c.id)
      AND n.occurred_at <= ${ts(cutoff)})`;
}

const consentRecords: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.consent_log c WHERE ${withdrawnBefore(cutoff)}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`DELETE FROM public.consent_log c WHERE ${withdrawnBefore(cutoff)}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { consent_log: due[0]?.count ?? 0 },
    skipped: {},
  };
};

/** The application status the 12-month rule never deletes: the applicant became a partner. */
const CONVERTED = "converted";

const partnerApplication: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ count: number; converted: number }>(
    db,
    sql`SELECT count(*) FILTER (WHERE status <> ${CONVERTED})::int AS count,
               count(*) FILTER (WHERE status = ${CONVERTED})::int AS converted
        FROM public.partner_application
        WHERE updated_at <= ${ts(cutoff)}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`DELETE FROM public.partner_application
          WHERE updated_at <= ${ts(cutoff)} AND status <> ${CONVERTED}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { partner_application: due[0]?.count ?? 0 },
    skipped: { converted: due[0]?.converted ?? 0 },
  };
};

/** Deletes the rows of an Auth.js table whose `expires` is at or before the cut-off. */
function expiredAuthRows(
  table: "sessions" | "verification_tokens",
): PolicyHandler {
  const target = sql.raw(`public.${table}`);
  return async ({ db, cutoff, dryRun }) => {
    const due = await rows<{ count: number }>(
      db,
      sql`SELECT count(*)::int AS count FROM ${target} WHERE expires <= ${ts(cutoff)}`,
    );
    if (!dryRun) {
      await db.execute(
        sql`DELETE FROM ${target} WHERE expires <= ${ts(cutoff)}`,
      );
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { [table]: due[0]?.count ?? 0 },
      skipped: {},
    };
  };
}

/**
 * `auth_pending_link` and `buyer_email_claim` (one day after `expires_at`, delete; spec 018 §14
 * A-founder-2026-10-25a S.7, AC-71; TASK-413): rows whose `expires_at` is at or before the
 * cut-off, so a row is kept until a full day past its expiry.
 */
function expiredLinkRows(
  table: "auth_pending_link" | "buyer_email_claim",
): PolicyHandler {
  const target = sql.raw(`public.${table}`);
  return async ({ db, cutoff, dryRun }) => {
    const due = await rows<{ count: number }>(
      db,
      sql`SELECT count(*)::int AS count FROM ${target} WHERE expires_at <= ${ts(cutoff)}`,
    );
    if (!dryRun) {
      await db.execute(
        sql`DELETE FROM ${target} WHERE expires_at <= ${ts(cutoff)}`,
      );
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { [table]: due[0]?.count ?? 0 },
      skipped: {},
    };
  };
}

/** The pseudonym the ledger's retention writes (spec 012b AC-28), as a Postgres regex. */
const PSEUDONYM = "^Reviewer [1-9][0-9]*$";

/** `Reviewer {n}` for the n-th pseudonymised attester. */
export function reviewerPseudonym(n: number): string {
  return `Reviewer ${String(n)}`;
}

const reviewAttestationNames: PolicyHandler = async ({
  db,
  cutoff,
  dryRun,
}) => {
  const due = await rows<{
    user_id: string;
    rows: number;
    existing: number | null;
  }>(
    db,
    sql`SELECT a.attester_user_id AS user_id, count(*)::int AS rows,
               (SELECT max(substring(b.attester_name FROM '^Reviewer ([0-9]+)$')::int)
                  FROM public.review_attestation b
                 WHERE b.attester_user_id = a.attester_user_id
                   AND b.attester_name ~ ${PSEUDONYM}) AS existing
        FROM public.review_attestation a
        JOIN public.admin_profile p ON p.user_id = a.attester_user_id
        WHERE p.deactivated_at IS NOT NULL AND p.deactivated_at <= ${ts(cutoff)}
          AND a.attester_name !~ ${PSEUDONYM}
        GROUP BY a.attester_user_id
        ORDER BY a.attester_user_id`,
  );
  const [highest] = await rows<{ n: number | null }>(
    db,
    sql`SELECT max(substring(attester_name FROM '^Reviewer ([0-9]+)$')::int) AS n
        FROM public.review_attestation WHERE attester_name ~ ${PSEUDONYM}`,
  );
  let next = (highest?.n ?? 0) + 1;
  if (!dryRun && due.length > 0) {
    await db.execute(
      sql`SELECT set_config('app.retention_policy', 'review_attestation', true)`,
    );
    for (const attester of due) {
      const n = attester.existing === null ? next++ : Number(attester.existing);
      await db.execute(
        sql`UPDATE public.review_attestation SET attester_name = ${reviewerPseudonym(n)}
            WHERE attester_user_id = ${attester.user_id}::uuid
              AND attester_name !~ ${PSEUDONYM}`,
      );
    }
    await db.execute(sql`SELECT set_config('app.retention_policy', '', true)`);
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: {
      attesters: due.length,
      review_attestation: due.reduce((total, row) => total + row.rows, 0),
    },
    skipped: {},
  };
};

/** The draft's last activity is at or before `cutoff`. */
function draftIdleSince(cutoff: Date): SQL {
  return sql`d.last_activity_at <= ${ts(cutoff)}`;
}

const checkoutDraftPersonal: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ drafts: number; lines: number }>(
    db,
    sql`SELECT
          (SELECT count(*)::int FROM public.checkout_draft d
            WHERE ${draftIdleSince(cutoff)}
              AND (d.buyer IS NOT NULL OR d.reminder_consent_at IS NOT NULL OR EXISTS (
                SELECT 1 FROM public.checkout_draft_line l
                 WHERE l.draft_id = d.id AND (l.recipient IS NOT NULL OR l.card IS NOT NULL)))) AS drafts,
          (SELECT count(*)::int FROM public.checkout_draft_line l
             JOIN public.checkout_draft d ON d.id = l.draft_id
            WHERE ${draftIdleSince(cutoff)}
              AND (l.recipient IS NOT NULL OR l.card IS NOT NULL)) AS lines`,
  );
  if (!dryRun) {
    await db.execute(
      sql`UPDATE public.checkout_draft_line l SET recipient = NULL, card = NULL
            FROM public.checkout_draft d
           WHERE d.id = l.draft_id AND ${draftIdleSince(cutoff)}
             AND (l.recipient IS NOT NULL OR l.card IS NOT NULL)`,
    );
    // Spec 034 §5.2 (AC-9): the consent belongs to an email the draft no longer holds, so it is
    // cleared with the buyer. Its `consent_log` proof is kept (`consent_records`).
    await db.execute(
      sql`UPDATE public.checkout_draft d
             SET buyer = NULL, reminder_consent_at = NULL, reminder_consent_version = NULL
           WHERE ${draftIdleSince(cutoff)}
             AND (d.buyer IS NOT NULL OR d.reminder_consent_at IS NOT NULL)`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: {
      drafts: due[0]?.drafts ?? 0,
      draft_lines: due[0]?.lines ?? 0,
    },
    skipped: {},
  };
};

const checkoutDraft: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ drafts: number; lines: number }>(
    db,
    sql`SELECT count(DISTINCT d.id)::int AS drafts, count(l.id)::int AS lines
          FROM public.checkout_draft d
          LEFT JOIN public.checkout_draft_line l ON l.draft_id = d.id
         WHERE ${draftIdleSince(cutoff)}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`DELETE FROM public.checkout_draft d WHERE ${draftIdleSince(cutoff)}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: {
      drafts: due[0]?.drafts ?? 0,
      draft_lines: due[0]?.lines ?? 0,
    },
    skipped: {},
  };
};

/** `o` is a demo or test order placed at or before `cutoff`. */
function demoPlacedBy(cutoff: Date): SQL {
  return sql`o.mode IN ('demo', 'test') AND o.created_at <= ${ts(cutoff)}`;
}

const demoOrderPersonal: PolicyHandler = async ({
  db,
  now,
  cutoff,
  dryRun,
}) => {
  const orders = await rows<{
    id: string;
    recipient: Snapshot;
    buyer: Snapshot;
  }>(
    db,
    sql`SELECT o.id, o.recipient_snapshot AS recipient, o.buyer_snapshot AS buyer
          FROM public."order" o
         WHERE ${demoPlacedBy(cutoff)}
           AND (COALESCE(o.recipient_snapshot -> 'redacted', 'false'::jsonb) <> 'true'::jsonb
             OR COALESCE(o.buyer_snapshot -> 'redacted', 'false'::jsonb) <> 'true'::jsonb)
         ORDER BY o.id`,
  );
  const recipients = await rows<{ id: string; full_name: string }>(
    db,
    sql`SELECT r.id, r.full_name FROM public.recipient r
         WHERE NOT r.contact_redacted
           AND EXISTS (SELECT 1 FROM public."order" o WHERE o.recipient_id = r.id)
           AND NOT EXISTS (SELECT 1 FROM public."order" o
                            WHERE o.recipient_id = r.id AND NOT (${demoPlacedBy(cutoff)}))
         ORDER BY r.id`,
  );
  const customers = await rows<{ id: string }>(
    db,
    sql`SELECT c.id FROM public.customer c
         WHERE NOT c.redacted AND c.user_id IS NULL
           AND EXISTS (SELECT 1 FROM public."order" o WHERE o.customer_id = c.id)
           AND NOT EXISTS (SELECT 1 FROM public."order" o
                            WHERE o.customer_id = c.id AND NOT (${demoPlacedBy(cutoff)}))
         ORDER BY c.id`,
  );
  const recipientIds = recipients.map((row) => row.id);
  const customerIds = customers.map((row) => row.id);
  if (!dryRun) {
    for (const order of orders) {
      const recipient = isRedactedSnapshot(order.recipient)
        ? order.recipient
        : pseudonymiseRecipientSnapshot(order.recipient, now);
      const buyer = isRedactedSnapshot(order.buyer)
        ? order.buyer
        : pseudonymiseBuyerSnapshot(order.buyer, now);
      await db.execute(
        sql`UPDATE public."order"
               SET recipient_snapshot = ${JSON.stringify(recipient)}::text::jsonb,
                   buyer_snapshot = ${JSON.stringify(buyer)}::text::jsonb
             WHERE id = ${order.id}::uuid`,
      );
    }
    for (const recipient of recipients) {
      await db.execute(
        sql`UPDATE public.recipient
               SET full_name = ${initialsOf(recipient.full_name)}, phone_e164 = NULL,
                   contact_redacted = true, contact_redacted_at = ${ts(now)}
             WHERE id = ${recipient.id}::uuid`,
      );
    }
    if (recipientIds.length > 0) {
      await db.execute(
        sql`UPDATE public.recipient_address
               SET lines = '{}'::text[], postal_code = NULL, delivery_note = NULL
             WHERE recipient_id = ANY(${uuidArray(recipientIds)})`,
      );
    }
    for (const id of customerIds) {
      await db.execute(
        sql`UPDATE public.customer
               SET name = NULL, phone_e164 = NULL, email_normalised = ${redactedEmail(id)},
                   marketing_consent = false, redacted = true, redacted_at = ${ts(now)}
             WHERE id = ${id}::uuid`,
      );
    }
    if (customerIds.length > 0) {
      await db.execute(
        sql`UPDATE public.address SET lines = '{}'::text[], postal_code = NULL
             WHERE customer_id = ANY(${uuidArray(customerIds)})`,
      );
    }
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: {
      order_snapshots: orders.length,
      recipients: recipients.length,
      customers: customers.length,
    },
    skipped: {},
  };
};

/**
 * The environments `demo_order` runs in: every one but `production` (spec 011 §5.1, "in
 * non-production databases"). Any other value, and an absent one, is refused (fail closed).
 */
export const DEMO_ORDER_ASSET_ENVIRONMENTS: readonly DeploymentEnvironment[] = [
  "development",
  "test",
  "preview",
  "staging",
];

/** `a` belongs to a demo or test order placed at or before `cutoff` (its photo or its note's). */
function demoOrderAsset(cutoff: Date): SQL {
  return sql`a.id IN (
      SELECT p.media_asset_id FROM public.delivery_proof p
        JOIN public."order" o ON o.id = p.order_id
       WHERE ${demoPlacedBy(cutoff)}
      UNION
      SELECT s.media_asset_id FROM public.substitution_note s
        JOIN public."order" o ON o.id = s.order_id
       WHERE s.media_asset_id IS NOT NULL AND ${demoPlacedBy(cutoff)})
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_proof p
        JOIN public."order" o ON o.id = p.order_id
       WHERE p.media_asset_id = a.id AND NOT (${demoPlacedBy(cutoff)}))
    AND NOT EXISTS (
      SELECT 1 FROM public.substitution_note s
        JOIN public."order" o ON o.id = s.order_id
       WHERE s.media_asset_id = a.id AND NOT (${demoPlacedBy(cutoff)}))`;
}

/**
 * `demo_order` (30 days after placement, delete; spec 011 §5.1; TASK-567 ruling): the assets of
 * demo and test orders. Every variant's object, then the original, through the storage seam;
 * then the `delivery_proof` row, the substitution note's photo reference and the `media_asset`
 * (variants cascade). The order, its lines and its `order_event` rows stay (the event log refuses
 * `DELETE`, `0008`). Refused outside `DEMO_ORDER_ASSET_ENVIRONMENTS`; an asset a newer or live
 * order also points at is never selected.
 */
const demoOrderAssets: PolicyHandler = async ({
  db,
  cutoff,
  dryRun,
  environment,
  privateStore,
}) => {
  if (
    environment === undefined ||
    !DEMO_ORDER_ASSET_ENVIRONMENTS.includes(environment)
  ) {
    return {
      status: "environment_refused",
      counts: { assets: 0, objects: 0 },
      skipped: {},
    };
  }
  const assets = await rows<{
    id: string;
    bucket: string;
    object_key: string;
    variant_keys: string[] | null;
  }>(
    db,
    sql`SELECT a.id, a.bucket, a.object_key,
               (SELECT array_agg(v.object_key ORDER BY v.object_key)
                  FROM public.media_variant v WHERE v.media_asset_id = a.id) AS variant_keys
          FROM public.media_asset a
         WHERE ${demoOrderAsset(cutoff)}
         ORDER BY a.id`,
  );
  if (privateStore === undefined) {
    return {
      status: "storage_unavailable",
      counts: { assets: 0, objects: 0 },
      skipped: { storage_unavailable: assets.length },
    };
  }
  if (!dryRun) {
    for (const asset of assets) {
      for (const key of [...(asset.variant_keys ?? []), asset.object_key]) {
        await privateStore.storage.delete({
          bucket: asset.bucket,
          objectKey: key,
        });
      }
      await db.execute(
        sql`DELETE FROM public.delivery_proof WHERE media_asset_id = ${asset.id}::uuid`,
      );
      await db.execute(
        sql`UPDATE public.substitution_note SET media_asset_id = NULL
             WHERE media_asset_id = ${asset.id}::uuid`,
      );
      await db.execute(
        sql`DELETE FROM public.media_asset WHERE id = ${asset.id}::uuid`,
      );
    }
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: {
      assets: assets.length,
      objects: assets.reduce(
        (total, asset) => total + 1 + (asset.variant_keys?.length ?? 0),
        0,
      ),
    },
    skipped: {},
  };
};

/**
 * `audit_log` rows due: written at or before `cutoff`, and older than the policy's period by the
 * database's clock too (the bound `0033`'s trigger enforces), so a test clock in the future never
 * selects a row the trigger would refuse.
 */
function auditLogDue(cutoff: Date): SQL {
  return sql`a.at <= ${ts(cutoff)}
    AND a.at <= (SELECT now() - make_interval(days => p.retention_days)
                   FROM public.retention_policy p WHERE p.key = 'audit_log')`;
}

const auditLog: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.audit_log a WHERE ${auditLogDue(cutoff)}`,
  );
  const count = due[0]?.count ?? 0;
  if (!dryRun && count > 0) {
    await db.execute(
      sql`SELECT set_config('app.retention_policy', 'audit_log', true)`,
    );
    await db.execute(
      sql`DELETE FROM public.audit_log a WHERE ${auditLogDue(cutoff)}`,
    );
    await db.execute(sql`SELECT set_config('app.retention_policy', '', true)`);
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { audit_log: count },
    skipped: {},
  };
};

const authEmailSend: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.auth_email_send
        WHERE sent_at <= ${ts(cutoff)}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`DELETE FROM public.auth_email_send WHERE sent_at <= ${ts(cutoff)}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { auth_email_send: due[0]?.count ?? 0 },
    skipped: {},
  };
};

/**
 * `ops_alert` (12 months after the resolve, delete; spec 025 §5.1 item 4, AC-36; TASK-488):
 * resolved alerts whose `resolved_at` is at or before the cut-off, with their notifications
 * (cascade). An open or acknowledged alert is never selected, whatever its age.
 */
const opsAlert: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.ops_alert
        WHERE status = 'resolved' AND resolved_at <= ${ts(cutoff)}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`DELETE FROM public.ops_alert WHERE status = 'resolved' AND resolved_at <= ${ts(cutoff)}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { ops_alert: due[0]?.count ?? 0 },
    skipped: {},
  };
};

/**
 * `basket_reminder_tokens` (60 days, pseudonymise; spec 034 §5.1 E, AC-27; TASK-449): a
 * reminder's two token hashes, `restore_expires_at` and `email_hmac` are cleared 60 days after
 * `sent_at`, or after `created_at` for a reminder never sent. The row itself stays for the metrics.
 */
const basketReminderTokens: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = sql`COALESCE(sent_at, created_at) <= ${ts(cutoff)}
    AND (restore_token_sha256 IS NOT NULL OR unsubscribe_token_sha256 IS NOT NULL
         OR email_hmac IS NOT NULL)`;
  const counted = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.basket_reminder WHERE ${due}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`UPDATE public.basket_reminder
             SET restore_token_sha256 = NULL, restore_expires_at = NULL,
                 unsubscribe_token_sha256 = NULL, email_hmac = NULL
           WHERE ${due}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { basket_reminder: counted[0]?.count ?? 0 },
    skipped: {},
  };
};

/**
 * `basket_reminder` (395 days, delete) and `email_suppression` (5 years after `updated_at`,
 * delete; spec 034 §5.1 E, AC-27; TASK-449). Deleting a reminder never touches its purchase.
 */
function basketReminderRows(
  table: "basket_reminder" | "email_suppression",
): PolicyHandler {
  const name = sql.raw(table);
  const column = sql.raw(
    table === "basket_reminder" ? "created_at" : "updated_at",
  );
  return async ({ db, cutoff, dryRun }) => {
    const due = sql`${column} <= ${ts(cutoff)}`;
    const counted = await rows<{ count: number }>(
      db,
      sql`SELECT count(*)::int AS count FROM public.${name} WHERE ${due}`,
    );
    if (!dryRun) {
      await db.execute(sql`DELETE FROM public.${name} WHERE ${due}`);
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { [table]: counted[0]?.count ?? 0 },
      skipped: {},
    };
  };
}

/**
 * Spec 030b §5.1, §13 Q11 (TASK-439): a florist's notes and contact log are deleted once the
 * florist has been offboarded for the policy's period (`offboarded_at` at or before `cutoff`).
 * A florist that is not offboarded keeps every row; the founder deletes notes by hand.
 */
function partnerCrmRows(
  table: "partner_note" | "partner_contact_log",
): PolicyHandler {
  const name = sql.raw(table);
  return async ({ db, cutoff, dryRun }) => {
    const due = sql`${name}.partner_id IN (
      SELECT p.id FROM public.fulfillment_partner p
      WHERE p.offboarded_at IS NOT NULL AND p.offboarded_at <= ${ts(cutoff)})`;
    const counted = await rows<{ count: number }>(
      db,
      sql`SELECT count(*)::int AS count FROM public.${name} WHERE ${due}`,
    );
    if (!dryRun) {
      await db.execute(sql`DELETE FROM public.${name} WHERE ${due}`);
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { [table]: counted[0]?.count ?? 0 },
      skipped: {},
    };
  };
}

/**
 * `order_analytics_ga_ids` (60 days after the row was written, pseudonymise; spec 023 §5.1 item 3,
 * §13 Q5, AC-30; TASK-491): `ga_client_id` and `ga_session_id` become null and `ids_cleared_at`
 * is set, on rows whose `created_at` is at or before the cut-off and that still hold an id. A
 * younger row is never touched; the consent snapshot and the transaction id stay.
 */
const orderAnalyticsGaIds: PolicyHandler = async ({
  db,
  now,
  cutoff,
  dryRun,
}) => {
  const due = sql`created_at <= ${ts(cutoff)}
    AND (ga_client_id IS NOT NULL OR ga_session_id IS NOT NULL)`;
  const counted = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.order_analytics WHERE ${due}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`UPDATE public.order_analytics
          SET ga_client_id = NULL, ga_session_id = NULL, ids_cleared_at = ${ts(now)}
          WHERE ${due}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { order_analytics: counted[0]?.count ?? 0 },
    skipped: {},
  };
};

/** Spec 030b §11: the alert of a contract object that could not be deleted three times. */
export const CONTRACT_PURGE_FAILED_ALERT = "partners.contract_purge_failed";
/** The `audit_log` action of one failed contract object delete. */
export const CONTRACT_PURGE_FAILED_ACTION = "partner_contract.purge_failed";
/** The failed attempt that raises the alert (once: the count passes it only one time). */
export const CONTRACT_PURGE_ALERT_ATTEMPT = 3;

/** `retention_days` as calendar years when it is a whole number of 365-day years. */
function retentionInterval(days: number): SQL {
  return days % 365 === 0
    ? sql`make_interval(years => ${days / 365})`
    : sql`make_interval(days => ${days})`;
}

/**
 * Spec 030b §14.3, AC-44 (TASK-442): a florist's contracts, 10 years after it was offboarded.
 * Objects first, per florist; a florist with a failed object delete keeps every row this sweep.
 */
const partnerContract: PolicyHandler = async ({
  db,
  now,
  cutoff,
  retentionDays,
  dryRun,
  contractStorage,
  alert,
}) => {
  const due = await rows<{
    id: string;
    partner_id: string;
    bucket: string;
    object_key: string;
  }>(
    db,
    sql`SELECT k.id, k.partner_id, k.bucket, k.object_key
        FROM public.partner_contract k
        JOIN public.fulfillment_partner p ON p.id = k.partner_id
        WHERE p.offboarded_at IS NOT NULL
          AND ${
            retentionDays === undefined
              ? ts(cutoff)
              : sql`${ts(now)} - ${retentionInterval(retentionDays)}`
          } >= p.offboarded_at
        ORDER BY k.partner_id, k.id`,
  );
  if (contractStorage === undefined) {
    return {
      status: "storage_unavailable",
      counts: { partner_contract: 0, objects: 0 },
      skipped: { storage_unavailable: due.length },
    };
  }
  if (dryRun) {
    return {
      status: "dry_run",
      counts: { partner_contract: due.length, objects: due.length },
      skipped: {},
    };
  }
  const failedPartners = new Set<string>();
  let objects = 0;
  for (const contract of due) {
    try {
      await contractStorage.delete({
        bucket: contract.bucket,
        objectKey: contract.object_key,
      });
      objects += 1;
    } catch {
      failedPartners.add(contract.partner_id);
      const [previous] = await rows<{ count: number }>(
        db,
        sql`SELECT count(*)::int AS count FROM public.audit_log
            WHERE action = ${CONTRACT_PURGE_FAILED_ACTION}
              AND entity_table = 'partner_contract' AND entity_id = ${contract.id}`,
      );
      const attempt = (previous?.count ?? 0) + 1;
      await db.execute(sql`
        INSERT INTO public.audit_log (actor_user_id, actor_label, action, entity_table, entity_id,
                                      before, after, request_id, channel)
        VALUES (NULL, 'system:retention.sweep', ${CONTRACT_PURGE_FAILED_ACTION},
                'partner_contract', ${contract.id}, NULL,
                jsonb_build_object('attempt', ${attempt}::int),
                'system:retention.sweep', 'system')`);
      if (attempt === CONTRACT_PURGE_ALERT_ATTEMPT) {
        alert?.(CONTRACT_PURGE_FAILED_ALERT, { contract_id: contract.id });
      }
    }
  }
  const deletable = due.filter((row) => !failedPartners.has(row.partner_id));
  if (deletable.length > 0) {
    await db.execute(
      sql`DELETE FROM public.partner_contract
          WHERE id = ANY(${uuidArray(deletable.map((row) => row.id))})`,
    );
  }
  return {
    status: "applied",
    counts: { partner_contract: deletable.length, objects },
    skipped: { object_delete_failed: due.length - deletable.length },
  };
};
/**
 * Spec 021 §5.1 A11 (c) (TASK-493): the risk tables. Identity rows by kind (email and card 12
 * months, recipient address 90 days, after `created_at`), assessments (their reviews cascade)
 * and decided reviews 12 months after `created_at` (an open review is never swept), blocklist
 * entries 12 months after `last_matched_at` (or `created_at` when never matched), pauses 30 days
 * after `ends_at`. Nothing in them is personal data; they hold keyed hashes and ids.
 */
function riskRows(
  table:
    | "risk_identity_email_card"
    | "risk_identity_recipient_address"
    | "risk_assessment"
    | "risk_review"
    | "risk_blocklist"
    | "risk_pause",
): PolicyHandler {
  const target = table.startsWith("risk_identity") ? "risk_identity" : table;
  const name = sql.raw(target);
  return async ({ db, cutoff, dryRun }) => {
    const at = ts(cutoff);
    const due =
      table === "risk_identity_email_card"
        ? sql`kind IN ('email', 'card') AND created_at <= ${at}`
        : table === "risk_identity_recipient_address"
          ? sql`kind = 'recipient_address' AND created_at <= ${at}`
          : table === "risk_review"
            ? sql`status <> 'open' AND created_at <= ${at}`
            : table === "risk_blocklist"
              ? sql`coalesce(last_matched_at, created_at) <= ${at}`
              : table === "risk_pause"
                ? sql`ends_at <= ${at}`
                : sql`created_at <= ${at}
                      AND NOT EXISTS (SELECT 1 FROM public.risk_review r
                                       WHERE r.assessment_id = risk_assessment.id
                                         AND r.status = 'open')`;
    const counted = await rows<{ count: number }>(
      db,
      sql`SELECT count(*)::int AS count FROM public.${name} WHERE ${due}`,
    );
    if (!dryRun) {
      await db.execute(sql`DELETE FROM public.${name} WHERE ${due}`);
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { [target]: counted[0]?.count ?? 0 },
      skipped: {},
    };
  };
}

/**
 * `saved_recipient` (730 days after `last_used_at`, delete; spec 018 §14 C.7.3, C.11, AC-55;
 * TASK-352). A delete, not a pseudonymisation: the row is the buyer's copy, and no order points
 * at it.
 */
const savedRecipients: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = sql`last_used_at <= ${ts(cutoff)}`;
  const counted = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.saved_recipient WHERE ${due}`,
  );
  if (!dryRun) {
    await db.execute(sql`DELETE FROM public.saved_recipient WHERE ${due}`);
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { saved_recipient: counted[0]?.count ?? 0 },
    skipped: {},
  };
};

/**
 * `buyer_account_inactive` (spec 018 §14 C.9, AC-60; TASK-345): inactive accounts closed with
 * erasure semantics. `./privacy.ts` is loaded when the policy runs, since it reads this file's
 * pseudonymisation helpers.
 */
const buyerAccountInactive: PolicyHandler = async ({
  db,
  now,
  cutoff,
  dryRun,
  privateStore,
  onReviewsRedacted,
}) => {
  const { closeInactiveAccounts } = await import("./privacy");
  const executor = {
    execute: async (query: SQL) =>
      Array.from((await db.execute(query)) as Iterable<Row>),
  };
  const result = await closeInactiveAccounts(executor, cutoff, now, {
    dryRun,
    ...(privateStore === undefined ? {} : { store: privateStore }),
    ...(onReviewsRedacted === undefined ? {} : { onReviewsRedacted }),
  });
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { accounts_closed: result.closed },
    skipped: { open_orders: result.waiting },
  };
};

/** `privacy_export` (spec 018 §5.1, AC-29; TASK-345): expired export files, objects first. */
const privacyExport: PolicyHandler = async ({
  db,
  now,
  dryRun,
  privateStore,
}) => {
  const due = await rows<{ id: string; object_key: string }>(
    db,
    sql`SELECT id, export_object_key AS object_key FROM public.privacy_request
        WHERE export_object_key IS NOT NULL AND export_expires_at <= ${ts(now)}
        ORDER BY id`,
  );
  if (privateStore === undefined) {
    return {
      status: "storage_unavailable",
      counts: { exports: 0 },
      skipped: { storage_unavailable: due.length },
    };
  }
  if (!dryRun) {
    for (const row of due) {
      await privateStore.storage.delete({
        bucket: privateStore.bucket,
        objectKey: row.object_key,
      });
      await db.execute(
        sql`UPDATE public.privacy_request
            SET export_object_key = NULL, export_expires_at = NULL
            WHERE id = ${row.id}::uuid`,
      );
    }
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { exports: due.length },
    skipped: {},
  };
};

/** `privacy_request` (3 years after receipt; spec 018 §5.1): closed requests only. */
const privacyRequests: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = sql`received_at <= ${ts(cutoff)} AND status IN ('completed', 'rejected')
                  AND export_object_key IS NULL`;
  const counted = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.privacy_request WHERE ${due}`,
  );
  if (!dryRun) {
    await db.execute(sql`DELETE FROM public.privacy_request WHERE ${due}`);
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { privacy_request: counted[0]?.count ?? 0 },
    skipped: {},
  };
};

/**
 * The waitlist's three rules (spec 004 §14 A-founder-2026-10-24a item 3, AC-86; TASK-395), each a
 * delete of the `waitlist_signup` rows its moment puts at or before the cut-off.
 */
function waitlistRows(due: (cutoff: SQL) => SQL): PolicyHandler {
  return async ({ db, cutoff, dryRun }) => {
    const where = due(ts(cutoff));
    const counted = await rows<{ count: number }>(
      db,
      sql`SELECT count(*)::int AS count FROM public.waitlist_signup WHERE ${where}`,
    );
    if (!dryRun) {
      await db.execute(sql`DELETE FROM public.waitlist_signup WHERE ${where}`);
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { waitlist_signup: counted[0]?.count ?? 0 },
      skipped: {},
    };
  };
}

/**
 * A monthly-flowers plan's personal fields (spec 049 §5.1, AC-26; TASK-481), plan by plan:
 * `recipient_snapshot` as the 90-day rule leaves an order's, `card` null and, where `buyer` is
 * set, `buyer_snapshot` as the 3-year rule leaves one; `redacted_at` marks the plan done. `since`
 * is the moment the period runs from, an SQL expression over the plan `s`.
 */
function subscriptionPersonal(input: {
  readonly since: SQL;
  readonly where: SQL;
  readonly buyer: boolean;
}): PolicyHandler {
  return async ({ db, now, cutoff, dryRun }) => {
    const due = await rows<{
      id: string;
      recipient_snapshot: Snapshot | null;
      buyer_snapshot: Snapshot;
    }>(
      db,
      sql`SELECT s.id, s.recipient_snapshot, s.buyer_snapshot FROM public.subscription s
          WHERE s.redacted_at IS NULL AND ${input.where} AND ${input.since} <= ${ts(cutoff)}`,
    );
    if (!dryRun) {
      for (const plan of due) {
        const recipient =
          plan.recipient_snapshot === null
            ? null
            : pseudonymiseRecipientSnapshot(plan.recipient_snapshot, now);
        const buyer = input.buyer
          ? pseudonymiseBuyerSnapshot(plan.buyer_snapshot, now)
          : plan.buyer_snapshot;
        await db.execute(
          sql`UPDATE public.subscription
              SET recipient_snapshot = ${recipient === null ? null : JSON.stringify(recipient)}::text::jsonb,
                  card = NULL, buyer_snapshot = ${JSON.stringify(buyer)}::text::jsonb,
                  redacted_at = ${ts(now)}
              WHERE id = ${plan.id}`,
        );
      }
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { subscription: due.length },
      skipped: {},
    };
  };
}

/**
 * `subscription_recipient`: a completed or cancelled plan, 90 days after the later of its last
 * delivery date (the last delivery not cancelled, at the start of its day, UTC) and its
 * cancellation. A plan still `active` is never reached.
 */
const subscriptionRecipient = subscriptionPersonal({
  where: sql`s.status IN ('completed', 'cancelled')`,
  since: sql`greatest(
    (SELECT max(d.scheduled_date) FROM public.subscription_delivery d
      WHERE d.subscription_id = s.id AND d.status <> 'cancelled')::timestamp AT TIME ZONE 'UTC',
    s.cancelled_at)`,
  buyer: false,
});

/** `subscription_unpaid`: an expired plan formed no contract; 7 days after it expired. */
const subscriptionUnpaid = subscriptionPersonal({
  where: sql`s.status = 'expired'`,
  since: sql`s.expired_at`,
  buyer: true,
});

/**
 * `business_enquiry` (12 months after the last change, delete; spec 048 §2 "Retention", AC-18;
 * TASK-479): every enquiry, whatever its status, whose `updated_at` is at or before the cut-off.
 */
const businessEnquiries: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = sql`updated_at <= ${ts(cutoff)}`;
  const counted = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.business_enquiry WHERE ${due}`,
  );
  if (!dryRun) {
    await db.execute(sql`DELETE FROM public.business_enquiry WHERE ${due}`);
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { business_enquiry: counted[0]?.count ?? 0 },
    skipped: {},
  };
};

/** `merchant_feed_check` (90 days after the run started; spec 046 §5.1, AC-24; TASK-454). */
const merchantFeedChecks: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = sql`started_at <= ${ts(cutoff)}`;
  const counted = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.merchant_feed_check WHERE ${due}`,
  );
  if (!dryRun) {
    await db.execute(sql`DELETE FROM public.merchant_feed_check WHERE ${due}`);
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { merchant_feed_check: counted[0]?.count ?? 0 },
    skipped: {},
  };
};

/**
 * `catalogue_import_payload` (1 day after upload, pseudonymise; spec 012b §14.9, AC-47; TASK-319):
 * an upload's cell text is set to null and a `previewed` upload becomes `expired`; the counts,
 * plan hash and status of every upload stay.
 */
const catalogueImportPayload: PolicyHandler = async ({
  db,
  cutoff,
  dryRun,
}) => {
  const due = sql`created_at <= ${ts(cutoff)} AND (payload IS NOT NULL OR status = 'previewed')`;
  const counted = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.catalogue_import WHERE ${due}`,
  );
  if (!dryRun) {
    await db.execute(sql`
      UPDATE public.catalogue_import
         SET payload = NULL,
             status = CASE WHEN status = 'previewed' THEN 'expired' ELSE status END
       WHERE ${due}`);
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { catalogue_import: counted[0]?.count ?? 0 },
    skipped: {},
  };
};

/**
 * Site search's anonymised counts (spec 045 §2.10, §5.1, AC-24; TASK-407): every row of `table`
 * whose `day` is before the cut-off's UTC date. With a 90-day policy run on day D, the row of
 * D - 90 is kept and the row of D - 91 is deleted (the counts are of whole UTC days).
 */
function searchInsightRows(
  table: "search_query_daily" | "search_day_total",
): PolicyHandler {
  return async ({ db, cutoff, dryRun }) => {
    const due = sql`day < (${ts(cutoff)} AT TIME ZONE 'UTC')::date`;
    const counted = await rows<{ count: number }>(
      db,
      sql`SELECT count(*)::int AS count FROM public.${sql.identifier(table)} WHERE ${due}`,
    );
    if (!dryRun) {
      await db.execute(
        sql`DELETE FROM public.${sql.identifier(table)} WHERE ${due}`,
      );
    }
    return {
      status: dryRun ? "dry_run" : "applied",
      counts: { [table]: counted[0]?.count ?? 0 },
      skipped: {},
    };
  };
}

/**
 * `referral_chain` (spec 050 §5.1, AC-43): a referral created before the cut-off, with its credit
 * grant and that grant's movements, once no grant of the chain has credit left; a `restore` grant
 * granted before the cut-off with nothing left, with its movements. The sweep's `system` role and
 * `retention.sweep` action are what `store_credit_immutable` lets delete.
 */
const referralChain: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const emptyGrant = sql`NOT EXISTS (
    SELECT 1 FROM public.store_credit_balance b WHERE b.grant_id = g.id AND b.remaining_minor > 0)`;
  const grants = await rows<{ id: string; referral_id: string | null }>(
    db,
    sql`SELECT g.id, g.referral_id FROM public.store_credit_grant g
        LEFT JOIN public.referral r ON r.id = g.referral_id
        WHERE ${emptyGrant}
          AND ((g.source = 'referral' AND r.created_at <= ${ts(cutoff)})
            OR (g.source = 'restore' AND g.granted_at <= ${ts(cutoff)}))`,
  );
  const referrals = await rows<{ id: string }>(
    db,
    sql`SELECT r.id FROM public.referral r
        WHERE r.created_at <= ${ts(cutoff)}
          AND NOT EXISTS (
            SELECT 1 FROM public.store_credit_grant g WHERE g.referral_id = r.id AND NOT ${emptyGrant})`,
  );
  if (!dryRun) {
    for (const grant of grants) {
      await db.execute(
        sql`DELETE FROM public.store_credit_movement WHERE grant_id = ${grant.id}::uuid`,
      );
      await db.execute(
        sql`DELETE FROM public.store_credit_grant WHERE id = ${grant.id}::uuid`,
      );
    }
    for (const referral of referrals) {
      await db.execute(
        sql`DELETE FROM public.referral WHERE id = ${referral.id}::uuid`,
      );
    }
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { store_credit_grant: grants.length, referral: referrals.length },
    skipped: {},
  };
};

/** `card_fingerprint_hmac` (spec 050 §5.1, AC-43): the HMAC set null 13 months after capture. */
const cardFingerprintHmac: PolicyHandler = async ({ db, cutoff, dryRun }) => {
  const due = await rows<{ count: number }>(
    db,
    sql`SELECT count(*)::int AS count FROM public.payment
        WHERE card_fingerprint_hmac IS NOT NULL AND captured_at <= ${ts(cutoff)}`,
  );
  if (!dryRun) {
    await db.execute(
      sql`UPDATE public.payment SET card_fingerprint_hmac = NULL
          WHERE card_fingerprint_hmac IS NOT NULL AND captured_at <= ${ts(cutoff)}`,
    );
  }
  return {
    status: dryRun ? "dry_run" : "applied",
    counts: { payment: due[0]?.count ?? 0 },
    skipped: {},
  };
};

/** The handler per `retention_policy.key`. A key absent here is reported `no_handler`. */
export const RETENTION_HANDLERS: Readonly<Record<string, PolicyHandler>> = {
  recipient_contact: recipientContact,
  delivery_photo: deliveryPhoto,
  buyer_personal: buyerPersonal,
  fraud_signals: fraudSignals,
  consent_records: consentRecords,
  partner_application: partnerApplication,
  auth_session: expiredAuthRows("sessions"),
  auth_verification_token: expiredAuthRows("verification_tokens"),
  review_attestation: reviewAttestationNames,
  checkout_draft_personal: checkoutDraftPersonal,
  checkout_draft: checkoutDraft,
  demo_order_personal: demoOrderPersonal,
  demo_order: demoOrderAssets,
  audit_log: auditLog,
  auth_email_send: authEmailSend,
  auth_pending_link: expiredLinkRows("auth_pending_link"),
  buyer_email_claim: expiredLinkRows("buyer_email_claim"),
  ops_alert: opsAlert,
  partner_note: partnerCrmRows("partner_note"),
  partner_contact_log: partnerCrmRows("partner_contact_log"),
  order_analytics_ga_ids: orderAnalyticsGaIds,
  basket_reminder_tokens: basketReminderTokens,
  basket_reminder: basketReminderRows("basket_reminder"),
  email_suppression: basketReminderRows("email_suppression"),
  partner_contract: partnerContract,
  risk_identity_email_card: riskRows("risk_identity_email_card"),
  risk_identity_recipient_address: riskRows("risk_identity_recipient_address"),
  risk_assessment: riskRows("risk_assessment"),
  risk_review: riskRows("risk_review"),
  risk_blocklist: riskRows("risk_blocklist"),
  risk_pause: riskRows("risk_pause"),
  saved_recipient: savedRecipients,
  buyer_account_inactive: buyerAccountInactive,
  privacy_export: privacyExport,
  privacy_request: privacyRequests,
  waitlist_unconfirmed: waitlistRows(
    (cutoff) =>
      sql`(confirmed_at IS NULL AND created_at <= ${cutoff}) OR unsubscribed_at <= ${cutoff}`,
  ),
  waitlist_notified: waitlistRows((cutoff) => sql`notified_at <= ${cutoff}`),
  waitlist_confirmed: waitlistRows((cutoff) => sql`confirmed_at <= ${cutoff}`),
  subscription_recipient: subscriptionRecipient,
  subscription_unpaid: subscriptionUnpaid,
  business_enquiry: businessEnquiries,
  merchant_feed_check: merchantFeedChecks,
  catalogue_import_payload: catalogueImportPayload,
  referral_chain: referralChain,
  card_fingerprint_hmac: cardFingerprintHmac,
  search_query_daily: searchInsightRows("search_query_daily"),
  search_day_total: searchInsightRows("search_day_total"),
};

/**
 * Applies every `retention_policy` row in `db` (which the caller opened as `system`, normally
 * `withSystemContext("retention.sweep", …)`), in key order, and returns the counts.
 */
export async function runRetentionSweep(
  db: RetentionDb,
  options: RetentionSweepOptions,
): Promise<RetentionSweepResult> {
  const policies = await rows<{
    key: string;
    retention_days: number | null;
    action: RetentionPolicyRow["action"];
  }>(
    db,
    sql`SELECT key, retention_days, action FROM public.retention_policy ORDER BY key`,
  );
  const outcomes: PolicyOutcome[] = [];
  for (const policy of policies) {
    const handler = RETENTION_HANDLERS[policy.key];
    let outcome: PolicyOutcome;
    if (policy.action === "keep" || policy.retention_days === null) {
      outcome = { key: policy.key, status: "kept", counts: {}, skipped: {} };
    } else if (handler === undefined) {
      outcome = {
        key: policy.key,
        status: "no_handler",
        counts: {},
        skipped: {},
      };
    } else {
      const cutoff = new Date(
        options.now.getTime() - policy.retention_days * DAY_MS,
      );
      outcome = {
        key: policy.key,
        ...(await handler({
          db,
          now: options.now,
          cutoff,
          retentionDays: policy.retention_days,
          dryRun: options.dryRun,
          storage: options.storage,
          contractStorage: options.contractStorage,
          privateStore: options.privateStore,
          alert: options.alert,
          onReviewsRedacted: options.onReviewsRedacted,
          environment: options.environment,
        })),
      };
    }
    options.log?.info(
      {
        job: "retention.sweep",
        policy: outcome.key,
        status: outcome.status,
        dry_run: options.dryRun,
        counts: outcome.counts,
        skipped: outcome.skipped,
      },
      "retention.policy",
    );
    outcomes.push(outcome);
  }
  return {
    dryRun: options.dryRun,
    now: options.now.toISOString(),
    policies: outcomes,
  };
}
