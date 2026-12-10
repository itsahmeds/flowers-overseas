/**
 * Fixtures for `/dev/components/payments/{locale}/{state}`: spec 013's step 3 and confirmation
 * states over one board order (Kraków, Friday 16 October 2026, £45.90), for AC-34's axe and visual
 * runs (TASK-265). Every value enters through the schema the page reads (`MoneySchema`,
 * `ConfirmationBlockSchema`), so a drifted fixture throws here, not on a screenshot. Nothing here
 * reads a draft, the catalogue or the database.
 */
import type { LocaleCode } from "@/config/locales";
import type { Confirmation, PaymentPreparation } from "@/modules/checkout";
import { type IntegerMoney, IntegerMoneySchema } from "@/modules/catalog";
import { orderReference } from "@/modules/orders";
import {
  type ConfirmationBlock,
  ConfirmationBlockSchema,
  isCancellable,
  postPurchaseSteps,
} from "@/modules/orders/confirmation-block";
import type { ConfirmationState } from "@/modules/payments/confirmation";

import type { ConfirmationFixture } from "./payment-state-names";

export const HARNESS_TOTAL: IntegerMoney = IntegerMoneySchema.parse({
  amountMinor: 4590,
  currency: "GBP",
});

/** One fixture per confirmation state of spec 013 §5.3's table. */
const CONFIRMATION_STATES = {
  paid: { kind: "paid" },
  "not-completed": { kind: "notCompleted" },
  "cancelled-unpaid": { kind: "cancelledUnpaid" },
  "being-made": { kind: "progress", step: "being_made", refunds: [] },
  "on-its-way": { kind: "progress", step: "on_its_way", refunds: [] },
  delivered: { kind: "progress", step: "delivered", refunds: [] },
  closed: { kind: "progress", step: "closed", refunds: [] },
  "cancelled-by-you-refunding": refund("buyer", false),
  "cancelled-by-you-refunded": refund("buyer", true),
  "not-delivered-refunding": refund("us", false),
  "not-delivered-refunded": refund("us", true),
} as const satisfies Readonly<Record<ConfirmationFixture, ConfirmationState>>;

/** Its first 40 bits spell the board's reference (7K2M 9QXA) through the one builder (AC-45). */
const ORDER_ID = "3cc544df-aa1c-4c55-9a51-1c2f3e4d5a6b";
const REFERENCE = orderReference(ORDER_ID);
const DELIVERY_DATE = "2026-10-16";
const CITY = "Kraków";

function refund(
  by: "buyer" | "us",
  refunded: boolean,
): Extract<ConfirmationState, { kind: "refund" }> {
  return {
    kind: "refund",
    by,
    refunded,
    amount: { amountMinor: HARNESS_TOTAL.amountMinor, currency: "GBP" },
  };
}

export function confirmationState(
  name: ConfirmationFixture,
): ConfirmationState {
  return CONFIRMATION_STATES[name];
}

/** The placed `test` purchase the confirmation states draw. */
export const HARNESS_CONFIRMATION: Extract<Confirmation, { kind: "placed" }> = {
  kind: "placed",
  mode: "test",
  total: HARNESS_TOTAL,
  deliveries: [
    {
      orderId: ORDER_ID,
      reference: REFERENCE,
      // Amber Hour's SKU, as in `./checkout-steps.ts`: with `null` the "Your order" card drew an
      // empty photo box, and the visual baselines pinned it (TASK-574).
      sku: "FO-BQ-001",
      productName: "Amber Hour",
      tier: null,
      countryIso: "PL",
      recipientName: "Maria Przykładowa",
      address: "ul. Przykładowa 1, 30-001 Kraków",
      city: CITY,
      deliveryDate: DELIVERY_DATE,
      card: null,
      addonNameKeys: [],
      dateSurcharge: null,
      amount: HARNESS_TOTAL,
      discount: null,
    },
  ],
};

/** Spec 018's order block for a state that shows one (`paid`, `progress`). */
export function harnessBlock(
  state: ConfirmationState,
  locale: LocaleCode,
): ConfirmationBlock {
  const projection =
    state.kind === "progress"
      ? state.step
      : state.kind === "paid"
        ? "confirmed"
        : "cancelled";
  return ConfirmationBlockSchema.parse({
    reference: REFERENCE,
    mode: "test",
    maskedEmail: "a•••@example.com",
    projection,
    steps: postPurchaseSteps(projection),
    trackingUrl: `https://flowersoverseas.com/${locale}/track/FIXTURETOKEN`,
    trackingPath: `/${locale}/track/FIXTURETOKEN`,
    calendarPath: `/${locale}/track/FIXTURETOKEN/calendar.ics`,
    deliveryDate: DELIVERY_DATE,
    invoice: "pending",
    cancelLine: isCancellable(projection)
      ? {
          amount: {
            amountMinor: HARNESS_TOTAL.amountMinor,
            currencyCode: "GBP",
          },
        }
      : null,
  });
}

/** Step 3's prepared Element (deferred intent, automatic capture) with a fixture key. */
export const HARNESS_PREPARATION: PaymentPreparation = {
  elementOptions: {
    mode: "payment",
    amountMinor: HARNESS_TOTAL.amountMinor,
    currency: "gbp",
    methodTypes: ["card"],
    captureMethod: "automatic",
  },
  publishableKey: "pk_test_fixture",
  stripeLocale: "en-GB",
};

/** The board order's stem count: the tier line reads it through `catalog.tier.stems`. */
export const HARNESS_STEMS = 18;

/**
 * The one delivery step 3's pre-contract block lists, its tier line in the page's language (the
 * `pl` fixture printed "18 stems" in English: TASK-631, I18N-2).
 */
export function harnessItems(tierLine: string) {
  return [
    {
      name: "Amber Hour",
      details: [tierLine],
      date: DELIVERY_DATE,
      city: CITY,
    },
  ] as const;
}
