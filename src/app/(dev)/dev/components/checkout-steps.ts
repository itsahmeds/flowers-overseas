/**
 * Fixtures for `/dev/components/checkout-steps/{locale}/{state}`: the checkout's step 2 and step
 * 3 over one `test` basket (one bouquet to Kraków, Friday 16 October 2026, £45.90), for spec 010
 * AC-108's and spec 013 AC-62's axe and visual runs (TASK-424). The screens are what
 * `checkoutScreen` builds for those steps; money enters through `IntegerMoneySchema`, so a drifted
 * fixture throws here, not on a screenshot. Nothing here reads a draft, the catalogue or the
 * database.
 */
import type { LocaleCode } from "@/config/locales";
import { IntegerMoneySchema, VatSplitSchema } from "@/modules/catalog";
import type {
  AccountScreen,
  PaymentPrepareInput,
  PrepareOutcome,
  ScreenLine,
  StepScreen,
} from "@/modules/checkout";

import type { CheckoutStepState } from "./checkout-step-names";

const TOTAL = IntegerMoneySchema.parse({ amountMinor: 4590, currency: "GBP" });
const DELIVERY_DATE = "2026-10-16";

/** The one line: recipient and card saved, as when the buyer reaches step 3. */
const LINE: ScreenLine = {
  position: 1,
  sku: "FO-BQ-001",
  productName: "Amber Hour",
  tier: { labelKey: "catalog.tier.stems", stems: 18 },
  countryIso: "PL",
  deliveryDate: DELIVERY_DATE,
  addonKeys: [],
  amount: TOTAL,
  availability: { status: "ok" },
  totals: {
    lines: [
      {
        kind: "product",
        sku: "FO-BQ-001",
        tierKey: "classic",
        amount: TOTAL,
        vatRateBp: 800,
        dateSurcharge: null,
      },
    ],
    total: TOTAL,
    vat: [
      VatSplitSchema.parse({
        rateBp: 800,
        netMinor: 4250,
        vatMinor: 340,
        grossMinor: 4590,
      }),
    ],
    base: IntegerMoneySchema.parse({ amountMinor: 21900, currency: "PLN" }),
    ratePpm: null,
  },
  recipient: {
    fullName: "Maria Przykładowa",
    phone: { e164: "+48555019283", national: "555 019 283", nonLocal: false },
    address: {
      street: "ul. Przykładowa 1",
      postcode: "30-001",
      city: "Kraków",
    },
    placeKind: "home",
    deliveryNote: "",
  },
  card: { cardMessage: "Sto lat!", signAs: "Anna" },
  stepsCompleted: 2,
};

/** The account elements of step 3 for each state; `null` draws none. */
function accountOf(state: CheckoutStepState): AccountScreen | null {
  const details =
    state === "details-guest"
      ? { kind: "guest" as const, providers: [] }
      : state === "details-providers" || state === "details-express"
        ? { kind: "guest" as const, providers: ["google", "apple"] as const }
        : state === "details-signed-in"
          ? { kind: "signedIn" as const, email: "anna@example.test" }
          : null;
  return details === null
    ? null
    : { details, savedRecipients: [], saveBox: false, prefill: null };
}

/** The screen `checkoutScreen` builds for `state` in `locale`. */
export function checkoutStepScreen(
  state: CheckoutStepState,
  locale: LocaleCode,
): StepScreen {
  const step = state === "card" ? "card" : "details";
  return {
    kind: "step",
    step,
    line: 1,
    mode: "test",
    locale,
    lines: [LINE],
    total: TOTAL,
    notice: null,
    buyer: null,
    reachable: { step, line: 1 },
    reviewReachable: false,
    address: null,
    calendar: [],
    addons: [],
    productPath: null,
    discount: null,
    discountLost: null,
    discountControl: null,
    reductions: null,
    account: accountOf(state),
    express:
      state === "details-express"
        ? { applePay: true, googlePay: true, link: true }
        : null,
  };
}

/** The registered `test` step's `prepare`, answered from the fixture: the Element's options. */
export function prepareFixture(
  input: PaymentPrepareInput,
): Promise<PrepareOutcome> {
  return Promise.resolve({
    kind: "ready",
    preparation: {
      elementOptions: {
        mode: "payment",
        amountMinor: input.amountMinor,
        currency: input.currency.toLowerCase(),
        methodTypes: ["card", "link"],
        captureMethod: "automatic",
      },
      publishableKey: "pk_test_fixture",
      stripeLocale: "en-GB",
    },
  });
}

/** The price a refused express post names: the basket's total, then £5.00 more (X.4). */
export const EXPRESS_PRICE_CHANGE = {
  old: TOTAL,
  new: IntegerMoneySchema.parse({ amountMinor: 5090, currency: "GBP" }),
} as const;
