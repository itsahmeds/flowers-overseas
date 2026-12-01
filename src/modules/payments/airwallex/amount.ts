/**
 * `toAirwallexAmount` and `fromAirwallexAmount` (spec 014 §5.2 "Money, never a float", AC-6;
 * TASK-500).
 *
 * Airwallex takes and returns amounts in **major** units as a JSON number. Our money is integer
 * minor units, so the conversion is text and integer work only: the decimal text is built from
 * the integer's digits, and read back from the number's shortest decimal text, digit by digit.
 * No multiplication, division or rounding touches money here.
 *
 * The charge table is explicit, one row per currency we charge in (GBP, EUR, PLN, exponent 2);
 * every other currency throws `UnsupportedCurrency`. The digit helpers take any exponent from 0
 * to 3, so a zero-exponent or three-exponent row is a reviewed table line, not new arithmetic.
 */
import { randomUUID } from "node:crypto";

import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import type { Money } from "@/modules/i18n";

import { UnsupportedCurrency, minorUnitsForProvider } from "../provider.ts";

/** Currency → its exponent at Airwallex, for the currencies an intent may be created in. */
const AIRWALLEX_CHARGE_EXPONENTS: Readonly<Record<string, number>> = {
  GBP: 2,
  EUR: 2,
  PLN: 2,
};

export const AIRWALLEX_CHARGE_CURRENCIES = Object.freeze(
  Object.keys(AIRWALLEX_CHARGE_EXPONENTS),
) as readonly string[];

/** An amount Airwallex sent that is not a plain non-negative decimal of the currency. A bug. */
export class AirwallexAmountInvalid extends Error {
  constructor(currency: string) {
    super(
      `an Airwallex amount in ${currency} is not a plain decimal within the currency's exponent`,
    );
    this.name = "AirwallexAmountInvalid";
  }
}

export function chargeExponent(currency: string): number {
  if (!Object.hasOwn(AIRWALLEX_CHARGE_EXPONENTS, currency)) {
    throw new UnsupportedCurrency(currency);
  }
  return AIRWALLEX_CHARGE_EXPONENTS[currency] as number;
}

/** An Airwallex currency code as ours, for the charge currencies only. */
export function airwallexChargeCurrency(code: string): CurrencyCode {
  const upper = code.toUpperCase();
  chargeExponent(upper);
  if (!isCurrencyCode(upper)) throw new UnsupportedCurrency(upper);
  return upper;
}

/** Non-negative integer minor units as decimal text with exactly `exponent` fraction digits. */
export function decimalTextOf(minor: number, exponent: number): string {
  const digits = String(minor).padStart(exponent + 1, "0");
  if (exponent === 0) return digits;
  return `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
}

/**
 * Decimal text with at most `exponent` fraction digits as integer minor units, or `null` for
 * anything else: a sign, an exponent (`1e3`), too many fraction digits, or a value past
 * `Number.MAX_SAFE_INTEGER` minor units.
 */
export function minorUnitsOfText(
  text: string,
  exponent: number,
): number | null {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (match === null) return null;
  const whole = match[1] ?? "";
  const fraction = match[2] ?? "";
  if (fraction.length > exponent) return null;
  const units = Number(`${whole}${fraction.padEnd(exponent, "0")}`);
  return Number.isSafeInteger(units) ? units : null;
}

/** The decimal text Airwallex is sent for `money`: `45.99`, `0.10`, `1.00`. */
export function toAirwallexAmount(money: Money): string {
  const exponent = chargeExponent(money.currency);
  return decimalTextOf(minorUnitsForProvider(money.amountMinor), exponent);
}

/** Integer minor units of an amount Airwallex reported (`1`, `1.5`, `1.50` → 100, 150, 150). */
export function fromAirwallexAmount(
  raw: number | string,
  currency: string,
): number {
  const exponent = chargeExponent(currency);
  const units = minorUnitsOfText(String(raw), exponent);
  if (units === null) throw new AirwallexAmountInvalid(currency);
  return units;
}

/**
 * A signed amount (a balance fact: a refund or a dispute debit is negative), in a currency with
 * the given exponent. Same digit rules, one optional leading minus.
 */
export function signedMinorUnitsOf(
  raw: number,
  currency: string,
  exponent: number,
): number {
  const text = String(raw);
  const negative = text.startsWith("-");
  const units = minorUnitsOfText(negative ? text.slice(1) : text, exponent);
  if (units === null) throw new AirwallexAmountInvalid(currency);
  return negative && units !== 0 ? -units : units;
}

/** A decimal that must reach the wire as a JSON number with exactly this text. */
export class AirwallexDecimal {
  readonly text: string;
  constructor(text: string) {
    if (!/^\d+(\.\d+)?$/.test(text)) throw new AirwallexAmountInvalid("text");
    this.text = text;
  }
}

/**
 * `JSON.stringify` for a request body, with every `AirwallexDecimal` written as a bare JSON
 * number whose text is exactly its own (`45.99`, `0.10`), never re-printed through a float.
 */
export function airwallexJson(body: unknown): string {
  const token = `airwallex-decimal-${randomUUID()}`;
  const json = JSON.stringify(body, (_key, value: unknown) =>
    value instanceof AirwallexDecimal ? `${token}:${value.text}` : value,
  );
  return json.replace(
    new RegExp(`"${token}:(\\d+(?:\\.\\d+)?)"`, "g"),
    (_match, text: string) => text,
  );
}
