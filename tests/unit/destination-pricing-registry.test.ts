/**
 * `src/config/catalogue/prices.data.ts`'s cross-check against the registry (spec 051 §2.1 bullet
 * 3, AC-3's pricing half, T-03; TASK-658).
 *
 * Fixture registries: a `live` destination with no pricing record throws, naming it; a pricing
 * record for a code the registry does not hold throws, naming it; a `demo` destination with no
 * record is a guide-only destination and loads. The committed pair loads with the 21 of spec 051
 * unpriced, and the priced set is exactly the seven.
 */
import { describe, expect, it } from "vitest";

import {
  DESTINATION_PRICING,
  PRICED_DESTINATIONS,
  assertPricingCoversRegistry,
  hasDestinationPricing,
} from "../../src/config/catalogue/prices.data.ts";
import { COUNTRIES } from "../../src/config/countries.ts";
import { catalogueCheckInput } from "../../scripts/catalogue-check.ts";

const PRICED_SEVEN = ["PL", "DE", "FR", "ES", "IT", "RO", "NL"];

describe("the pricing cross-check (AC-3, T-03)", () => {
  it("throws for a live destination with no pricing record, naming it", () => {
    expect(() =>
      assertPricingCoversRegistry(
        [
          { iso2: "PL", status: "live" },
          { iso2: "AT", status: "live" },
        ],
        [{ countryIso2: "PL" }],
      ),
    ).toThrow(
      "src/config/catalogue/prices.data.ts and src/config/countries.ts disagree about the destination set: live destinations with no pricing record AT",
    );
  });

  it("throws for a pricing record naming a non-destination, naming it", () => {
    expect(() =>
      assertPricingCoversRegistry(
        [{ iso2: "PL", status: "live" }],
        [{ countryIso2: "PL" }, { countryIso2: "NO" }],
      ),
    ).toThrow(
      "src/config/catalogue/prices.data.ts and src/config/countries.ts disagree about the destination set: pricing records for non-destinations NO",
    );
  });

  it("names both faults at once", () => {
    expect(() =>
      assertPricingCoversRegistry(
        [{ iso2: "AT", status: "live" }],
        [{ countryIso2: "NO" }],
      ),
    ).toThrow(
      "live destinations with no pricing record AT; pricing records for non-destinations NO",
    );
  });

  it("loads a demo destination with no record: a guide-only destination", () => {
    expect(() =>
      assertPricingCoversRegistry(
        [
          { iso2: "PL", status: "live" },
          { iso2: "AT", status: "demo" },
        ],
        [{ countryIso2: "PL" }],
      ),
    ).not.toThrow();
  });
});

describe("the committed registry and pricing (AC-3)", () => {
  it("loads with the 21 unpriced and the seven priced", () => {
    expect(() =>
      assertPricingCoversRegistry(COUNTRIES, DESTINATION_PRICING),
    ).not.toThrow();
    expect([...PRICED_DESTINATIONS]).toStrictEqual(PRICED_SEVEN);
    expect(
      DESTINATION_PRICING.map((record) => record.countryIso2),
    ).toStrictEqual(PRICED_SEVEN);
  });

  it("answers `hasDestinationPricing` from the records alone", () => {
    expect(
      COUNTRIES.filter((country) => hasDestinationPricing(country.iso2)).map(
        (country) => country.iso2,
      ),
    ).toStrictEqual(PRICED_SEVEN);
  });

  it("seed:check holds the seven to every price rule and asks nothing of the 21", () => {
    // `scripts/catalogue-check.ts`'s "what must be priced": live, or demo with a record.
    expect([...catalogueCheckInput().destinationIso2]).toStrictEqual(
      PRICED_SEVEN,
    );
  });
});
