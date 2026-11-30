/**
 * What the plan status page shows (spec 049 §2 "What the buyer sees", §5.2 `queries.ts`
 * `planStatusView`; AC-21; TASK-483).
 *
 * The reference, the product and size, the destination city, the status, what was paid, every
 * succeeded refund against the plan's payment, and every delivery with its date ("moved from" its
 * original date where moved), its state and, once it is an order, that order's buyer projection
 * and id (the page turns the id into a tracking link). No recipient name, street, phone or card
 * message is read: the city is the only field taken from the recipient snapshot (spec 018 AC-4's
 * rule). Validated at the database boundary with Zod.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import {
  type BuyerStep,
  type EngineConnection,
  buyerStep,
  withExecutor,
} from "@/modules/orders";

import { planReference } from "./token";

const PlanRow = z.object({
  id: z.uuid(),
  status: z.enum([
    "pending_payment",
    "active",
    "completed",
    "cancelled",
    "expired",
  ]),
  locale_code: z.string(),
  country_iso: z.string().length(2),
  sku: z.string(),
  tier_key: z.string(),
  deliveries_total: z.coerce.number().int(),
  total_minor: z.coerce.number().int(),
  currency_code: z.custom<CurrencyCode>(
    (value) => typeof value === "string" && isCurrencyCode(value),
  ),
  city: z.string().nullable(),
  paid_at: z.coerce.date().nullable(),
  cancelled_at: z.coerce.date().nullable(),
});

const DeliveryRow = z.object({
  seq: z.coerce.number().int(),
  scheduled_date: z.string(),
  original_date: z.string(),
  status: z.enum(["scheduled", "materialised", "cancelled"]),
  order_id: z.uuid().nullable(),
  buyer_projection: z.string().nullable(),
});

const RefundRow = z.object({
  amount_minor: z.coerce.number().int().positive(),
  succeeded_at: z.coerce.date(),
});

export interface PlanStatusDelivery {
  readonly seq: number;
  readonly date: string;
  /** The date bought, present only when the delivery was moved. */
  readonly movedFrom?: string;
  /** `scheduled` or `cancelled` before it is an order, then the order's buyer step. */
  readonly state: "scheduled" | "cancelled" | BuyerStep;
  readonly orderId?: string;
}

export interface PlanStatusView {
  readonly subscriptionId: string;
  readonly reference: string;
  readonly status: z.infer<typeof PlanRow>["status"];
  readonly localeCode: string;
  readonly countryIso: string;
  readonly sku: string;
  readonly tierKey: string;
  readonly city: string | null;
  readonly deliveryCount: number;
  readonly paid: {
    readonly amountMinor: number;
    readonly currency: CurrencyCode;
  };
  readonly paidAt: Date | null;
  readonly refunds: readonly {
    readonly amountMinor: number;
    readonly succeededAt: Date;
  }[];
  readonly deliveries: readonly PlanStatusDelivery[];
}

/** The plan's status view, or `null` when no plan has `subscriptionId`. */
export async function planStatusView(
  subscriptionId: string,
  options: EngineConnection = {},
): Promise<PlanStatusView | null> {
  const id = z.uuid().parse(subscriptionId);
  return withExecutor(
    options,
    "subscriptions.status_view",
    async (executor) => {
      const [plan] = await executor.execute(sql`
      SELECT s.id, s.status, s.locale_code, c.iso2 AS country_iso, p.sku, s.tier_key,
             s.deliveries_total, s.total_minor, s.currency_code,
             s.recipient_snapshot->>'city' AS city, s.paid_at, s.cancelled_at
      FROM subscription s
      JOIN country c ON c.id = s.destination_country_id
      JOIN product p ON p.id = s.product_id
      WHERE s.id = ${id}`);
      if (plan === undefined) return null;
      const row = PlanRow.parse(plan);
      const deliveries = (
        await executor.execute(sql`
        SELECT d.seq, d.scheduled_date::text AS scheduled_date,
               d.original_date::text AS original_date, d.status, d.order_id,
               os.buyer_projection
        FROM subscription_delivery d
        LEFT JOIN "order" o ON o.id = d.order_id
        LEFT JOIN order_status os ON os.key = o.status
        WHERE d.subscription_id = ${id}
        ORDER BY d.seq`)
      ).map((raw) => DeliveryRow.parse(raw));
      const refunds = (
        await executor.execute(sql`
        SELECT r.amount_minor, r.succeeded_at
        FROM refund r JOIN payment p ON p.id = r.payment_id
        WHERE p.subscription_id = ${id} AND r.status = 'succeeded'
        ORDER BY r.succeeded_at, r.id`)
      ).map((raw) => RefundRow.parse(raw));
      return {
        subscriptionId: row.id,
        reference: planReference(row.id),
        status: row.status,
        localeCode: row.locale_code,
        countryIso: row.country_iso,
        sku: row.sku,
        tierKey: row.tier_key,
        city: row.city,
        deliveryCount: row.deliveries_total,
        paid: { amountMinor: row.total_minor, currency: row.currency_code },
        paidAt: row.paid_at,
        refunds: refunds.map((refund) => ({
          amountMinor: refund.amount_minor,
          succeededAt: refund.succeeded_at,
        })),
        deliveries: deliveries.map((delivery) => ({
          seq: delivery.seq,
          date: delivery.scheduled_date,
          ...(delivery.original_date === delivery.scheduled_date
            ? {}
            : { movedFrom: delivery.original_date }),
          state:
            delivery.status === "materialised" &&
            delivery.buyer_projection !== null
              ? buyerStep(delivery.buyer_projection)
              : delivery.status === "cancelled"
                ? "cancelled"
                : "scheduled",
          ...(delivery.order_id === null ? {} : { orderId: delivery.order_id }),
        })),
      };
    },
  );
}
