/**
 * The spec 018 fixture data (AC-33, T-32; TASK-343, TASK-346): the view models the real views
 * draw, built through the modules' own schemas and pure folds (`foldTimeline`,
 * `postPurchaseSteps`), so a fixture cannot hold a shape the database read would not return.
 *
 * Every name, address and number here is invented (`.test` addresses, a `+48 555` phone); the
 * fixture page exists only where `ENABLE_DEV_UI=true`.
 */
import { IntegerMoneySchema } from "@/modules/catalog";
import type { Confirmation } from "@/modules/checkout";
import type {
  AccountEmails,
  EmailClaimView,
  OccasionReminder,
  SavedRecipient,
} from "@/modules/customers";
import {
  type ConfirmationBlock,
  ConfirmationBlockSchema,
  foldTimeline,
  orderReference,
  postPurchaseSteps,
  type TrackingView,
  TrackingViewSchema,
} from "@/modules/orders";
import type {
  AccountOrderDetail,
  AccountOrderRow,
} from "@/modules/orders/account-orders";

import type { PrivacyHistoryRow } from "../../../../[locale]/(account)/account/privacy/PrivacyView";

const ZONE = "Europe/Warsaw";
/** Its first 40 bits spell the board's reference (AB12 CD34) through the one builder (AC-45). */
const ORDER_ID = "52c22634-64e4-4c1d-9a7f-2e5b8c9d0a11";
const REFERENCE = orderReference(ORDER_ID);
const PURCHASE_ID = "7a2e4d3b-9c5f-4d2e-8b8a-3f6c9d0e1b22";
const INVOICE_ID = "8b3f5e4c-ad60-4e3f-9c9b-4a7dae1f2c33";
const CREDIT_ID = "9c406f5d-be71-4f40-8dac-5b8ebf203d44";
const DELIVERY_DATE = "2027-03-08";
const TOTAL_MINOR = 18_900;
const CURRENCY = "PLN";

const at = (iso: string): Date => new Date(iso);

const PLACED = at("2027-03-01T09:12:00Z");
const MADE = at("2027-03-08T05:00:00Z");
const ON_ITS_WAY = at("2027-03-08T09:40:00Z");
const DELIVERED = at("2027-03-08T11:05:00Z");
const CLOSED = at("2027-03-11T11:05:00Z");
const CANCELLED = at("2027-03-02T15:30:00Z");
const REFUNDED = at("2027-03-03T10:00:00Z");

/** The events that reach each buyer step, in order. */
const HISTORY = [
  { projection: "placed", occurredAt: PLACED },
  { projection: "confirmed", occurredAt: PLACED },
  { projection: "being_made", occurredAt: MADE },
  { projection: "on_its_way", occurredAt: ON_ITS_WAY },
  { projection: "delivered", occurredAt: DELIVERED },
  { projection: "closed", occurredAt: CLOSED },
] as const;

function historyTo(
  projection: string,
): { projection: string; occurredAt: Date }[] {
  const index = HISTORY.findIndex((event) => event.projection === projection);
  return HISTORY.slice(0, index + 1).map((event) => ({ ...event }));
}

const FULL_REFUND = {
  amountMinor: TOTAL_MINOR,
  currencyCode: CURRENCY,
  succeededAt: REFUNDED,
} as const;

/** A tracking view in `projection` with `overrides`, parsed by the AC-4 allowlist. */
function trackingView(
  projection: TrackingView["projection"],
  overrides: Partial<TrackingView> = {},
): TrackingView {
  const events =
    projection === "cancelled"
      ? [
          ...historyTo("confirmed"),
          { projection: "cancelled", occurredAt: CANCELLED },
        ]
      : historyTo(projection);
  return TrackingViewSchema.parse({
    reference: REFERENCE,
    projection,
    timeline: foldTimeline(events, projection, ZONE),
    refundLines: [],
    refundPending: null,
    cancelledBy: null,
    deliveryDate: DELIVERY_DATE,
    destinationCity: "Kraków",
    floristFirstName: null,
    floristCity: null,
    substitution: null,
    photoState: { kind: "none" },
    canShare: true,
    demo: null,
    ...overrides,
  });
}

/** The tracking states AC-33 names, by fixture surface. */
export const TRACKING_FIXTURES = {
  "tracking-being-made": () =>
    trackingView("being_made", {
      floristFirstName: "Ania",
      floristCity: "Kraków",
    }),
  "tracking-photo": () =>
    trackingView("delivered", {
      floristFirstName: "Ania",
      floristCity: "Kraków",
      photoState: { kind: "available", takenAt: DELIVERED },
    }),
  "tracking-closed-refund": () =>
    trackingView("closed", {
      floristCity: "Kraków",
      refundLines: [{ ...FULL_REFUND, amountMinor: 2_000 }],
    }),
  "tracking-cancelled-buyer": () =>
    trackingView("cancelled", {
      cancelledBy: "buyer",
      refundLines: [FULL_REFUND],
      canShare: false,
    }),
  "tracking-cancelled-us": () =>
    trackingView("cancelled", {
      cancelledBy: "us",
      refundLines: [FULL_REFUND],
      canShare: false,
    }),
} as const satisfies Record<string, () => TrackingView>;

const money = (amountMinor: number) =>
  IntegerMoneySchema.parse({ amountMinor, currency: CURRENCY });

/** A `live` purchase of one delivery to Kraków, paid, as spec 010's confirmation reads it. */
export function confirmationFixture(): Extract<
  Confirmation,
  { kind: "placed" }
> {
  return {
    kind: "placed",
    mode: "live",
    total: money(TOTAL_MINOR),
    deliveries: [
      {
        orderId: ORDER_ID,
        reference: REFERENCE,
        sku: null,
        productName: "Spring tulips",
        tier: null,
        countryIso: "PL",
        recipientName: "Ola Testowa",
        address: "ul. Przykładowa 1",
        city: "Kraków",
        deliveryDate: DELIVERY_DATE,
        card: { message: "Happy birthday", signature: "Tom" },
        addonNameKeys: [],
        dateSurcharge: null,
        amount: money(TOTAL_MINOR),
        discount: null,
      },
    ],
  };
}

/** The block of that delivery in set P (the cancel line present), the invoice `pending`. */
export function confirmationBlockFixture(locale: string): ConfirmationBlock {
  const tracking = `/${locale}/track/fixture-token`;
  return ConfirmationBlockSchema.parse({
    reference: REFERENCE,
    mode: "live",
    maskedEmail: "t***@example.test",
    projection: "confirmed",
    steps: postPurchaseSteps("confirmed"),
    trackingUrl: `https://flowersoverseas.com${tracking}`,
    trackingPath: tracking,
    calendarPath: `${tracking}/calendar.ics`,
    deliveryDate: DELIVERY_DATE,
    invoice: "pending",
    cancelLine: {
      amount: { amountMinor: TOTAL_MINOR, currencyCode: CURRENCY },
    },
  });
}

/** One row of the account's order list. */
export function accountOrderRowFixture(locale: string): AccountOrderRow {
  return {
    orderId: ORDER_ID,
    reference: REFERENCE,
    purchaseId: PURCHASE_ID,
    placedAt: PLACED,
    deliveryDate: DELIVERY_DATE,
    city: "Kraków",
    productName: "Spring tulips",
    stems: 15,
    amount: { amountMinor: TOTAL_MINOR, currencyCode: CURRENCY },
    projection: "closed",
    timeZone: ZONE,
    trackingPath: `/${locale}/track/fixture-token`,
    invoiceId: INVOICE_ID,
    refundLines: [{ ...FULL_REFUND, amountMinor: 2_000 }],
  };
}

/** The order detail: closed with a partial refund, its invoice and credit note, the recap shown. */
export function accountOrderDetailFixture(locale: string): AccountOrderDetail {
  return {
    row: accountOrderRowFixture(locale),
    view: TRACKING_FIXTURES["tracking-closed-refund"](),
    recipient: {
      kind: "shown",
      fullName: "Ola Testowa",
      addressLines: ["ul. Przykładowa 1", "m. 2"],
      postcode: "30-001",
      city: "Kraków",
      phoneE164: "+48555019283",
      cardMessage: "Happy birthday",
      signAs: "Tom",
    },
    documents: [
      { invoiceId: INVOICE_ID, kind: "invoice", number: "FO-PL/2027/000001" },
      {
        invoiceId: CREDIT_ID,
        kind: "credit_note",
        number: "FOK-PL/2027/000001",
      },
    ],
    cancellable: false,
  };
}

export const DETAILS_FIXTURE = {
  email: "tom@example.test",
  defaults: {
    buyerName: "Tom Test",
    buyerPhone: "+447700900123",
    residenceCountry: "GB",
    preferredLocale: "en-gb",
    preferredCurrency: "GBP",
  },
} as const;

/**
 * "Your emails" and "How you sign in" (spec 018 S.3, S.4; TASK-424): a Google account with one
 * added address, as the second details artboard draws it.
 */
export const ACCOUNT_EMAILS_FIXTURE: AccountEmails = {
  primary: DETAILS_FIXTURE.email,
  added: [
    {
      customerId: "c4d5e6f7-a8b9-4cad-8ebf-0a1b2c3d4e77",
      email: "tom.orders@example.test",
      linkedAt: PLACED,
    },
  ],
  providers: [{ provider: "google", linkedAt: PLACED }],
};

/** The add-email confirm page with the session that asked (S.4, AC-68). */
export const EMAIL_CLAIM_FIXTURE: EmailClaimView = {
  state: "confirm",
  primary: DETAILS_FIXTURE.email,
  email: "tom.orders@example.test",
};

/** A token of the claim's shape (43 URL-safe characters), posted back by the confirm button. */
export const EMAIL_CLAIM_TOKEN = "fixture_token_for_the_confirm_page_00000000";

export const SAVED_RECIPIENTS_FIXTURE: readonly SavedRecipient[] = [
  {
    id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c55",
    fullName: "Ola Testowa",
    phoneE164: "+48555019283",
    lines: ["ul. Przykładowa 1"],
    postalCode: "30-001",
    city: "Kraków",
    countryIso2: "PL",
    lastUsedAt: PLACED,
  },
];

export const REMINDERS_FIXTURE: readonly OccasionReminder[] = [
  {
    id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d66",
    occasionKey: "birthday",
    day: 8,
    month: 3,
    leadDays: 7,
    recipientName: "Ola Testowa",
  },
];

export const PRIVACY_ROWS_FIXTURE: readonly PrivacyHistoryRow[] = [
  {
    id: "c3d4e5f6-a7b8-4c9d-8e1f-2a3b4c5d6e77",
    kind: "export",
    status: "completed",
    receivedAt: PLACED,
    dueAt: at("2027-04-01T09:12:00Z"),
    completedAt: at("2027-03-01T09:20:00Z"),
    exportExpiresAt: at("2027-03-08T09:20:00Z"),
    downloadHref: null,
  },
];
