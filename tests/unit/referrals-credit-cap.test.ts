/**
 * Spec 050 §14 A-orchestrator-2026-12-10j, AC-48 (a) and (c), T-48's unit half (TASK-630): the
 * store-credit share an admin may save stops at `MAX_CREDIT_SHARE_BP`, and at that share the order
 * input checkout builds still passes Pay's `PlaceOrderInputSchema` on every currency pair.
 *
 * (a) is proved on `ReferralProgrammeSaveSchema` and on `saveReferralProgramme` with a recording
 * executor: a refused save runs no statement, so it can write no `referral_programme` change and
 * no `audit_log` row (spec 012's trigger fires only on a write). (c) builds the order from the
 * real pricing functions over the shared fixtures: every buyer currency Pay takes against every
 * destination's currency at the committed FX snapshot, the cheapest active product with every
 * add-on, spec 047's largest percent code (5 000 bp) first, then credit available above the total.
 * The database half of (a), (b) and (d) is `tests/integration/referrals-credit-cap.test.ts`.
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "@/config/catalogue/fx.data";
import {
  ADDON_COUNTRY_PRICES,
  COUNTRY_PRICES,
  DESTINATION_PRICING,
} from "@/config/catalogue/prices.data";
import { productBySku } from "@/config/catalogue/products.data";
import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import { MIN_CHARGE_MINOR } from "@/config/payments";
import { MAX_CREDIT_SHARE_BP } from "@/config/referrals";
import { convert, fxRateFor } from "@/modules/catalog/pricing/fx";
import { adminT } from "@/modules/admin/messages";
import { toMinor } from "@/modules/catalog/pricing/money";
import { roundToStyle } from "@/modules/catalog/pricing/round";
import {
  allocateDiscount,
  discountAmount,
  toBaseMinor,
} from "@/modules/discounts";
import { formatPercentFromBasisPoints } from "@/modules/i18n";
import type { OrderExecutor } from "@/modules/orders";
import {
  type PlaceOrderInput,
  PlaceOrderInputSchema,
} from "@/modules/orders/service/place";
import {
  CREDIT_SHARE_TOO_HIGH,
  creditShareTooHigh,
  ReferralProgrammeSaveSchema,
  saveReferralProgramme,
} from "@/modules/referrals/settings";
import { creditApplicable } from "@/modules/referrals/rules";

import { placeInput } from "../fixtures/order-engine.ts";

const dialect = new PgDialect();
const UPDATED_AT = "2026-12-10T09:00:00.000Z";

function programme(maxCreditShareBp: number) {
  return {
    creditValidMonths: 6,
    maxRewardsPerReferrer: 10,
    maxCreditShareBp,
    cookieDays: 30,
    maxFriendUsesPerCodeDay: 20,
    updatedAt: UPDATED_AT,
  };
}

/** Records every statement; answers the lock read with the form's `updated_at`. */
function recorder(): { executor: OrderExecutor; statements: string[] } {
  const statements: string[] = [];
  return {
    statements,
    executor: {
      execute(query: SQL) {
        const text = dialect.sqlToQuery(query).sql;
        statements.push(text);
        return Promise.resolve(
          /^\s*SELECT/u.test(text) ? [{ updated_at: UPDATED_AT }] : [],
        );
      },
    },
  };
}

describe("AC-48 (a): the admin save refuses a share above MAX_CREDIT_SHARE_BP", () => {
  it("the cap is 7 500 bp", () => {
    expect(MAX_CREDIT_SHARE_BP).toBe(7_500);
  });

  it("accepts 7 500; refuses 7 501 and 10 000 with admin.referrals.creditShareTooHigh", () => {
    expect(
      ReferralProgrammeSaveSchema.safeParse(programme(7_500)).success,
    ).toBe(true);
    for (const share of [7_501, 10_000]) {
      const parsed = ReferralProgrammeSaveSchema.safeParse(programme(share));
      expect(parsed.success).toBe(false);
      expect(
        parsed.error?.issues.map((issue) => [issue.path, issue.message]),
      ).toEqual([[["maxCreditShareBp"], "admin.referrals.creditShareTooHigh"]]);
    }
    expect(CREDIT_SHARE_TOO_HIGH).toBe("admin.referrals.creditShareTooHigh");
  });

  it("a refused save runs no statement: no programme change, no audit row", async () => {
    for (const share of [7_501, 10_000]) {
      const { executor, statements } = recorder();
      const result = await saveReferralProgramme(
        executor,
        programme(share),
        null,
      );
      expect(result).toEqual({
        ok: false,
        fieldErrors: { maxCreditShareBp: "admin.referrals.creditShareTooHigh" },
      });
      expect(creditShareTooHigh(result)).toBe(true);
      expect(statements).toEqual([]);
    }
  });

  it("7 500 saves: the lock read, then the one update carrying 7 500", async () => {
    const { executor, statements } = recorder();
    const result = await saveReferralProgramme(
      executor,
      programme(7_500),
      null,
    );
    expect(result).toEqual({ ok: true });
    expect(creditShareTooHigh(result)).toBe(false);
    expect(statements).toHaveLength(2);
    expect(statements[1]).toMatch(/UPDATE referral_programme/u);
  });

  it("the admin's one-line reason names the cap", () => {
    expect(
      adminT(CREDIT_SHARE_TOO_HIGH, {
        max: formatPercentFromBasisPoints(MAX_CREDIT_SHARE_BP, "en"),
      }),
    ).toBe(
      "At most 75%. Above that, checkout cannot take payment for the rest of the order.",
    );
  });

  it("another refused field is not named as the share", async () => {
    const { executor } = recorder();
    const tooLow = await saveReferralProgramme(executor, programme(0), null);
    expect(tooLow.ok).toBe(false);
    expect(creditShareTooHigh(tooLow)).toBe(false);
    const monthsOff = await saveReferralProgramme(
      executor,
      { ...programme(7_500), creditValidMonths: 25 },
      null,
    );
    expect(creditShareTooHigh(monthsOff)).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* AC-48 (c): at the cap, every currency pair's order passes Pay's schema.     */
/* -------------------------------------------------------------------------- */

const PRODUCT_ID = "7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f";
const ADDON_ID = "5f607182-93a4-4ebf-8031-4c5d6e7f8091";
const CUSTOMER_ID = "2b3c4d5e-6f70-4182-9a3b-4c5d6e7f8091";
const PARENTS = {
  countryId: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
  customerId: CUSTOMER_ID,
  recipientId: "3c4d5e6f-7081-4293-8a4b-5c6d7e8f9a0b",
  productId: PRODUCT_ID,
};
const CODE_ID = "4d5e6f70-8192-43a4-9b5c-6d7e8f9a0b1c";
/** Spec 047's largest percent code. */
const LARGEST_CODE_BP = 5_000;
/** The snapshot's own day, inside the 48-hour bound. */
const AS_OF = new Date(`${FX_SNAPSHOT_AS_OF}T12:00:00Z`);

/** The currencies Pay takes: the ones with a minimum charge. */
const BUYER_CURRENCIES = Object.keys(MIN_CHARGE_MINOR).filter(isCurrencyCode);

interface Basket {
  readonly countryIso2: string;
  readonly currency: CurrencyCode;
  /** Destination-currency prices: the cheapest active product, then every add-on. */
  readonly lines: readonly number[];
}

/** One basket per destination: its cheapest active product's open price with every add-on. */
const BASKETS: readonly Basket[] = DESTINATION_PRICING.map((destination) => {
  const { countryIso2, currency } = destination;
  const products = COUNTRY_PRICES.filter(
    (row) =>
      row.countryIso2 === countryIso2 &&
      row.surchargeKind === null &&
      row.activeTo === null &&
      productBySku(row.sku).status === "active",
  ).map((row) => row.retailMinor);
  const addons = ADDON_COUNTRY_PRICES.filter(
    (row) =>
      row.countryIso2 === countryIso2 &&
      row.activeTo === null &&
      row.retailMinor > 0,
  ).map((row) => row.retailMinor);
  if (!isCurrencyCode(currency)) throw new Error(`unknown ${currency}`);
  return {
    countryIso2,
    currency,
    lines: [Math.min(...products), ...addons],
  };
});

/**
 * The order input checkout builds (`src/modules/checkout/place.ts`): each destination price
 * converted with the buffer and rounded onto the buyer currency's ending, the percent code on
 * the lines, then credit at `shareBp` of what is left (never below the minimum charge), the
 * reductions shared over the lines and taken off both totals, the base side at the rate.
 */
async function checkoutOrder(
  basket: Basket,
  buyer: CurrencyCode,
  shareBp: number,
): Promise<PlaceOrderInput> {
  const converted = buyer !== basket.currency;
  const fx = converted ? await fxRateFor(basket.currency, buyer, AS_OF) : null;
  if (converted && fx === null) {
    throw new Error(`no rate ${basket.currency} -> ${buyer}`);
  }
  const buyerLines = basket.lines.map((amountMinor) =>
    fx === null
      ? amountMinor
      : roundToStyle(
          convert(
            { amountMinor: toMinor(amountMinor), currency: basket.currency },
            buyer,
            fx,
          ),
        ).amountMinor,
  );
  const grossMinor = buyerLines.reduce((sum, minor) => sum + minor, 0);
  const codeMinor = discountAmount(
    { kind: "percent", percentBp: LARGEST_CODE_BP, currencies: [] },
    { amountMinor: grossMinor, currency: buyer },
  ).amountMinor;
  const creditMinor = creditApplicable({
    availableMinor: grossMinor + 1,
    totalMinor: grossMinor - codeMinor,
    shareBp,
    minChargeMinor: MIN_CHARGE_MINOR[buyer] ?? 0,
  });
  const reducedMinor = codeMinor + creditMinor;
  const shares = allocateDiscount(
    buyerLines.map((minor) => ({ grossMinor: minor, currency: buyer })),
    { amountMinor: reducedMinor, currency: buyer },
  );
  const ratePpm = fx === null ? null : fx.ratePpm;
  const buyerTotalMinor = grossMinor - reducedMinor;
  return placeInput(PARENTS, {
    mode: "demo",
    buyerCurrency: buyer,
    buyerTotalMinor,
    baseCurrency: basket.currency,
    baseTotalMinor:
      basket.lines.reduce((sum, minor) => sum + minor, 0) -
      toBaseMinor(reducedMinor, ratePpm),
    ...(ratePpm === null ? {} : { fxRatePpm: ratePpm }),
    vatBreakdown: [
      {
        rateBp: 0,
        netMinor: buyerTotalMinor,
        vatMinor: 0,
        grossMinor: buyerTotalMinor,
      },
    ],
    lines: shares.map((line, index) => ({
      ...(index === 0
        ? {
            kind: "product" as const,
            productId: PRODUCT_ID,
            tierKey: "classic",
          }
        : { kind: "addon" as const, addonId: ADDON_ID }),
      qty: 1,
      unitRetailMinor: line.grossMinor,
      vatRateBp: 0,
      ...(line.shareMinor > 0 ? { discountMinor: line.shareMinor } : {}),
    })),
    discount: {
      discountCodeId: CODE_ID,
      codeSnapshot: "HALFOFF50",
      kind: "percent",
      percentBp: LARGEST_CODE_BP,
      amountMinor: codeMinor,
      baseAmountMinor: toBaseMinor(codeMinor, ratePpm),
      emailKeySha256: "a".repeat(64),
    },
    ...(creditMinor === 0
      ? {}
      : {
          reductions: [
            {
              kind: "store_credit" as const,
              sourceId: CUSTOMER_ID,
              amountMinor: creditMinor,
            },
          ],
        }),
  });
}

/** `buyer <- destination` for every pair the fixture prices that Pay refuses at `shareBp`. */
async function refusedPairs(shareBp: number): Promise<string[]> {
  const refused: string[] = [];
  for (const basket of BASKETS) {
    for (const buyer of BUYER_CURRENCIES) {
      const input = await checkoutOrder(basket, buyer, shareBp);
      if (!PlaceOrderInputSchema.safeParse(input).success) {
        refused.push(`${buyer} <- ${basket.countryIso2} ${basket.currency}`);
      }
    }
  }
  return refused;
}

describe("AC-48 (c): at MAX_CREDIT_SHARE_BP the order checkout builds passes Pay", () => {
  it("covers every buyer currency against every destination currency", () => {
    expect(BUYER_CURRENCIES).toEqual(["GBP", "EUR", "PLN"]);
    const destinationCurrencies = new Set(BASKETS.map((b) => b.currency));
    expect(destinationCurrencies.size).toBeGreaterThan(1);
    for (const basket of BASKETS) {
      expect(basket.lines.length).toBeGreaterThan(1);
    }
  });

  it("the credit is taken: available above the total, at the cap's share", async () => {
    const [basket] = BASKETS;
    if (basket === undefined) throw new Error("no basket");
    const input = await checkoutOrder(basket, "GBP", MAX_CREDIT_SHARE_BP);
    const credit = input.reductions?.[0]?.amountMinor ?? 0;
    const afterCode = input.buyerTotalMinor + credit;
    expect(credit).toBe(Math.floor((afterCode * MAX_CREDIT_SHARE_BP) / 10_000));
  });

  it("no pair is refused at the cap", async () => {
    expect(await refusedPairs(MAX_CREDIT_SHARE_BP)).toEqual([]);
  });

  it("at 10 000 bp a converted pair is refused (the cap is what keeps Pay working)", async () => {
    expect((await refusedPairs(10_000)).length).toBeGreaterThan(0);
  });
});
