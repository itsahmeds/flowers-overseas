/**
 * `toAirwallexAmount` / `fromAirwallexAmount` (spec 014 AC-6, T-06; TASK-500): exact decimal
 * text both ways, with no float arithmetic.
 */
import { describe, expect, it } from "vitest";

import { CURRENCY_CODES, isCurrencyCode } from "../../src/config/currencies.ts";
import {
  AIRWALLEX_CHARGE_CURRENCIES,
  AirwallexAmountInvalid,
  AirwallexDecimal,
  airwallexJson,
  decimalTextOf,
  fromAirwallexAmount,
  minorUnitsOfText,
  signedMinorUnitsOf,
  toAirwallexAmount,
} from "../../src/modules/payments/airwallex/amount.ts";
import { UnsupportedCurrency } from "../../src/modules/payments/provider.ts";

const CHARGED = ["GBP", "EUR", "PLN"] as const;

describe("the charge table", () => {
  it("is exactly GBP, EUR and PLN", () => {
    expect([...AIRWALLEX_CHARGE_CURRENCIES].sort()).toEqual([
      "EUR",
      "GBP",
      "PLN",
    ]);
  });

  it("refuses every other configured currency, both ways", () => {
    const others = CURRENCY_CODES.filter(isCurrencyCode).filter(
      (code) => !(CHARGED as readonly string[]).includes(code),
    );
    expect(others.length).toBeGreaterThan(0);
    for (const currency of others) {
      expect(() => toAirwallexAmount({ amountMinor: 100, currency })).toThrow(
        UnsupportedCurrency,
      );
      expect(() => fromAirwallexAmount(1, currency)).toThrow(
        UnsupportedCurrency,
      );
    }
  });
});

describe("toAirwallexAmount: always exactly two decimals", () => {
  it.each([
    [0, "0.00"],
    [1, "0.01"],
    [10, "0.10"],
    [100, "1.00"],
    [4599, "45.99"],
    [9_999_999, "99999.99"],
    [Number.MAX_SAFE_INTEGER, "90071992547409.91"],
  ])("%i minor units → %s", (minor, text) => {
    for (const currency of CHARGED) {
      expect(toAirwallexAmount({ amountMinor: minor, currency })).toBe(text);
    }
  });

  it("takes a bigint (Drizzle's bigint column) exactly", () => {
    expect(toAirwallexAmount({ amountMinor: 4599n, currency: "EUR" })).toBe(
      "45.99",
    );
  });

  it("refuses a negative, fractional or unsafe amount", () => {
    for (const minor of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, Number.NaN]) {
      expect(() =>
        toAirwallexAmount({ amountMinor: minor, currency: "GBP" }),
      ).toThrow();
    }
  });
});

describe("fromAirwallexAmount", () => {
  it("reads 1, 1.5 and 1.50 as 100, 150 and 150, from a number or its text", () => {
    expect(fromAirwallexAmount(1, "GBP")).toBe(100);
    expect(fromAirwallexAmount(1.5, "GBP")).toBe(150);
    expect(fromAirwallexAmount("1.50", "GBP")).toBe(150);
    expect(fromAirwallexAmount(0, "GBP")).toBe(0);
    expect(fromAirwallexAmount(0.01, "EUR")).toBe(1);
    expect(fromAirwallexAmount(99_999.99, "PLN")).toBe(9_999_999);
  });

  it.each([
    "45.999",
    "-1",
    "1e3",
    "1.",
    ".5",
    "",
    " 1",
    "0x10",
    "1,00",
    "Infinity",
    "NaN",
  ])("refuses %j", (raw) => {
    expect(() => fromAirwallexAmount(raw, "GBP")).toThrow(
      AirwallexAmountInvalid,
    );
  });

  it("refuses a number whose shortest text is not plain (1e21, -1, 45.999)", () => {
    for (const raw of [1e21, -1, 45.999]) {
      expect(() => fromAirwallexAmount(raw, "GBP")).toThrow(
        AirwallexAmountInvalid,
      );
    }
  });
});

describe("the round trip, every integer 1 to 10 000 000 (property)", () => {
  for (const currency of CHARGED) {
    it(`is exact in ${currency}, through the JSON number Airwallex sends`, () => {
      let mismatches = 0;
      for (let minor = 1; minor <= 10_000_000; minor += 1) {
        const text = toAirwallexAmount({ amountMinor: minor, currency });
        // What Airwallex sends back is a JSON number: parse the text as JSON does.
        if (fromAirwallexAmount(JSON.parse(text) as number, currency) !== minor)
          mismatches += 1;
      }
      expect(mismatches).toBe(0);
    });
  }
});

describe("the digit helpers for other exponents (a future zero- or three-decimal row)", () => {
  it.each([
    [0, 0, "0"],
    [0, 1234, "1234"],
    [3, 1, "0.001"],
    [3, 1234, "1.234"],
    [3, 1_000, "1.000"],
  ])("exponent %i: %i ↔ %s", (exponent, minor, text) => {
    expect(decimalTextOf(minor, exponent)).toBe(text);
    expect(minorUnitsOfText(text, exponent)).toBe(minor);
  });

  it("refuses more fraction digits than the exponent", () => {
    expect(minorUnitsOfText("1.5", 0)).toBeNull();
    expect(minorUnitsOfText("1.2345", 3)).toBeNull();
  });

  it("round-trips 1 to 100 000 at exponents 0 and 3", () => {
    for (const exponent of [0, 3]) {
      for (let minor = 1; minor <= 100_000; minor += 1) {
        expect(minorUnitsOfText(decimalTextOf(minor, exponent), exponent)).toBe(
          minor,
        );
      }
    }
  });
});

describe("signed balance amounts", () => {
  it("reads a refund debit as negative minor units", () => {
    expect(signedMinorUnitsOf(-10, "EUR", 2)).toBe(-1000);
    expect(signedMinorUnitsOf(-0.05, "EUR", 2)).toBe(-5);
    expect(signedMinorUnitsOf(44.65, "EUR", 2)).toBe(4465);
    expect(signedMinorUnitsOf(0, "EUR", 2)).toBe(0);
    expect(() => signedMinorUnitsOf(-1.234, "EUR", 2)).toThrow(
      AirwallexAmountInvalid,
    );
  });
});

describe("the serialised body carries the amount text verbatim", () => {
  it.each(["0.10", "1.00", "45.99", "99999.99", "0.00"])("%s", (text) => {
    const json = airwallexJson({
      request_id: "r",
      amount: new AirwallexDecimal(text),
      nested: { amount: new AirwallexDecimal(text) },
    });
    expect(json).toBe(
      `{"request_id":"r","amount":${text},"nested":{"amount":${text}}}`,
    );
    expect(JSON.parse(json)).toEqual({
      request_id: "r",
      amount: Number(text),
      nested: { amount: Number(text) },
    });
  });

  it("leaves a string that looks like a decimal a string", () => {
    expect(airwallexJson({ note: "45.99" })).toBe('{"note":"45.99"}');
  });

  it("refuses decimal text that is not plain", () => {
    for (const text of ["-1", "1e3", "", "1."]) {
      expect(() => new AirwallexDecimal(text)).toThrow(AirwallexAmountInvalid);
    }
  });
});
