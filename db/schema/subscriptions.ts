/**
 * Monthly flowers (spec 049 §5.1; migration `0052_subscriptions`; TASK-481): the plan, its
 * deliveries, the plan's transition table and its append-only events. Staff only (`db/rls.ts`).
 */
import { sql } from "drizzle-orm";
import {
  char,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
  date,
  bigint,
} from "drizzle-orm/pg-core";

import { product } from "./catalog.ts";
import { customer, recipient } from "./customers.ts";
import { country, currency } from "./geo.ts";
import { locale } from "./i18n.ts";
import { order } from "./orders.ts";
import { refund } from "./payments.ts";

export const subscriptionModes = ["test", "live"] as const;
export const subscriptionStatuses = [
  "pending_payment",
  "active",
  "completed",
  "cancelled",
  "expired",
] as const;
export const subscriptionDeliveryStatuses = [
  "scheduled",
  "materialised",
  "cancelled",
] as const;
export const subscriptionEventTypes = [
  "subscription.paid",
  "subscription.expired",
  "subscription.completed",
  "subscription.cancelled",
  "delivery.materialised",
  "delivery.rescheduled",
  "delivery.cancelled",
  "delivery.refunded",
] as const;

const tz = { withTimezone: true } as const;

export const subscription = pgTable(
  "subscription",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mode: text("mode", { enum: subscriptionModes }).notNull(),
    status: text("status", { enum: subscriptionStatuses }).notNull(),
    localeCode: text("locale_code").notNull(),
    destinationCountryId: uuid("destination_country_id").notNull(),
    productId: uuid("product_id").notNull(),
    tierKey: text("tier_key").notNull(),
    deliveriesTotal: smallint("deliveries_total").notNull(),
    perDeliveryMinor: bigint("per_delivery_minor", {
      mode: "bigint",
    }).notNull(),
    totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
    currencyCode: char("currency_code", { length: 3 }).notNull(),
    discountBp: integer("discount_bp").notNull().default(0),
    fxRateSnapshot: jsonb("fx_rate_snapshot").notNull(),
    supplyModel: text("supply_model").notNull(),
    customerId: uuid("customer_id").notNull(),
    recipientId: uuid("recipient_id").notNull(),
    buyerSnapshot: jsonb("buyer_snapshot").notNull(),
    recipientSnapshot: jsonb("recipient_snapshot"),
    card: jsonb("card"),
    termsVersion: text("terms_version"),
    publicToken: text("public_token").notNull(),
    tokenVersion: smallint("token_version").notNull().default(1),
    createdAt: timestamp("created_at", tz).notNull().defaultNow(),
    paidAt: timestamp("paid_at", tz),
    cancelledAt: timestamp("cancelled_at", tz),
    completedAt: timestamp("completed_at", tz),
    expiredAt: timestamp("expired_at", tz),
    redactedAt: timestamp("redacted_at", tz),
  },
  (table) => [
    unique("subscription_public_token_key").on(table.publicToken),
    unique("subscription_id_currency_code_key").on(
      table.id,
      table.currencyCode,
    ),
    foreignKey({
      name: "subscription_locale_code_fk",
      columns: [table.localeCode],
      foreignColumns: [locale.code],
    }).onDelete("restrict"),
    foreignKey({
      name: "subscription_destination_country_id_fk",
      columns: [table.destinationCountryId],
      foreignColumns: [country.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "subscription_product_id_fk",
      columns: [table.productId],
      foreignColumns: [product.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "subscription_currency_code_fk",
      columns: [table.currencyCode],
      foreignColumns: [currency.code],
    }).onDelete("restrict"),
    foreignKey({
      name: "subscription_customer_id_fk",
      columns: [table.customerId],
      foreignColumns: [customer.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "subscription_recipient_id_fk",
      columns: [table.recipientId],
      foreignColumns: [recipient.id],
    }).onDelete("restrict"),
    check("subscription_mode_check", sql`${table.mode} in ('test', 'live')`),
    check(
      "subscription_status_check",
      sql`${table.status} in ('pending_payment', 'active', 'completed', 'cancelled', 'expired')`,
    ),
    check(
      "subscription_deliveries_total_check",
      sql`${table.deliveriesTotal} in (3, 6, 12)`,
    ),
    check(
      "subscription_per_delivery_minor_check",
      sql`${table.perDeliveryMinor} > 0`,
    ),
    check(
      "subscription_total_check",
      sql`${table.totalMinor} = ${table.perDeliveryMinor} * ${table.deliveriesTotal}`,
    ),
    check(
      "subscription_discount_bp_check",
      sql`${table.discountBp} between 0 and 5000`,
    ),
    check(
      "subscription_supply_model_check",
      sql`${table.supplyModel} in ('principal', 'agent')`,
    ),
    check(
      "subscription_terms_check",
      sql`${table.mode} <> 'live' or ${table.termsVersion} is not null`,
    ),
    check(
      "subscription_public_token_check",
      sql`${table.publicToken} ~ '^[A-Za-z0-9_-]{22}$'`,
    ),
    check("subscription_token_version_check", sql`${table.tokenVersion} >= 1`),
    index("subscription_status_idx").on(table.status),
    index("subscription_customer_id_idx").on(table.customerId),
  ],
);

export const subscriptionDelivery = pgTable(
  "subscription_delivery",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id").notNull(),
    seq: smallint("seq").notNull(),
    scheduledDate: date("scheduled_date", { mode: "string" }).notNull(),
    originalDate: date("original_date", { mode: "string" }).notNull(),
    status: text("status", { enum: subscriptionDeliveryStatuses })
      .notNull()
      .default("scheduled"),
    orderId: uuid("order_id"),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currencyCode: char("currency_code", { length: 3 }).notNull(),
    vatBreakdown: jsonb("vat_breakdown").notNull(),
    refundId: uuid("refund_id"),
    cancelledAt: timestamp("cancelled_at", tz),
  },
  (table) => [
    unique("subscription_delivery_order_id_key").on(table.orderId),
    unique("subscription_delivery_subscription_id_seq_key").on(
      table.subscriptionId,
      table.seq,
    ),
    unique("subscription_delivery_subscription_id_scheduled_date_key").on(
      table.subscriptionId,
      table.scheduledDate,
    ),
    foreignKey({
      name: "subscription_delivery_subscription_fk",
      columns: [table.subscriptionId, table.currencyCode],
      foreignColumns: [subscription.id, subscription.currencyCode],
    }).onDelete("restrict"),
    foreignKey({
      name: "subscription_delivery_order_id_fk",
      columns: [table.orderId],
      foreignColumns: [order.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "subscription_delivery_refund_id_fk",
      columns: [table.refundId],
      foreignColumns: [refund.id],
    }).onDelete("restrict"),
    check(
      "subscription_delivery_seq_check",
      sql`${table.seq} between 1 and 12`,
    ),
    check(
      "subscription_delivery_status_check",
      sql`${table.status} in ('scheduled', 'materialised', 'cancelled')`,
    ),
    check(
      "subscription_delivery_order_check",
      sql`(${table.status} = 'materialised') = (${table.orderId} is not null)`,
    ),
    check(
      "subscription_delivery_cancelled_check",
      sql`(${table.status} = 'cancelled') = (${table.cancelledAt} is not null)`,
    ),
    check(
      "subscription_delivery_amount_minor_check",
      sql`${table.amountMinor} > 0`,
    ),
    check(
      "subscription_delivery_vat_breakdown_check",
      sql`jsonb_typeof(${table.vatBreakdown}) = 'array'`,
    ),
    index("subscription_delivery_due_idx")
      .on(table.scheduledDate)
      .where(sql`status = 'scheduled'`),
  ],
);

export const subscriptionTransition = pgTable(
  "subscription_transition",
  {
    fromStatus: text("from_status").notNull(),
    event: text("event").notNull(),
    toStatus: text("to_status").notNull(),
    allowedActors: text("allowed_actors").array().notNull(),
  },
  (table) => [
    primaryKey({
      name: "subscription_transition_pkey",
      columns: [table.fromStatus, table.event],
    }),
    check(
      "subscription_transition_allowed_actors_check",
      sql`cardinality(${table.allowedActors}) > 0`,
    ),
  ],
);

export const subscriptionEvent = pgTable(
  "subscription_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id").notNull(),
    seq: integer("seq").notNull(),
    type: text("type", { enum: subscriptionEventTypes }).notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    actor: text("actor").notNull(),
    payload: jsonb("payload")
      .notNull()
      .default(sql`'{}'::jsonb`),
    occurredAt: timestamp("occurred_at", tz).notNull().defaultNow(),
  },
  (table) => [
    unique("subscription_event_subscription_id_seq_key").on(
      table.subscriptionId,
      table.seq,
    ),
    foreignKey({
      name: "subscription_event_subscription_id_fk",
      columns: [table.subscriptionId],
      foreignColumns: [subscription.id],
    }).onDelete("restrict"),
    check(
      "subscription_event_type_check",
      sql.raw(
        `type in (${subscriptionEventTypes.map((type) => `'${type}'`).join(", ")})`,
      ),
    ),
  ],
);
