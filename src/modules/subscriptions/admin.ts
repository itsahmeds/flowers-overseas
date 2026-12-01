/**
 * What `/admin/subscriptions` reads (spec 049 §2 "Admin", §5.2 `queries.ts`
 * `listSubscriptionsForAdmin`; AC-24; TASK-483).
 *
 *  - `listSubscriptionsForAdmin(executor, filter)`: newest first, 50 a page, filtered by status,
 *    destination and the next delivery date; each row the reference, created time, status, mode,
 *    destination city, product and tier, deliveries delivered of the total, the next date and the
 *    total. **No buyer or recipient contact data**: the city is the only field read from the
 *    recipient snapshot, and nothing from the buyer snapshot.
 *  - `adminSubscriptionDetail(executor, id)`: the same head, the plan's payment (captured and
 *    refunded), every delivery (date, original date, state, linked order, amount, refund) and the
 *    event history (type, actor, time, and the payload's ids and dates only).
 *
 * Both run in the caller's transaction (the admin context, so RLS applies). Validated at the
 * database boundary with Zod.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import { orderReference, type OrderExecutor } from "@/modules/orders";

import { planReference } from "./token";

export const ADMIN_PLAN_PAGE_SIZE = 50;

export const ADMIN_PLAN_STATUSES = [
  "pending_payment",
  "active",
  "completed",
  "cancelled",
  "expired",
] as const;
export type AdminPlanStatus = (typeof ADMIN_PLAN_STATUSES)[number];

/** The list's query string, parsed; an unknown value is dropped, never an error. */
export const AdminSubscriptionFilterSchema = z.object({
  status: z.enum(ADMIN_PLAN_STATUSES).optional().catch(undefined),
  destination: z
    .string()
    .regex(/^[A-Z]{2}$/u)
    .optional()
    .catch(undefined),
  nextFrom: z.iso.date().optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(1000).catch(1),
});
export type AdminSubscriptionFilter = z.output<
  typeof AdminSubscriptionFilterSchema
>;

const Currency = z.custom<CurrencyCode>(
  (value) => typeof value === "string" && isCurrencyCode(value),
);

const HeadRow = z.object({
  id: z.uuid(),
  created_at: z.coerce.date(),
  status: z.enum(ADMIN_PLAN_STATUSES),
  mode: z.enum(["test", "live"]),
  country_iso: z.string().length(2),
  city: z.string().nullable(),
  sku: z.string(),
  tier_key: z.string(),
  deliveries_total: z.coerce.number().int(),
  delivered: z.coerce.number().int(),
  next_date: z.string().nullable(),
  per_delivery_minor: z.coerce.number().int(),
  total_minor: z.coerce.number().int(),
  currency_code: Currency,
});

export interface AdminSubscriptionListItem {
  readonly id: string;
  readonly reference: string;
  readonly createdAt: Date;
  readonly status: AdminPlanStatus;
  readonly mode: "test" | "live";
  readonly countryIso: string;
  readonly city: string | null;
  readonly sku: string;
  readonly tierKey: string;
  readonly delivered: number;
  readonly deliveries: number;
  readonly nextDate: string | null;
  readonly perDeliveryMinor: number;
  readonly totalMinor: number;
  readonly currency: CurrencyCode;
}

function itemOf(row: z.infer<typeof HeadRow>): AdminSubscriptionListItem {
  return {
    id: row.id,
    reference: planReference(row.id),
    createdAt: row.created_at,
    status: row.status,
    mode: row.mode,
    countryIso: row.country_iso,
    city: row.city,
    sku: row.sku,
    tierKey: row.tier_key,
    delivered: row.delivered,
    deliveries: row.deliveries_total,
    nextDate: row.next_date,
    perDeliveryMinor: row.per_delivery_minor,
    totalMinor: row.total_minor,
    currency: row.currency_code,
  };
}

/**
 * The head of every plan: `delivered` counts orders the buyer sees as delivered; `next_date` is
 * the earliest delivery neither cancelled nor finished.
 */
const HEAD = sql`
  SELECT s.id, s.created_at, s.status, s.mode, c.iso2 AS country_iso,
         s.recipient_snapshot->>'city' AS city, p.sku, s.tier_key, s.deliveries_total,
         s.per_delivery_minor, s.total_minor, s.currency_code,
         (SELECT count(*) FROM subscription_delivery d
            JOIN "order" o ON o.id = d.order_id
            JOIN order_status os ON os.key = o.status
           WHERE d.subscription_id = s.id
             AND os.buyer_projection IN ('delivered', 'closed')) AS delivered,
         (SELECT min(d.scheduled_date)::text FROM subscription_delivery d
            LEFT JOIN "order" o ON o.id = d.order_id
            LEFT JOIN order_status os ON os.key = o.status
           WHERE d.subscription_id = s.id AND d.status <> 'cancelled'
             AND (os.buyer_projection IS NULL
                  OR os.buyer_projection NOT IN ('delivered', 'closed', 'cancelled'))) AS next_date
  FROM subscription s
  JOIN country c ON c.id = s.destination_country_id
  JOIN product p ON p.id = s.product_id`;

/** One page of plans, newest first, and whether another page follows. */
export async function listSubscriptionsForAdmin(
  executor: OrderExecutor,
  filter: AdminSubscriptionFilter,
): Promise<{
  readonly items: readonly AdminSubscriptionListItem[];
  readonly more: boolean;
}> {
  const conditions = [
    ...(filter.status === undefined
      ? []
      : [sql`head.status = ${filter.status}`]),
    ...(filter.destination === undefined
      ? []
      : [sql`head.country_iso = ${filter.destination}`]),
    ...(filter.nextFrom === undefined
      ? []
      : [sql`head.next_date >= ${filter.nextFrom}`]),
  ];
  const where =
    conditions.length === 0
      ? sql``
      : sql`WHERE ${sql.join(conditions, sql` AND `)}`;
  const rows = await executor.execute(sql`
    SELECT * FROM (${HEAD}) head ${where}
    ORDER BY head.created_at DESC, head.id DESC
    LIMIT ${ADMIN_PLAN_PAGE_SIZE + 1}
    OFFSET ${(filter.page - 1) * ADMIN_PLAN_PAGE_SIZE}`);
  const items = rows.map((raw) => itemOf(HeadRow.parse(raw)));
  return {
    items: items.slice(0, ADMIN_PLAN_PAGE_SIZE),
    more: items.length > ADMIN_PLAN_PAGE_SIZE,
  };
}

const DeliveryRow = z.object({
  id: z.uuid(),
  seq: z.coerce.number().int(),
  scheduled_date: z.string(),
  original_date: z.string(),
  status: z.enum(["scheduled", "materialised", "cancelled"]),
  order_id: z.uuid().nullable(),
  order_status: z.string().nullable(),
  buyer_projection: z.string().nullable(),
  amount_minor: z.coerce.number().int(),
  refund_minor: z.coerce.number().int().nullable(),
  refund_status: z.string().nullable(),
});

const PaymentRow = z.object({
  status: z.string(),
  amount_captured_minor: z.coerce.number().int(),
  amount_refunded_minor: z.coerce.number().int(),
  captured_at: z.coerce.date().nullable(),
});

const EventRow = z.object({
  seq: z.coerce.number().int(),
  type: z.string(),
  actor: z.string(),
  occurred_at: z.coerce.date(),
  payload: z.record(z.string(), z.unknown()),
});

export interface AdminPlanDelivery {
  readonly id: string;
  readonly seq: number;
  readonly date: string;
  readonly originalDate: string;
  readonly status: "scheduled" | "materialised" | "cancelled";
  readonly order: {
    readonly id: string;
    readonly reference: string;
    readonly status: string;
    /** The order's buyer projection (`delivered`, `cancelled`, ...). */
    readonly projection: string;
  } | null;
  readonly amountMinor: number;
  readonly refund: {
    readonly amountMinor: number;
    readonly status: string;
  } | null;
}

export interface AdminPlanEvent {
  readonly seq: number;
  readonly type: string;
  readonly actor: string;
  readonly at: Date;
  /** The delivery's number the event concerns, when it names one. */
  readonly deliverySeq: number | null;
  /** A move's dates. */
  readonly fromDate: string | null;
  readonly toDate: string | null;
}

export interface AdminSubscriptionDetail extends AdminSubscriptionListItem {
  readonly payment: {
    readonly status: string;
    readonly capturedMinor: number;
    readonly refundedMinor: number;
    readonly capturedAt: Date | null;
  } | null;
  readonly schedule: readonly AdminPlanDelivery[];
  readonly events: readonly AdminPlanEvent[];
}

const PayloadIds = z.object({
  delivery_id: z.uuid().optional(),
  from_date: z.iso.date().optional(),
  to_date: z.iso.date().optional(),
});

function eventOf(
  row: z.infer<typeof EventRow>,
  seqOf: ReadonlyMap<string, number>,
): AdminPlanEvent {
  const payload = PayloadIds.catch({}).parse(row.payload);
  return {
    seq: row.seq,
    type: row.type,
    actor: row.actor,
    at: row.occurred_at,
    deliverySeq:
      payload.delivery_id === undefined
        ? null
        : (seqOf.get(payload.delivery_id) ?? null),
    fromDate: payload.from_date ?? null,
    toDate: payload.to_date ?? null,
  };
}

/** One plan as the detail page shows it, or `null` when no plan has `id`. */
export async function adminSubscriptionDetail(
  executor: OrderExecutor,
  id: string,
): Promise<AdminSubscriptionDetail | null> {
  const [head] = await executor.execute(sql`
    SELECT * FROM (${HEAD}) head WHERE head.id = ${z.uuid().parse(id)}`);
  if (head === undefined) return null;
  const item = itemOf(HeadRow.parse(head));
  const schedule = (
    await executor.execute(sql`
      SELECT d.id, d.seq, d.scheduled_date::text AS scheduled_date,
             d.original_date::text AS original_date, d.status, d.order_id, d.amount_minor,
             o.status AS order_status, os.buyer_projection,
             r.amount_minor AS refund_minor, r.status AS refund_status
      FROM subscription_delivery d
      LEFT JOIN "order" o ON o.id = d.order_id
      LEFT JOIN order_status os ON os.key = o.status
      LEFT JOIN refund r ON r.id = d.refund_id
      WHERE d.subscription_id = ${item.id}
      ORDER BY d.seq`)
  ).map((raw) => DeliveryRow.parse(raw));
  const [payment] = await executor.execute(sql`
    SELECT status, amount_captured_minor, amount_refunded_minor, captured_at
    FROM payment WHERE subscription_id = ${item.id}
    ORDER BY created_at DESC LIMIT 1`);
  const events = (
    await executor.execute(sql`
      SELECT seq, type, actor, occurred_at, payload FROM subscription_event
      WHERE subscription_id = ${item.id} ORDER BY seq`)
  ).map((raw) => EventRow.parse(raw));
  const seqOf = new Map(schedule.map((row) => [row.id, row.seq]));
  const paid = payment === undefined ? null : PaymentRow.parse(payment);
  return {
    ...item,
    payment:
      paid === null
        ? null
        : {
            status: paid.status,
            capturedMinor: paid.amount_captured_minor,
            refundedMinor: paid.amount_refunded_minor,
            capturedAt: paid.captured_at,
          },
    schedule: schedule.map((row) => ({
      id: row.id,
      seq: row.seq,
      date: row.scheduled_date,
      originalDate: row.original_date,
      status: row.status,
      order:
        row.order_id === null
          ? null
          : {
              id: row.order_id,
              reference: orderReference(row.order_id),
              status: row.order_status ?? "",
              projection: row.buyer_projection ?? "",
            },
      amountMinor: row.amount_minor,
      refund:
        row.refund_minor === null
          ? null
          : {
              amountMinor: row.refund_minor,
              status: row.refund_status ?? "",
            },
    })),
    events: events.map((row) => eventOf(row, seqOf)),
  };
}
