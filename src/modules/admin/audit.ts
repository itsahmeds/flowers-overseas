/**
 * The audit log, read and recorded (spec 012 §2.3, §5.2 `AuditFilterSchema`, `logAdminRead`,
 * AC-10, AC-11, AC-13; TASK-218).
 *
 * Writes are not here: every admin write is recorded by the database's `audit_row_change()`
 * trigger (`db/migrations/0016_audit_trail.sql`) inside the write's own transaction, from the
 * `action` `withAdminContext` requires. This module holds the three things the application does
 * with the log itself:
 *
 *  - `logAdminRead(context, entity, id)` — records that a person opened an order's recipient data
 *    or an application's contact data (`order.viewed`, `application.viewed`; §13 Q10), through
 *    the migration's `audit_record_view()`, so the actor, channel and request id follow the same
 *    rule as the trigger's. TASK-221 and TASK-222 call it from their detail pages;
 *  - `listAuditEntries` and `auditFilterOptions` — `/admin/audit`'s reads (`audit.read`, admin
 *    only), newest first, filtered by entity, actor, action and date in the viewer's zone;
 *  - `auditDiff(before, after)` — the before/after rows the page draws, where a masked value
 *    (`AUDIT_MASK`, the constant inside the migration's `audit_mask()`) is a `masked` cell the
 *    page renders as "changed" and never as a value.
 */
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { z } from "zod";

import { adminProfile } from "../../../db/schema/admin";
import { auditChannels, auditLog } from "../../../db/schema/ops";
import { AuditActionSchema, type DbActor } from "@/lib/db";

import { type AdminRunner, adminRunner } from "./users";

/** What `audit_mask()` writes in place of a personal value (the migration's constant). */
export const AUDIT_MASK = "[masked]";

/** The tables `audit_row_change()` is attached to (spec 012 §5.1, spec 026a §5.1), in migration order. */
export const AUDITED_TABLES = [
  "country",
  "fulfillment_partner",
  "partner_coverage",
  "partner_blackout",
  "partner_catalog_mapping",
  "partner_application",
  "feature_flag",
  "feature_flag_scope",
  "user_role",
  "admin_profile",
  // Spec 026a §5.1 (`0034_florist_access`, TASK-355): a florist's access, granted and removed.
  "partner_member",
] as const;

/** The entities a view row names (AC-13): the order, and the application by its table. */
export const VIEWED_ENTITIES = {
  order: "order",
  application: "partner_application",
  // Spec 030a §5.2 (TASK-366): each Wise CSV download.
  payout_export: "payout_export",
  // Spec 030a §5.3 (TASK-367): each opening of a statement PDF through its signed link.
  payout: "payout",
  // Spec 030b §5.2 "Audit" (TASK-441): each opening of a florist's Relationship tab.
  partner_crm: "partner_crm",
  // Spec 021 §5.2 "Evidence pack" (TASK-495): each download of an order's evidence pack.
  order_evidence: "order",
  // Spec 048 §2 "Admin" (TASK-479): each opening of a business enquiry's detail.
  business_enquiry: "business_enquiry",
  // Spec 049 §2 "Admin" (TASK-483): each opening of a plan's detail.
  subscription: "subscription",
  // Spec 045 §5.2 (TASK-408): each view of `/admin/search`; the id names the window and filters.
  search_insights: "search_insights",
} as const;
export type ViewedEntity = keyof typeof VIEWED_ENTITIES;

/**
 * The payout tables (spec 030a §11 "Audit"): not under `audit_row_change()`, each payouts command
 * writes its own row (`writePayoutAudit`), so the filter offers them beside the triggered tables
 * (TASK-367, from TASK-366's carry-forward).
 */
export const PAYOUT_AUDIT_TABLES = [
  "payout",
  "payout_line",
  "payout_adjustment",
  "payout_export",
] as const;

/** Every `entity_table` the log can hold, the entity filter's options. */
export const AUDIT_ENTITIES = [
  ...AUDITED_TABLES,
  "order",
  ...PAYOUT_AUDIT_TABLES,
] as const;

/** The audit action of each entity's view. */
export const VIEW_ACTIONS = Object.freeze({
  order: "order.viewed",
  application: "application.viewed",
  payout_export: "payout_export.viewed",
  payout: "payout.viewed",
  partner_crm: "partner_crm.viewed",
  order_evidence: "order_evidence.viewed",
  business_enquiry: "business_enquiry.viewed",
  subscription: "subscription.viewed",
  search_insights: "search_insights.viewed",
} as const satisfies Record<ViewedEntity, string>);

/** A search insights view's audit id: its window, then its locale and destination or `all`. */
const SearchInsightsViewIdSchema = z
  .string()
  .regex(/^(?:7|30|90)d\.(?:all|[a-z]{2}(?:-[a-z]{2})?)\.(?:all|[A-Z]{2})$/u);

/** The audit page reads with this action; no trigger records a read. */
export const AUDIT_READ_ACTION = "audit.list";

/** How many rows one page of the log shows, newest first. */
export const AUDIT_PAGE_SIZE = 100;

const IsoDateSchema = z.iso.date();

/** A first value of a query-string parameter, as the page receives it; empty is absent. */
function firstValue(value: unknown): unknown {
  const one = Array.isArray(value) ? (value as unknown[])[0] : value;
  return one === "" ? undefined : one;
}

const AUDIT_FILTER_KEYS = [
  "entity",
  "actor",
  "action",
  "from",
  "to",
  "open",
] as const;

/**
 * `/admin/audit`'s query string (spec 012 §5.2 `AuditFilterSchema`), parsed straight from the
 * page's `searchParams`. Every field optional; a value that does not parse is dropped rather than
 * refused, so a hand-edited URL shows the unfiltered log instead of an error. `open` is the one
 * row whose before/after is expanded. Unknown keys are ignored.
 */
export const AuditFilterSchema = z.preprocess(
  (input) => {
    const record =
      typeof input === "object" && input !== null
        ? (input as Record<string, unknown>)
        : {};
    return Object.fromEntries(
      AUDIT_FILTER_KEYS.map((key) => [key, firstValue(record[key])]),
    );
  },
  z.object({
    entity: z.enum(AUDIT_ENTITIES).optional().catch(undefined),
    actor: z.uuid().optional().catch(undefined),
    action: AuditActionSchema.optional().catch(undefined),
    from: IsoDateSchema.optional().catch(undefined),
    to: IsoDateSchema.optional().catch(undefined),
    open: z.uuid().optional().catch(undefined),
  }),
);
export type AuditFilter = z.output<typeof AuditFilterSchema>;

/** Parses `/admin/audit`'s search parameters; never throws. */
export function parseAuditFilter(params: unknown): AuditFilter {
  const parsed = AuditFilterSchema.parse(params);
  // Drop the keys whose value was absent or dropped, so a filter compares by what it holds.
  return Object.fromEntries(
    Object.entries(parsed).filter(([, value]) => value !== undefined),
  ) as AuditFilter;
}

/** One row of the log as the page reads it. */
export const AuditEntrySchema = z
  .object({
    id: z.uuid(),
    at: z.date(),
    actorUserId: z.uuid().nullable(),
    actorLabel: z.string(),
    channel: z.enum(auditChannels),
    action: z.string(),
    entityTable: z.string(),
    entityId: z.string(),
    reason: z.string().nullable(),
    before: z.record(z.string(), z.unknown()).nullable(),
    after: z.record(z.string(), z.unknown()).nullable(),
  })
  .strict();
export type AuditEntry = z.infer<typeof AuditEntrySchema>;

/**
 * Records that the actor opened an order or an application (AC-13): one `audit_log` row with the
 * viewer, the entity and its id, and no before or after. `id` is the row's uuid.
 */
export async function logAdminRead(
  actor: DbActor,
  entity: ViewedEntity,
  id: string,
  run: AdminRunner = adminRunner,
): Promise<void> {
  const parsedEntity = z
    .enum([
      "order",
      "application",
      "payout_export",
      "payout",
      "partner_crm",
      "order_evidence",
      "business_enquiry",
      "subscription",
      "search_insights",
    ])
    .parse(entity);
  // A row's uuid, or for `search_insights` the view's window and filters (`30d.en.PL`).
  const entityId =
    parsedEntity === "search_insights"
      ? SearchInsightsViewIdSchema.parse(id)
      : z.uuid().parse(id);
  await run({ ...actor, action: VIEW_ACTIONS[parsedEntity] }, async (db) => {
    await db.execute(
      sql`SELECT public.audit_record_view(${VIEWED_ENTITIES[parsedEntity]}, ${entityId})`,
    );
  });
}

/** The bounds of the date filter: whole days in the viewer's zone, `to` inclusive. */
function dateBounds(filter: AuditFilter, timeZone: string) {
  // The viewer's `admin_profile.time_zone`, bound as a parameter; Postgres refuses a zone it
  // does not know, so the shape check here only keeps free text out.
  const zone = z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/)
    .parse(timeZone);
  return [
    filter.from === undefined
      ? undefined
      : gte(
          auditLog.at,
          sql`(${filter.from}::date)::timestamp AT TIME ZONE ${zone}`,
        ),
    filter.to === undefined
      ? undefined
      : lt(
          auditLog.at,
          sql`((${filter.to}::date + 1))::timestamp AT TIME ZONE ${zone}`,
        ),
  ];
}

/** The newest `AUDIT_PAGE_SIZE` rows that match `filter`, read under `audit.list`. */
export async function listAuditEntries(
  actor: DbActor,
  filter: AuditFilter,
  timeZone: string,
  run: AdminRunner = adminRunner,
): Promise<AuditEntry[]> {
  const conditions = [
    filter.entity === undefined
      ? undefined
      : eq(auditLog.entityTable, filter.entity),
    filter.actor === undefined
      ? undefined
      : eq(auditLog.actorUserId, filter.actor),
    filter.action === undefined
      ? undefined
      : eq(auditLog.action, filter.action),
    ...dateBounds(filter, timeZone),
  ].filter((condition) => condition !== undefined);
  return run({ ...actor, action: AUDIT_READ_ACTION }, async (db) => {
    const rows = await db
      .select({
        id: auditLog.id,
        at: auditLog.at,
        actorUserId: auditLog.actorUserId,
        actorLabel: auditLog.actorLabel,
        channel: auditLog.channel,
        action: auditLog.action,
        entityTable: auditLog.entityTable,
        entityId: auditLog.entityId,
        reason: auditLog.reason,
        before: auditLog.before,
        after: auditLog.after,
      })
      .from(auditLog)
      .where(conditions.length === 0 ? undefined : and(...conditions))
      .orderBy(desc(auditLog.at), desc(auditLog.id))
      .limit(AUDIT_PAGE_SIZE);
    return rows.map((row) => AuditEntrySchema.parse(row));
  });
}

/** The actor and action filters' options: every admin by name, every action the log holds. */
export interface AuditFilterOptions {
  readonly actors: readonly {
    readonly userId: string;
    readonly name: string;
  }[];
  readonly actions: readonly string[];
}

export async function auditFilterOptions(
  actor: DbActor,
  run: AdminRunner = adminRunner,
): Promise<AuditFilterOptions> {
  return run({ ...actor, action: AUDIT_READ_ACTION }, async (db) => {
    const actors = await db
      .select({ userId: adminProfile.userId, name: adminProfile.displayName })
      .from(adminProfile)
      .orderBy(asc(adminProfile.displayName));
    const actions = await db
      .selectDistinct({ action: auditLog.action })
      .from(auditLog)
      .orderBy(asc(auditLog.action))
      .limit(200);
    return {
      actors,
      actions: actions.map((row) => row.action),
    };
  });
}

/** One side of a diff cell: a value, a masked value, or nothing (the side has no such column). */
export type AuditDiffCell =
  | { readonly kind: "value"; readonly text: string }
  | { readonly kind: "masked" }
  | { readonly kind: "none" };

export interface AuditDiffRow {
  readonly column: string;
  readonly before: AuditDiffCell;
  readonly after: AuditDiffCell;
}

function cell(
  side: Readonly<Record<string, unknown>> | null,
  column: string,
): AuditDiffCell {
  if (side === null || !Object.hasOwn(side, column)) return { kind: "none" };
  const value = side[column];
  if (value === AUDIT_MASK) return { kind: "masked" };
  if (value === null || value === undefined) return { kind: "value", text: "" };
  return {
    kind: "value",
    text: typeof value === "string" ? value : JSON.stringify(value),
  };
}

/**
 * The rows of the before/after diff, one per column either side names, in a stable order (the
 * columns of `after`, then any only in `before`). A view row (no values) has none.
 */
export function auditDiff(
  before: Readonly<Record<string, unknown>> | null,
  after: Readonly<Record<string, unknown>> | null,
): AuditDiffRow[] {
  const columns = [
    ...Object.keys(after ?? {}),
    ...Object.keys(before ?? {}).filter(
      (column) => after === null || !Object.hasOwn(after, column),
    ),
  ];
  return columns.map((column) => ({
    column,
    before: cell(before, column),
    after: cell(after, column),
  }));
}

const UUID_PATTERN =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/giu;

/**
 * A row id as the log's entity column prints it: each uuid in it shortened to its first four
 * characters and an ellipsis (`3f2a…`, the artboard's form); the full id stays in the cell's
 * title. Other ids (a flag key, a role) print as they are.
 */
export function shortEntityId(id: string): string {
  return id.replace(UUID_PATTERN, (uuid) => `${uuid.slice(0, 4)}…`);
}

/** The city of an IANA zone, as the time column's header names it (`Europe/Tallinn` → `Tallinn`). */
export function zoneCity(timeZone: string): string {
  return (timeZone.split("/").at(-1) ?? timeZone).replaceAll("_", " ");
}
