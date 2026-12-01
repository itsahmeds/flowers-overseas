/**
 * Each delivery becomes an order (spec 049 §2 "Each delivery becomes an order", §5.2 "Jobs";
 * ADR-0009; AC-13, AC-14, AC-16; TASK-481).
 *
 * `materialiseOne(deliveryId, now)`, in one transaction: lock the plan, then the delivery with
 * `SKIP LOCKED` (a concurrent worker skips it). The plan comes first, as in every other plan
 * writer (cancel, schedule), so two runs over one plan's deliveries queue on the plan instead of
 * deadlocking, and its event seqs never collide (AC-14, TASK-525). Then check it is still `scheduled`, its plan `active` and its date
 * within the lead of today **in the destination's zone**; re-check that its date is still a
 * standard date and move it forward when it is not (keeping `original_date`, one
 * `delivery.rescheduled`; a move that would land within 14 days of the next delivery is not made,
 * an alert is raised instead; a moved delivery waits until its new date is within the lead);
 * then `orderService.place()` with `funding = 'subscription'` at the
 * delivery's locked amount and VAT, and `transition('order.captured',
 * 'system:subscription.materialise', { funding: 'subscription', ... })`, which takes the order
 * `placed -> paid_unrouted` and hands it to routing exactly as a paid order. No payment row is
 * written for the order. `subscription_delivery.order_id UNIQUE` is the database's second line.
 *
 * `materialiseDue(now)` finds every due delivery of an `active` plan and materialises each in its
 * own transaction. Logs carry ids, counts and reasons only.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { PLAN_LEAD_DAYS, PLAN_MIN_GAP_DAYS } from "@/config/plans";
import type { CountryIso2 } from "@/config/countries";
import { logger } from "@/lib/logger";
import {
  addDays,
  daysBetween,
  isStandardDate,
  nextStandardDate,
  zonedDate,
} from "@/modules/geo";
import {
  BuyerSnapshotSchema,
  orderService,
  withExecutor,
  type AlertRaiser,
  type EngineConnection,
  type OrderExecutor,
} from "@/modules/orders";
import { standardDateSources } from "@/modules/catalog";
import { raiseLegacyAlert } from "@/modules/ops";

import {
  FxSnapshotSchema,
  PlanCardSchema,
  PlanRecipientSchema,
} from "./schemas";
import { appendEventWith } from "./service";

export const MATERIALISE_ACTOR = "system:subscription.materialise";

export type MaterialiseResult =
  | { readonly orderId: string }
  | {
      readonly skipped:
        | "not_due"
        | "already"
        | "cancelled"
        | "plan_not_active"
        | "reschedule_refused";
    };

export interface MaterialiseDeps extends EngineConnection {
  readonly alert?: AlertRaiser;
}

const VatSplit = z.object({
  rateBp: z.number().int(),
  netMinor: z.number().int(),
  vatMinor: z.number().int(),
  grossMinor: z.number().int(),
});

const DeliveryRow = z.object({
  id: z.uuid(),
  subscription_id: z.uuid(),
  seq: z.coerce.number().int(),
  scheduled_date: z.string(),
  status: z.string(),
  amount_minor: z.coerce.number().int().positive(),
  currency_code: z.string(),
  vat_breakdown: z.array(VatSplit).min(1),
  plan_status: z.string(),
  mode: z.enum(["test", "live"]),
  locale_code: z.string(),
  destination_country_id: z.uuid(),
  iso2: z.string(),
  iana_zone: z.string(),
  product_id: z.uuid(),
  tier_key: z.string(),
  fx_rate_snapshot: FxSnapshotSchema,
  customer_id: z.uuid(),
  recipient_id: z.uuid(),
  buyer_snapshot: BuyerSnapshotSchema,
  recipient_snapshot: PlanRecipientSchema,
  card: PlanCardSchema,
  terms_version: z.string().nullable(),
  next_date: z.string().nullable(),
});
type Delivery = z.infer<typeof DeliveryRow>;

/**
 * The delivery and its plan: the plan locked first (waiting for any other writer on it), then
 * the delivery with `SKIP LOCKED`; `null` when absent or held elsewhere.
 */
async function lockDelivery(
  executor: OrderExecutor,
  deliveryId: string,
): Promise<Delivery | null> {
  await executor.execute(sql`
    SELECT s.id FROM subscription s
    WHERE s.id = (SELECT subscription_id FROM subscription_delivery WHERE id = ${deliveryId})
    FOR UPDATE OF s`);
  const [row] = await executor.execute(sql`
    SELECT d.id, d.subscription_id, d.seq, d.scheduled_date::text AS scheduled_date, d.status,
           d.amount_minor, d.currency_code, d.vat_breakdown, s.status AS plan_status, s.mode,
           s.locale_code, s.destination_country_id, c.iso2, c.iana_zone, s.product_id, s.tier_key,
           s.fx_rate_snapshot, s.customer_id, s.recipient_id, s.buyer_snapshot,
           s.recipient_snapshot, s.card, s.terms_version,
           (SELECT min(n.scheduled_date)::text FROM subscription_delivery n
             WHERE n.subscription_id = d.subscription_id AND n.seq > d.seq
               AND n.status <> 'cancelled') AS next_date
    FROM subscription_delivery d
    JOIN subscription s ON s.id = d.subscription_id
    JOIN country c ON c.id = s.destination_country_id
    WHERE d.id = ${deliveryId}
    FOR UPDATE OF d SKIP LOCKED`);
  return row === undefined ? null : DeliveryRow.parse(row);
}

/** True when `date` is within the lead of `now` in `timeZone` (spec 049 §13 Q10). */
export function isDue(date: string, now: Date, timeZone: string): boolean {
  return date <= addDays(zonedDate(now, timeZone), PLAN_LEAD_DAYS);
}

type Rescheduled =
  | { readonly kind: "unchanged" }
  | { readonly kind: "moved"; readonly to: string }
  | { readonly kind: "refused" };

/** Moves a date that stopped being standard forward, keeping the 14-day gap (AC-16). */
async function recheckDate(
  executor: OrderExecutor,
  delivery: Delivery,
): Promise<Rescheduled> {
  const country = delivery.iso2 as CountryIso2;
  const sources = await standardDateSources(
    country,
    delivery.scheduled_date,
    62,
  );
  if (isStandardDate(country, delivery.scheduled_date, sources)) {
    return { kind: "unchanged" };
  }
  const latest =
    delivery.next_date === null
      ? undefined
      : addDays(delivery.next_date, -PLAN_MIN_GAP_DAYS);
  const to = nextStandardDate(
    country,
    delivery.scheduled_date,
    sources,
    latest,
  );
  if (
    to === null ||
    (delivery.next_date !== null &&
      daysBetween(to, delivery.next_date) < PLAN_MIN_GAP_DAYS)
  ) {
    return { kind: "refused" };
  }
  await executor.execute(sql`
    UPDATE subscription_delivery SET scheduled_date = ${to}::date WHERE id = ${delivery.id}`);
  await appendEventWith(
    executor,
    delivery.subscription_id,
    "delivery.rescheduled",
    MATERIALISE_ACTOR,
    {
      delivery_id: delivery.id,
      from_date: delivery.scheduled_date,
      to_date: to,
    },
  );
  return { kind: "moved", to };
}

/** The order of one delivery: the plan's parties and the delivery's locked money. */
function orderInputOf(delivery: Delivery, deliveryDate: string) {
  const fx = delivery.fx_rate_snapshot;
  const converted = fx.baseCurrency !== delivery.currency_code;
  const rateBp = delivery.vat_breakdown[0]?.rateBp ?? 0;
  return {
    mode: delivery.mode,
    localeCode: delivery.locale_code,
    customerId: delivery.customer_id,
    recipientId: delivery.recipient_id,
    destinationCountryId: delivery.destination_country_id,
    ...(delivery.recipient_snapshot.postcode === undefined
      ? {}
      : { destinationPostcode: delivery.recipient_snapshot.postcode }),
    deliveryDate,
    buyerCurrency: delivery.currency_code,
    buyerTotalMinor: delivery.amount_minor,
    ...(converted && fx.ratePpm !== undefined ? { fxRatePpm: fx.ratePpm } : {}),
    baseCurrency: fx.baseCurrency,
    baseTotalMinor: converted ? fx.basePerDeliveryMinor : delivery.amount_minor,
    vatBreakdown: delivery.vat_breakdown,
    ...(delivery.mode === "live" && delivery.terms_version !== null
      ? { termsVersion: delivery.terms_version }
      : {}),
    buyerSnapshot: delivery.buyer_snapshot,
    recipientSnapshot: { ...delivery.recipient_snapshot, ...delivery.card },
    lines: [
      {
        kind: "product" as const,
        productId: delivery.product_id,
        tierKey: delivery.tier_key,
        qty: 1,
        unitRetailMinor: delivery.amount_minor,
        vatRateBp: rateBp,
      },
    ],
    actor: MATERIALISE_ACTOR,
    funding: "subscription" as const,
    subscriptionDeliveryId: delivery.id,
  };
}

/** `materialiseOne` inside an open transaction (the file header). */
export async function materialiseOneWith(
  executor: OrderExecutor,
  deliveryId: string,
  now: Date,
  alert: AlertRaiser = raiseLegacyAlert,
): Promise<MaterialiseResult> {
  const delivery = await lockDelivery(executor, deliveryId);
  if (delivery === null) return { skipped: "already" };
  if (delivery.status === "materialised") return { skipped: "already" };
  if (delivery.status === "cancelled") return { skipped: "cancelled" };
  if (delivery.plan_status !== "active") return { skipped: "plan_not_active" };
  if (!isDue(delivery.scheduled_date, now, delivery.iana_zone)) {
    return { skipped: "not_due" };
  }
  const checked = await recheckDate(executor, delivery);
  if (checked.kind === "refused") {
    alert("subscription.reschedule_refused", {
      subscription_id: delivery.subscription_id,
      delivery_id: delivery.id,
    });
    return { skipped: "reschedule_refused" };
  }
  const date = checked.kind === "moved" ? checked.to : delivery.scheduled_date;
  if (!isDue(date, now, delivery.iana_zone)) return { skipped: "not_due" };

  const { orderId } = await orderService.place(orderInputOf(delivery, date), {
    executor,
  });
  await orderService.transition(
    orderId,
    "order.captured",
    MATERIALISE_ACTOR,
    {
      mode: delivery.mode,
      funding: "subscription",
      subscription_id: delivery.subscription_id,
      delivery_id: delivery.id,
    },
    { executor },
  );
  await executor.execute(sql`
    UPDATE subscription_delivery SET status = 'materialised', order_id = ${orderId}
    WHERE id = ${delivery.id}`);
  await appendEventWith(
    executor,
    delivery.subscription_id,
    "delivery.materialised",
    MATERIALISE_ACTOR,
    {
      delivery_id: delivery.id,
      order_id: orderId,
      seq: delivery.seq,
    },
  );
  logger.info(
    {
      subscription_id: delivery.subscription_id,
      delivery_id: delivery.id,
      order_id: orderId,
      mode: delivery.mode,
    },
    "delivery_materialised",
  );
  return { orderId };
}

/** `materialiseOne(deliveryId)` in its own transaction (spec 049 §5.2's signature). */
export async function materialiseOne(
  deliveryId: string,
  now: Date = new Date(),
  deps: MaterialiseDeps = {},
): Promise<MaterialiseResult> {
  return withExecutor(deps, "subscriptions.materialise", (executor) =>
    materialiseOneWith(executor, deliveryId, now, deps.alert),
  );
}

export interface MaterialiseCounts {
  readonly materialised: number;
  readonly skipped: number;
}

/** The scheduled deliveries of active plans due by `now` in their destination's zone. */
export async function dueDeliveries(
  executor: OrderExecutor,
  now: Date,
): Promise<string[]> {
  const rows = await executor.execute(sql`
    SELECT d.id FROM subscription_delivery d
    JOIN subscription s ON s.id = d.subscription_id
    JOIN country c ON c.id = s.destination_country_id
    WHERE d.status = 'scheduled' AND s.status = 'active'
      AND d.scheduled_date <= (${now.toISOString()}::timestamptz AT TIME ZONE c.iana_zone)::date
                              + ${PLAN_LEAD_DAYS}::int
    ORDER BY d.scheduled_date, d.id`);
  return rows.map((row) => z.uuid().parse(row["id"]));
}

/**
 * The `subscription.materialise` job (hourly): every due delivery, each in its own transaction,
 * through `transaction` (one per delivery; the system context by default).
 */
export async function materialiseDue(
  now: Date = new Date(),
  deps: MaterialiseDeps & {
    readonly transaction?: <T>(
      fn: (executor: OrderExecutor) => Promise<T>,
    ) => Promise<T>;
  } = {},
): Promise<MaterialiseCounts> {
  const transaction =
    deps.transaction ??
    (<T>(fn: (executor: OrderExecutor) => Promise<T>) =>
      withExecutor(undefined, "subscriptions.materialise", fn));
  const ids = await transaction((executor) => dueDeliveries(executor, now));
  let materialised = 0;
  let skipped = 0;
  for (const id of ids) {
    const result = await transaction((executor) =>
      materialiseOneWith(executor, id, now, deps.alert),
    );
    if ("orderId" in result) {
      materialised += 1;
    } else {
      skipped += 1;
      logger.info(
        { delivery_id: id, reason: result.skipped },
        "materialise_skipped",
      );
    }
  }
  return { materialised, skipped };
}
