/**
 * Spec 051 T-18 (AC-18, §8; TASK-663): the compliance records follow the waiting list onto the
 * guides. `docs/compliance/ropa.md` row 31 names the destination guides as a collection point and
 * any registry destination outside the shop set as the country; `docs/compliance/vat-rates.md`
 * lists every guide-only destination (no pricing record) with "no rate: no supply", read from the
 * registry so a 22nd guide-only destination without a line fails here.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { hasDestinationPricing } from "../../src/config/catalogue/prices.data.ts";
import { COUNTRIES } from "../../src/config/countries.ts";
import { destinationFactsFor } from "../../src/config/destination-facts.data.ts";

const read = (file: string): string =>
  readFileSync(
    resolve(import.meta.dirname, "../../docs/compliance", file),
    "utf8",
  );

const GUIDE_ONLY = COUNTRIES.filter(
  (country) => !hasDestinationPricing(country.iso2),
).map((country) => country.iso2);

describe("spec 051 T-18: the RoPA and the VAT list (AC-18)", () => {
  it("RoPA row 31 names the destination guides as a collection point, for any destination outside the shop set", () => {
    const row = read("ropa.md")
      .split("\n")
      .find((line) => line.startsWith("| 31 |"));
    expect(row).toBeDefined();
    expect(row).toContain("Waitlist for a country not live yet");
    expect(row).toContain(
      "collection points are the not-live page and the destination guides",
    );
    expect(row).toContain(
      "the country is any registry destination outside the shop set",
    );
    // The data the row lists is unchanged: no name, no IP address stored.
    expect(row).toContain("No name, no IP address stored");
  });

  it("vat-rates.md lists each guide-only destination, with its currency, as 'no rate: no supply'", () => {
    expect(GUIDE_ONLY).toHaveLength(21);
    const doc = read("vat-rates.md");
    for (const iso2 of GUIDE_ONLY) {
      const currency = destinationFactsFor(iso2).currency;
      expect(doc, iso2).toContain(
        `| ${iso2} | \`demo\` | ${currency} | no rate: no supply | no rate: no supply | none held |`,
      );
    }
    // A priced destination keeps its figures and never reads as "no supply".
    for (const country of COUNTRIES.filter((c) =>
      hasDestinationPricing(c.iso2),
    )) {
      expect(doc, country.iso2).not.toMatch(
        new RegExp(`\\| ${country.iso2} \\|[^\\n]*no rate: no supply`, "u"),
      );
    }
  });
});
