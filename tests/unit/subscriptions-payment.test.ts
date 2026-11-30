/**
 * Spec 049 AC-10 (contract half) and AC-28 (TASK-481): a plan's PaymentIntent parameters, the grep
 * gate over `src/`, and the plan input's VAT rule.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { stripeCreateIntentParams } from "../../src/modules/payments/stripe/params.ts";
import { PlanCreateInputSchema } from "../../src/modules/subscriptions/schemas.ts";

const SRC = resolve(import.meta.dirname, "../../src");

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const PLAN_ID = "7d3c3d5e-9a51-4f0e-8a43-5a2f0c1b9e10";
const PAYMENT_ID = "0b8f1f61-3f1c-4d1e-9c55-1c2b7f0e8d21";

describe("a plan's intent (AC-10)", () => {
  const params = stripeCreateIntentParams({
    amount: { amountMinor: 59_700, currency: "PLN" },
    captureMethod: "automatic",
    methodTypes: ["card"],
    metadata: {
      subject: "subscription",
      subscriptionId: PLAN_ID,
      purchaseId: PLAN_ID,
      paymentId: PAYMENT_ID,
      orderCount: 1,
      destinationCountries: ["PL"],
      buyerCountryDeclared: "GB",
      isFirstOrder: true,
      orderMode: "test",
    },
    description: "FP-TEST-0001",
    idempotencyKey: `pi:create:${PAYMENT_ID}`,
  });

  it("charges the plan total at once and names the plan, never a purchase", () => {
    expect(params.amount).toBe(59_700);
    expect(params.currency).toBe("pln");
    expect(params.capture_method).toBe("automatic");
    expect(params.metadata).toEqual({
      payment_id: PAYMENT_ID,
      order_count: "1",
      destination_countries: "PL",
      buyer_country_declared: "GB",
      is_first_order: "true",
      order_mode: "test",
      subject: "subscription",
      subscription_id: PLAN_ID,
    });
  });

  it("never saves the card or attaches a payment method", () => {
    expect(Object.keys(params)).not.toContain("setup_future_usage");
    expect(Object.keys(params)).not.toContain("payment_method");
    expect(Object.keys(params)).not.toContain("customer");
  });

  it("finds no off-session charge and no card saving anywhere under src/", () => {
    const hits = filesUnder(SRC).filter((path) =>
      /off_session|setup_future_usage/u.test(readFileSync(path, "utf8")),
    );
    expect(hits).toEqual([]);
  });
});

describe("the plan input's VAT (AC-28)", () => {
  const input = {
    draftId: "2f4ad2a0-7b0e-4e0e-9a1f-0f0e2d3c4b5a",
    mode: "test",
    localeCode: "en",
    countryIso: "PL",
    productId: "3a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    tierKey: "classic",
    deliveries: 3,
    firstDate: "2027-02-10",
    perDeliveryMinor: 19_900,
    currency: "PLN",
    discountBp: 0,
    vatPerDelivery: [
      { rateBp: 800, netMinor: 18_426, vatMinor: 1_474, grossMinor: 19_900 },
    ],
    fx: { baseCurrency: "PLN", basePerDeliveryMinor: 19_900 },
    customerId: "4b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e",
    recipientId: "5c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f",
    buyerSnapshot: {
      name: "Test Buyer",
      email: "buyer@example.test",
      countryIso2: "GB",
    },
    recipientSnapshot: {
      fullName: "Test Recipient",
      phoneE164: "+48500000000",
      addressLines: ["Testowa 1"],
      city: "Gdańsk",
      postcode: "80-001",
      placeKind: "home",
    },
    card: { cardMessage: "Love" },
  } as const;

  it("accepts a breakdown whose gross equals the per-delivery price", () => {
    expect(PlanCreateInputSchema.safeParse(input).success).toBe(true);
  });

  it("refuses a breakdown one minor unit off the per-delivery price", () => {
    const parsed = PlanCreateInputSchema.safeParse({
      ...input,
      vatPerDelivery: [
        { rateBp: 800, netMinor: 18_426, vatMinor: 1_473, grossMinor: 19_899 },
      ],
    });
    expect(parsed.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "vatPerDelivery",
    ]);
  });
});
