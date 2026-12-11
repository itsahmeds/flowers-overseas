/**
 * `src/config/destination-facts.data.ts` (spec 051 §2.1 bullet 2, §5.2, AC-3's facts half, T-03;
 * TASK-657, TASK-658).
 *
 * The committed file loads and holds Appendix C's currency and zone for every destination; each
 * refinement refuses its fixture with the code named: a priced destination in another currency
 * than its pricing record, a destination with no row, an unknown IANA zone, a currency outside
 * `src/config/currencies.ts`, and a row for a code the registry does not hold. And migration
 * `0073`'s rows are this file's, value for value, read out of the SQL.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { DESTINATION_PRICING } from "../../src/config/catalogue/prices.data.ts";
import { COUNTRIES } from "../../src/config/countries.ts";
import { CURRENCIES } from "../../src/config/currencies.ts";
import {
  DESTINATION_FACTS,
  destinationFactsFor,
  destinationFactsSchemaFor,
} from "../../src/config/destination-facts.data.ts";

/** Spec 051 Appendix C, transcribed: currency and IANA zone of each new destination. */
const APPENDIX_C: Readonly<Record<string, readonly [string, string]>> = {
  AT: ["EUR", "Europe/Vienna"],
  BE: ["EUR", "Europe/Brussels"],
  BG: ["EUR", "Europe/Sofia"],
  HR: ["EUR", "Europe/Zagreb"],
  CY: ["EUR", "Asia/Nicosia"],
  CZ: ["CZK", "Europe/Prague"],
  DK: ["DKK", "Europe/Copenhagen"],
  EE: ["EUR", "Europe/Tallinn"],
  FI: ["EUR", "Europe/Helsinki"],
  GR: ["EUR", "Europe/Athens"],
  HU: ["HUF", "Europe/Budapest"],
  IE: ["EUR", "Europe/Dublin"],
  LV: ["EUR", "Europe/Riga"],
  LT: ["EUR", "Europe/Vilnius"],
  LU: ["EUR", "Europe/Luxembourg"],
  MT: ["EUR", "Europe/Malta"],
  PT: ["EUR", "Europe/Lisbon"],
  SK: ["EUR", "Europe/Bratislava"],
  SI: ["EUR", "Europe/Ljubljana"],
  SE: ["SEK", "Europe/Stockholm"],
  GB: ["GBP", "Europe/London"],
};

/** One fixture registry: two destinations, one priced in PLN. */
const context = {
  destinations: ["PL", "AT"],
  pricing: [{ countryIso2: "PL", currency: "PLN" }],
};
const pl = { iso2: "PL", currency: "PLN", ianaZone: "Europe/Warsaw" };
const at = { iso2: "AT", currency: "EUR", ianaZone: "Europe/Vienna" };

function messages(rows: unknown): string[] {
  const result = destinationFactsSchemaFor(context).safeParse(rows);
  return result.success
    ? []
    : result.error.issues.map((issue) => issue.message);
}

describe("the committed facts file (AC-3, AC-5)", () => {
  it("holds one row per registry destination, in no other code", () => {
    expect(DESTINATION_FACTS.map((row) => row.iso2).sort()).toStrictEqual(
      COUNTRIES.map((country) => country.iso2).sort(),
    );
  });

  it("gives each of the 21 exactly Appendix C's currency and zone", () => {
    for (const [iso2, [currency, ianaZone]] of Object.entries(APPENDIX_C)) {
      expect(destinationFactsFor(iso2), iso2).toStrictEqual({
        iso2,
        currency,
        ianaZone,
      });
    }
  });

  it("gives each priced destination its pricing record's currency", () => {
    for (const record of DESTINATION_PRICING) {
      expect(destinationFactsFor(record.countryIso2).currency).toBe(
        record.currency,
      );
    }
  });

  it("throws for a code with no row", () => {
    expect(() => destinationFactsFor("NO")).toThrow(
      "no destination facts for NO",
    );
  });
});

describe("the refinements, one fixture each (AC-3, T-03)", () => {
  it("accepts a fixture that holds every rule", () => {
    expect(messages([pl, at])).toStrictEqual([]);
  });

  it("refuses a priced destination whose currency differs from its pricing record", () => {
    expect(messages([{ ...pl, currency: "EUR" }, at])).toStrictEqual([
      "`PL` is priced in PLN but its facts row says EUR",
    ]);
  });

  it("refuses a registry destination with no row", () => {
    expect(messages([pl])).toStrictEqual([
      "destination `AT` has no facts row (currency and IANA zone)",
    ]);
  });

  it("refuses an unknown IANA zone", () => {
    expect(
      messages([pl, { ...at, ianaZone: "Europe/Atlantis" }]),
    ).toStrictEqual(["must be an IANA time zone such as Europe/Vienna"]);
  });

  it("refuses a currency outside src/config/currencies.ts", () => {
    expect(messages([pl, { ...at, currency: "ATS" }])).toStrictEqual([
      "must be an ISO 4217 code of src/config/currencies.ts",
    ]);
  });

  it("refuses a row for a code the registry does not hold (no stranger)", () => {
    expect(
      messages([
        pl,
        at,
        { iso2: "NO", currency: "NOK", ianaZone: "Europe/Oslo" },
      ]),
    ).toStrictEqual([
      "facts row for `NO`, which is not a destination of src/config/countries.ts",
    ]);
  });

  it("refuses a duplicate row", () => {
    expect(messages([pl, at, at])).toStrictEqual([
      "duplicate facts row for `AT`",
    ]);
  });
});

describe("migration 0073 inserts this file's values (AC-5)", () => {
  const sql = readFileSync(
    resolve(
      import.meta.dirname,
      "../../db/migrations/0073_more_destinations.sql",
    ),
    "utf8",
  );
  const countryRows = [
    ...sql.matchAll(/\('([A-Z]{2})', '([A-Z]{3})', '([A-Za-z_/]+)'\)/gu),
  ].map(([, iso2, currency, ianaZone]) => ({ iso2, currency, ianaZone }));
  const currencyRows = [
    ...sql.matchAll(/\('([A-Z]{3})', (\d), '([a-z0-9]+)'\)/gu),
  ].map(([, code, exponent, rounding]) => ({
    code,
    minorUnitExponent: Number(exponent),
    roundingStyle: rounding,
  }));

  it("inserts exactly the 21, each with the facts file's currency and zone", () => {
    expect(countryRows.map((row) => row.iso2)).toStrictEqual(
      Object.keys(APPENDIX_C),
    );
    for (const row of countryRows) {
      expect(row, row.iso2).toStrictEqual(destinationFactsFor(row.iso2 ?? ""));
    }
  });

  it("inserts each currency the 21 use with src/config/currencies.ts's exponent and rounding", () => {
    const needed = [...new Set(countryRows.map((row) => row.currency))].sort();
    expect(currencyRows.map((row) => row.code).sort()).toStrictEqual(needed);
    for (const row of currencyRows) {
      expect(row, row.code).toStrictEqual(
        CURRENCIES.find((currency) => currency.code === row.code),
      );
    }
  });
});
