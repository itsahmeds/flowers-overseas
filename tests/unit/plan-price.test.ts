/**
 * Spec 049 AC-28 / T-28 and AC-2's server half / T-02 (TASK-481): `planPriceFrom`.
 *
 * Expected figures are worked by hand: the VAT part of a gross amount at rate r is
 * round_half_up(gross x r / (10 000 + r)).
 */
import { describe, expect, it } from "vitest";

import {
  PriceProjectionSchema,
  planPriceFrom,
  type PriceProjection,
} from "@/modules/catalog";

function projection(
  amountMinor: number,
  vatRateBp: number,
  options: { readonly converted?: boolean; readonly surcharged?: boolean } = {},
): PriceProjection {
  const converted = options.converted === true;
  return PriceProjectionSchema.parse({
    displayPrice: { amountMinor, currency: converted ? "GBP" : "PLN" },
    displayLocale: converted ? "en-gb" : "pl",
    destinationCountry: "PL",
    destinationCurrencyPrice: { amountMinor: 18_900, currency: "PLN" },
    vatRateBp,
    vatRateText: "8%",
    vatLabelKey: "catalog.price.inclusive",
    deliveryIncluded: true,
    surcharges:
      options.surcharged === true
        ? [
            {
              kind: "peak_day",
              amountMinor: 2_000,
              currency: "PLN",
              appliesFrom: "2027-02-14",
              appliesTo: "2027-02-14",
              labelKey: "catalog.surcharge.peakDay",
            },
          ]
        : [],
    ...(converted ? { ratePpm: 196_000, fxAsOf: "2026-11-27" } : {}),
    priceVersion: "pl-fixture-1",
    priceValidUntil: null,
    availability: {
      schemaAvailability: "InStock",
      reasonKey: "catalog.availability.inStock",
      saleable: true,
    },
  });
}

describe("planPriceFrom (AC-28, AC-2)", () => {
  it("prices a 6-delivery plan at 8 % with no discount: total = per-delivery x 6", () => {
    const price = planPriceFrom(projection(18_900, 800), 6, 0);
    expect(price.perDeliveryMinor).toBe(18_900);
    expect(price.totalMinor).toBe(113_400);
    expect(price.currency).toBe("PLN");
    expect(price.vatPerDelivery).toEqual([
      { rateBp: 800, netMinor: 17_500, vatMinor: 1_400, grossMinor: 18_900 },
    ]);
  });

  it("applies a 1 000 bp discount half up and splits an odd amount at 23 % exactly", () => {
    const price = planPriceFrom(projection(4_999, 2_300), 12, 1_000);
    // 4 999 x 0.9 = 4 499.1 -> 4 499; VAT = 4 499 x 2 300 / 12 300 = 841.28 -> 841.
    expect(price.perDeliveryMinor).toBe(4_499);
    expect(price.totalMinor).toBe(53_988);
    expect(price.vatPerDelivery).toEqual([
      { rateBp: 2_300, netMinor: 3_658, vatMinor: 841, grossMinor: 4_499 },
    ]);
    expect(price.base).toEqual({ currency: "PLN", perDeliveryMinor: 17_010 });
  });

  it("carries the FX stamp of a converted projection for the deliveries' orders", () => {
    const price = planPriceFrom(
      projection(3_699, 800, { converted: true }),
      3,
      0,
    );
    expect(price).toMatchObject({
      perDeliveryMinor: 3_699,
      totalMinor: 11_097,
      currency: "GBP",
      ratePpm: 196_000,
      fxAsOf: "2026-11-27",
      base: { currency: "PLN", perDeliveryMinor: 18_900 },
    });
  });

  it("refuses a surcharged projection: a plan is priced on a standard date", () => {
    expect(() =>
      planPriceFrom(projection(18_900, 800, { surcharged: true }), 3, 0),
    ).toThrow(/standard date/u);
  });
});
