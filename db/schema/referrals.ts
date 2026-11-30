/**
 * Drizzle definitions for the referral tables: `referral_programme`, `referral_setting`,
 * `referral_code`, `referral`, `store_credit_grant`, `store_credit_movement` and
 * `order_reduction` (spec 050 §5.1, §5.2 item 1; migration `0056_referrals.sql`; TASK-484).
 *
 * The typed mirror of the migration. What the database holds that Drizzle does not model: the
 * deferred `store_credit_balance_check` (a grant's remaining amount between 0 and its amount),
 * `store_credit_immutable` (the ledger is append-only), `order_reduction_total_check`, the
 * partial unique index `referral_friend_once` and the view `store_credit_balance`.
 *
 * Money is integer minor units beside its currency. RLS: staff only (`admin`, `system`).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth.ts";
import { customer } from "./customers.ts";
import { currency } from "./geo.ts";
import { order, purchase } from "./orders.ts";

export const referralProgramme = pgTable(
  "referral_programme",
  {
    id: boolean("id").primaryKey().default(true),
    creditValidMonths: smallint("credit_valid_months").notNull().default(6),
    maxRewardsPerReferrer: smallint("max_rewards_per_referrer")
      .notNull()
      .default(10),
    maxCreditShareBp: integer("max_credit_share_bp").notNull().default(5000),
    cookieDays: smallint("cookie_days").notNull().default(30),
    maxFriendUsesPerCodeDay: smallint("max_friend_uses_per_code_day")
      .notNull()
      .default(20),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [check("referral_programme_id_check", sql`${table.id}`)],
);

export const referralSetting = pgTable(
  "referral_setting",
  {
    currencyCode: text("currency_code")
      .primaryKey()
      .references(() => currency.code, { onDelete: "restrict" }),
    rewardMinor: bigint("reward_minor", { mode: "bigint" }).notNull(),
    minOrderMinor: bigint("min_order_minor", { mode: "bigint" }).notNull(),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "restrict",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check("referral_setting_reward_minor_check", sql`${table.rewardMinor} > 0`),
    check(
      "referral_setting_min_order_check",
      sql`${table.minOrderMinor} > ${table.rewardMinor}`,
    ),
  ],
);

export const referralCode = pgTable("referral_code", {
  id: uuid("id").primaryKey().defaultRandom(),
  customerId: uuid("customer_id")
    .notNull()
    .unique("referral_code_customer_id_key")
    .references(() => customer.id, { onDelete: "restrict" }),
  code: text("code").notNull().unique("referral_code_code_key"),
  currencyCode: text("currency_code")
    .notNull()
    .references(() => currency.code, { onDelete: "restrict" }),
  status: text("status").notNull().default("active"),
  disabledReason: text("disabled_reason"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const referral = pgTable(
  "referral",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    referralCodeId: uuid("referral_code_id")
      .notNull()
      .references(() => referralCode.id, { onDelete: "restrict" }),
    referrerCustomerId: uuid("referrer_customer_id")
      .notNull()
      .references(() => customer.id, { onDelete: "restrict" }),
    friendCustomerId: uuid("friend_customer_id")
      .notNull()
      .references(() => customer.id, { onDelete: "restrict" }),
    purchaseId: uuid("purchase_id")
      .notNull()
      .unique("referral_purchase_id_key"),
    mode: text("mode").notNull(),
    currencyCode: text("currency_code").notNull(),
    friendReductionMinor: bigint("friend_reduction_minor", {
      mode: "bigint",
    }).notNull(),
    minOrderMinor: bigint("min_order_minor", { mode: "bigint" }).notNull(),
    rewardMinor: bigint("reward_minor", { mode: "bigint" }).notNull(),
    rewardCurrencyCode: text("reward_currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    status: text("status").notNull().default("pending"),
    endReason: text("end_reason"),
    signals: text("signals")
      .array()
      .notNull()
      .default(sql`'{}'`),
    rewardedAt: timestamp("rewarded_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "referral_purchase_fkey",
      columns: [table.purchaseId, table.currencyCode, table.mode],
      foreignColumns: [purchase.id, purchase.buyerCurrencyCode, purchase.mode],
    }).onDelete("restrict"),
    check(
      "referral_not_self_check",
      sql`${table.referrerCustomerId} <> ${table.friendCustomerId}`,
    ),
    index("referral_referrer_customer_id_idx").on(table.referrerCustomerId),
    index("referral_code_created_idx").on(
      table.referralCodeId,
      table.createdAt,
    ),
  ],
);

export const storeCreditGrant = pgTable(
  "store_credit_grant",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customer.id, { onDelete: "restrict" }),
    mode: text("mode").notNull(),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    source: text("source").notNull(),
    referralId: uuid("referral_id")
      .unique("store_credit_grant_referral_id_key")
      .references(() => referral.id, { onDelete: "restrict" }),
    restoredFromOrderId: uuid("restored_from_order_id")
      .unique("store_credit_grant_restored_from_order_id_key")
      .references(() => order.id, { onDelete: "restrict" }),
    grantedAt: timestamp("granted_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("store_credit_grant_id_currency_code_key").on(
      table.id,
      table.currencyCode,
    ),
    check(
      "store_credit_grant_amount_minor_check",
      sql`${table.amountMinor} > 0`,
    ),
    index("store_credit_grant_customer_idx").on(
      table.customerId,
      table.mode,
      table.currencyCode,
      table.expiresAt,
    ),
  ],
);

export const storeCreditMovement = pgTable(
  "store_credit_movement",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    grantId: uuid("grant_id").notNull(),
    currencyCode: text("currency_code").notNull(),
    kind: text("kind").notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    orderId: uuid("order_id"),
    purchaseId: uuid("purchase_id").references(() => purchase.id, {
      onDelete: "restrict",
    }),
    actor: text("actor").notNull(),
    idempotencyKey: text("idempotency_key")
      .notNull()
      .unique("store_credit_movement_idempotency_key_key"),
    occurredAt: timestamp("occurred_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "store_credit_movement_grant_fkey",
      columns: [table.grantId, table.currencyCode],
      foreignColumns: [storeCreditGrant.id, storeCreditGrant.currencyCode],
    }).onDelete("restrict"),
    foreignKey({
      name: "store_credit_movement_order_fkey",
      columns: [table.orderId, table.currencyCode],
      foreignColumns: [order.id, order.buyerCurrencyCode],
    }).onDelete("restrict"),
    check(
      "store_credit_movement_sign_check",
      sql`(${table.kind} = 'release') = (${table.amountMinor} > 0)`,
    ),
    index("store_credit_movement_grant_id_idx").on(table.grantId),
  ],
);

export const orderReduction = pgTable(
  "order_reduction",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id").notNull(),
    kind: text("kind").notNull(),
    sourceId: uuid("source_id").notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currencyCode: text("currency_code").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("order_reduction_order_id_kind_key").on(table.orderId, table.kind),
    foreignKey({
      name: "order_reduction_order_fkey",
      columns: [table.orderId, table.currencyCode],
      foreignColumns: [order.id, order.buyerCurrencyCode],
    }).onDelete("restrict"),
    check("order_reduction_amount_minor_check", sql`${table.amountMinor} > 0`),
  ],
);
