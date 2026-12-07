/**
 * Drizzle definitions for the `payments` tables — `payment`, `refund`, `payment_dispute` and
 * `webhook_inbox` (spec 002 §5.1 "`payments`", §8, §14 A7; `plan/01` §9; migrations
 * `0007_orders_payments.sql` (TASK-019), `0017_payments_a7.sql` (spec 013, TASK-254) and
 * `0026_payment_purchase.sql` (TASK-350)).
 *
 * The typed mirror of the migration. What to read off this file:
 *
 *  - **a payment is in its purchase's currency, a refund in its payment's** — both reference
 *    their parent by its id and currency, so a mismatch is a foreign-key violation (AC-5);
 *  - **store before process** — `webhookInbox` is unique on `(provider, event_id)`, so a provider's
 *    retry is a duplicate key, never a second side effect (spec 013 processes the rows);
 *  - **A7** — a payment row exists `pending` before the provider call (no `provider_ref` or
 *    `method` yet), a refund `requested` before it; a dispute is in its payment's currency. The
 *    hold-only columns ship empty (spec 013 §14);
 *  - **one payment per purchase** (`0026_payment_purchase`, spec 013 §14 A-founder-2026-10-22
 *    item 2) — a payment references its purchase by `(purchase_id, currency_code)`, one live
 *    payment per purchase; a refund names its order, and `(order_id, purchase_id)` plus
 *    `(payment_id, purchase_id)` make "an order of the purchase its payment paid for" a key.
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { currency } from "./geo.ts";
import { timestamps } from "./i18n.ts";
import { order, purchase } from "./orders.ts";
import { subscription } from "./subscriptions.ts";

/** `payment.provider`: `airwallex` from `0065_payments_fallback` (spec 014 §5.1 item 1). */
export const paymentProviders = ["stripe", "mollie", "airwallex"] as const;

/** `payment_balance_txn.provider` (spec 030b §5.1): the balance facts are Stripe's; 0065 left it. */
export const balanceTxnProviders = ["stripe", "mollie"] as const;

/** `webhook_inbox.provider`: the payment providers, and Resend from `0030` (spec 016 §5.1). */
export const webhookInboxProviders = [...paymentProviders, "resend"] as const;

/** `payment.status`: §5.1 leaves it open; AC-7 needs a list. A7.3 adds `processing`. */
export const paymentStatuses = [
  "pending",
  "requires_action",
  "processing",
  "authorised",
  "captured",
  "failed",
  "cancelled",
] as const;

/** `refund.status`. `succeeded` is the value A6.4 shows the buyer beside "closed". A7.4 adds `requested`. */
export const refundStatuses = [
  "requested",
  "pending",
  "succeeded",
  "failed",
  "cancelled",
] as const;

/** `payment.capture_method` (A7.3). Every launch payment is `automatic` (spec 013 §14). */
export const captureMethods = ["manual", "automatic"] as const;

/** `refund.reason` (A7.4): internal, never rendered to a buyer (spec 013 §5.3). */
export const refundReasons = [
  "buyer_cancel",
  "no_partner",
  "authorisation_lapsing",
  "redelivery_failed",
  "addon_missing",
  "late_delivery",
  "substitution_complaint",
  "quality",
  "goodwill",
  "duplicate",
  "other",
] as const;

/** `payment_dispute.status` (A7.5). */
export const disputeStatuses = ["open", "won", "lost", "closed"] as const;

/** `webhook_inbox.status` (A7.6). */
export const webhookInboxStatuses = [
  "received",
  "processed",
  "ignored",
  "failed",
  "dead",
] as const;

function valueList(values: readonly string[]): string {
  return `(${values.map((value) => `'${value}'`).join(", ")})`;
}

const CURRENCY_PATTERN = "^[A-Z]{3}$";

export const payment = pgTable(
  "payment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    providerRef: text("provider_ref"),
    status: text("status").notNull(),
    method: text("method"),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    threeDsOutcome: text("three_ds_outcome"),
    riskScore: smallint("risk_score"),
    capturedAt: timestamp("captured_at", { withTimezone: true }),
    ...timestamps,
    livemode: boolean("livemode").notNull(),
    captureMethod: text("capture_method"),
    amountCapturedMinor: bigint("amount_captured_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    amountRefundedMinor: bigint("amount_refunded_minor", { mode: "bigint" })
      .notNull()
      .default(sql`0`),
    authorisedAt: timestamp("authorised_at", { withTimezone: true }),
    authExpiresAt: timestamp("auth_expires_at", { withTimezone: true }),
    failedAt: timestamp("failed_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    lastDeclineCode: text("last_decline_code"),
    lastDeclineRef: text("last_decline_ref"),
    cardBrand: text("card_brand"),
    cardLast4: char("card_last4", { length: 4 }),
    // `0026_payment_purchase` (spec 013 §14 A-founder-2026-10-22 item 2, TASK-350): the payment
    // belongs to the purchase, in its currency; `order_id` is gone.
    purchaseId: uuid("purchase_id"),
    // `0052_subscriptions` (spec 049 §5.1, TASK-481): or the prepaid plan it pays for; a payment
    // pays for exactly one of the two.
    subscriptionId: uuid("subscription_id"),
    /** Spec 050 §5.1 (`0056_referrals`): HMAC-SHA256 of the card fingerprint, never the raw value. */
    cardFingerprintHmac: text("card_fingerprint_hmac"),
  },
  (table) => [
    unique("payment_provider_ref_key").on(table.providerRef),
    unique("payment_id_subscription_id_key").on(table.id, table.subscriptionId),
    foreignKey({
      name: "payment_subscription_fkey",
      columns: [table.subscriptionId, table.currencyCode],
      foreignColumns: [subscription.id, subscription.currencyCode],
    }).onDelete("restrict"),
    check(
      "payment_subject_check",
      sql`num_nonnulls(${table.purchaseId}, ${table.subscriptionId}) = 1`,
    ),
    unique("payment_id_currency_code_key").on(table.id, table.currencyCode),
    unique("payment_id_purchase_id_key").on(table.id, table.purchaseId),
    foreignKey({
      name: "payment_purchase_fkey",
      columns: [table.purchaseId, table.currencyCode],
      foreignColumns: [purchase.id, purchase.buyerCurrencyCode],
    }).onDelete("restrict"),
    check(
      "payment_provider_check",
      sql.raw(`provider in ${valueList(paymentProviders)}`),
    ),
    check(
      "payment_status_check",
      sql.raw(`status in ${valueList(paymentStatuses)}`),
    ),
    check("payment_method_check", sql.raw(`method ~ '^[a-z][a-z0-9_]*$'`)),
    check("payment_amount_minor_check", sql`${table.amountMinor} > 0`),
    check(
      "payment_currency_code_check",
      sql.raw(`currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
    check(
      "payment_risk_score_check",
      sql`${table.riskScore} between 0 and 100`,
    ),
    check(
      "payment_captured_check",
      sql`${table.status} <> 'captured' or ${table.capturedAt} is not null`,
    ),
    check(
      "payment_provider_ref_required_check",
      sql`${table.providerRef} is not null or ${table.status} in ('pending', 'failed')`,
    ),
    check(
      "payment_method_required_check",
      sql`${table.method} is not null or ${table.status} in ('pending', 'failed')`,
    ),
    check(
      "payment_capture_method_check",
      sql.raw(`capture_method in ${valueList(captureMethods)}`),
    ),
    check(
      "payment_amount_captured_minor_check",
      sql`${table.amountCapturedMinor} between 0 and ${table.amountMinor}`,
    ),
    check(
      "payment_amount_refunded_minor_check",
      sql`${table.amountRefundedMinor} between 0 and ${table.amountCapturedMinor}`,
    ),
    check("payment_attempts_check", sql`${table.attempts} >= 0`),
    // `0056_referrals` (spec 050 §5.1, TASK-484): the HMAC's shape and its lookup index.
    check(
      "payment_card_fingerprint_hmac_check",
      sql.raw("card_fingerprint_hmac ~ '^[0-9a-f]{64}$'"),
    ),
    index("payment_card_fingerprint_hmac_idx")
      .on(table.cardFingerprintHmac)
      .where(sql`card_fingerprint_hmac is not null`),
    index("payment_purchase_id_idx").on(table.purchaseId),
    // `0065_payments_fallback` (spec 014 §5.1 item 5): the ledger check and the silence monitor.
    index("payment_provider_created_at_idx").on(
      table.provider,
      table.createdAt,
    ),
    // `0039_finance_crm_030b` (spec 030b §5.1): the finance date-range scan.
    index("payment_captured_at_idx").on(table.capturedAt),
    uniqueIndex("payment_one_live_per_purchase_idx")
      .on(table.purchaseId)
      .where(sql`status not in ('cancelled', 'failed')`),
    uniqueIndex("payment_one_live_per_subscription_idx")
      .on(table.subscriptionId)
      .where(
        sql`subscription_id is not null and status not in ('cancelled', 'failed')`,
      ),
  ],
);

export const refund = pgTable(
  "refund",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id").notNull(),
    providerRef: text("provider_ref"),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    status: text("status").notNull(),
    ...timestamps,
    requestedBy: text("requested_by").notNull(),
    succeededAt: timestamp("succeeded_at", { withTimezone: true }),
    failureCode: text("failure_code"),
    // `0026_payment_purchase` (TASK-350): the order this refund is for, an order of the purchase
    // its payment paid for (both composite keys below), capped by `refund_order_ceiling`.
    // `0052_subscriptions` (spec 049 §5.1, TASK-481): a refund drawing on a plan's payment names
    // the plan instead of a purchase, and its order only when it refunds a materialised delivery.
    orderId: uuid("order_id"),
    purchaseId: uuid("purchase_id"),
    subscriptionId: uuid("subscription_id"),
  },
  (table) => [
    unique("refund_provider_ref_key").on(table.providerRef),
    foreignKey({
      name: "refund_payment_fkey",
      columns: [table.paymentId, table.currencyCode],
      foreignColumns: [payment.id, payment.currencyCode],
    }).onDelete("restrict"),
    foreignKey({
      name: "refund_payment_purchase_fkey",
      columns: [table.paymentId, table.purchaseId],
      foreignColumns: [payment.id, payment.purchaseId],
    }).onDelete("restrict"),
    foreignKey({
      name: "refund_order_purchase_fkey",
      columns: [table.orderId, table.purchaseId],
      foreignColumns: [order.id, order.purchaseId],
    }).onDelete("restrict"),
    foreignKey({
      name: "refund_payment_subscription_fkey",
      columns: [table.paymentId, table.subscriptionId],
      foreignColumns: [payment.id, payment.subscriptionId],
    }).onDelete("restrict"),
    check(
      "refund_subject_check",
      sql`(${table.subscriptionId} is null and ${table.orderId} is not null and ${table.purchaseId} is not null) or (${table.subscriptionId} is not null and ${table.purchaseId} is null)`,
    ),
    check("refund_amount_minor_check", sql`${table.amountMinor} > 0`),
    check(
      "refund_currency_code_check",
      sql.raw(`currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
    check(
      "refund_status_check",
      sql.raw(`status in ${valueList(refundStatuses)}`),
    ),
    check(
      "refund_provider_ref_required_check",
      sql`${table.providerRef} is not null or ${table.status} in ('requested', 'failed')`,
    ),
    check(
      "refund_reason_check",
      sql.raw(`reason in ${valueList(refundReasons)}`),
    ),
    check(
      "refund_succeeded_at_check",
      sql`(${table.status} = 'succeeded') = (${table.succeededAt} is not null)`,
    ),
    index("refund_payment_id_idx").on(table.paymentId),
    index("refund_order_id_idx").on(table.orderId),
    index("refund_subscription_id_idx")
      .on(table.subscriptionId)
      .where(sql`subscription_id is not null`),
  ],
);

export const paymentDispute = pgTable(
  "payment_dispute",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id").notNull(),
    currencyCode: text("currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    providerRef: text("provider_ref").notNull(),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull(),
    evidenceDueBy: timestamp("evidence_due_by", { withTimezone: true }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    ...timestamps,
  },
  (table) => [
    unique("payment_dispute_provider_ref_key").on(table.providerRef),
    foreignKey({
      name: "payment_dispute_payment_fkey",
      columns: [table.paymentId, table.currencyCode],
      foreignColumns: [payment.id, payment.currencyCode],
    }).onDelete("restrict"),
    check("payment_dispute_amount_minor_check", sql`${table.amountMinor} > 0`),
    check(
      "payment_dispute_currency_code_check",
      sql.raw(`currency_code ~ '${CURRENCY_PATTERN}'`),
    ),
    check(
      "payment_dispute_status_check",
      sql.raw(`status in ${valueList(disputeStatuses)}`),
    ),
    index("payment_dispute_payment_id_idx").on(table.paymentId),
  ],
);

export const webhookInbox = pgTable(
  "webhook_inbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    signatureVerified: boolean("signature_verified").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    raw: jsonb("raw").notNull(),
    ...timestamps,
    livemode: boolean("livemode"),
    eventType: text("event_type"),
    objectRef: text("object_ref"),
    status: text("status").notNull().default("received"),
    ignoreReason: text("ignore_reason"),
    lastError: text("last_error"),
  },
  (table) => [
    unique("webhook_inbox_provider_event_id_key").on(
      table.provider,
      table.eventId,
    ),
    check(
      "webhook_inbox_provider_check",
      sql.raw(`provider in ${valueList(webhookInboxProviders)}`),
    ),
    check("webhook_inbox_attempts_check", sql`${table.attempts} >= 0`),
    check(
      "webhook_inbox_processed_check",
      sql`${table.processedAt} is null or ${table.signatureVerified}`,
    ),
    check(
      "webhook_inbox_status_check",
      sql.raw(`status in ${valueList(webhookInboxStatuses)}`),
    ),
    // `0065_payments_fallback` (spec 014 §5.1 item 3): a card processor's event has its mode
    // and type; Resend's rows have neither.
    check(
      "webhook_inbox_card_provider_fields_check",
      sql`${table.provider} not in ('stripe', 'airwallex') or (${table.livemode} is not null and ${table.eventType} is not null)`,
    ),
    index("webhook_inbox_unprocessed_idx")
      .on(table.receivedAt)
      .where(sql`processed_at is null`),
  ],
);

/** `payment_balance_txn.kind` (spec 030b §5.1): `balanceKindOf` maps a reporting category here. */
export const balanceTxnKinds = [
  "charge",
  "refund",
  "refund_failure",
  "dispute",
  "dispute_reversal",
  "other",
] as const;

/**
 * `payment_balance_txn` (`0039_finance_crm_030b`, spec 030b §5.1; TASK-439): one provider balance
 * transaction per row, the fee, the settled amount and the FX of a money movement as the provider
 * reported it. Immutable (`BALANCE_TXN_IMMUTABLE`); staff only; no personal data.
 */
export const paymentBalanceTxn = pgTable(
  "payment_balance_txn",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payment.id, { onDelete: "restrict" }),
    refundId: uuid("refund_id").references(() => refund.id, {
      onDelete: "restrict",
    }),
    disputeId: uuid("dispute_id").references(() => paymentDispute.id, {
      onDelete: "restrict",
    }),
    kind: text("kind").notNull(),
    provider: text("provider").notNull(),
    providerTxnRef: text("provider_txn_ref").notNull(),
    sourceRef: text("source_ref").notNull(),
    providerType: text("provider_type").notNull(),
    reportingCategory: text("reporting_category").notNull(),
    presentmentAmountMinor: bigint("presentment_amount_minor", {
      mode: "bigint",
    }),
    presentmentCurrencyCode: text("presentment_currency_code").references(
      () => currency.code,
      { onDelete: "restrict" },
    ),
    amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
    feeMinor: bigint("fee_minor", { mode: "bigint" }).notNull(),
    netMinor: bigint("net_minor", { mode: "bigint" }).notNull(),
    settlementCurrencyCode: text("settlement_currency_code")
      .notNull()
      .references(() => currency.code, { onDelete: "restrict" }),
    effectiveRatePpm: bigint("effective_rate_ppm", { mode: "bigint" }),
    providerExchangeRate: text("provider_exchange_rate"),
    providerCreatedAt: timestamp("provider_created_at", {
      withTimezone: true,
    }).notNull(),
    availableOn: date("available_on", { mode: "string" }),
    livemode: boolean("livemode").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("payment_balance_txn_provider_txn_ref_key").on(table.providerTxnRef),
    check(
      "payment_balance_txn_kind_check",
      sql.raw(`kind in ${valueList(balanceTxnKinds)}`),
    ),
    check(
      "payment_balance_txn_provider_check",
      sql.raw(`provider in ${valueList(balanceTxnProviders)}`),
    ),
    check(
      "payment_balance_txn_effective_rate_ppm_check",
      sql`${table.effectiveRatePpm} > 0`,
    ),
    check(
      "payment_balance_txn_provider_exchange_rate_check",
      sql.raw(`provider_exchange_rate ~ '^[0-9]+(\\.[0-9]+)?$'`),
    ),
    check(
      "payment_balance_txn_net_check",
      sql`${table.netMinor} = ${table.amountMinor} - ${table.feeMinor}`,
    ),
    check(
      "payment_balance_txn_presentment_pair_check",
      sql`(${table.presentmentAmountMinor} is null) = (${table.presentmentCurrencyCode} is null)`,
    ),
    check(
      "payment_balance_txn_refund_check",
      sql`${table.kind} not in ('refund', 'refund_failure') or ${table.refundId} is not null`,
    ),
    check(
      "payment_balance_txn_dispute_check",
      sql`${table.kind} not in ('dispute', 'dispute_reversal') or ${table.disputeId} is not null`,
    ),
    index("payment_balance_txn_payment_id_idx").on(table.paymentId),
    index("payment_balance_txn_refund_id_idx").on(table.refundId),
    index("payment_balance_txn_dispute_id_idx").on(table.disputeId),
  ],
);
