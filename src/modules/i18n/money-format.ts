/**
 * @purpose The one money formatter, import-free: minor units to a currency string through `Intl` (TASK-522)
 * @spec 003
 *
 * `format.ts`'s `formatMoney` (registry and zod at its boundary) and `client.ts`'s (mirrored
 * tables, for a `"use client"` graph) both end here, so a price is rendered by exactly one piece
 * of code whichever entry a caller uses (spec 003 §4). This file has **no import**, so a client
 * island that formats money ships no zod and no locale registry (`tests/unit/
 * client-message-graph.test.ts`). `fo/no-adhoc-intl` allows `Intl` here as in `format.ts`.
 */

export interface FormatMoneyOptions {
  /**
   * Render the ISO code instead of the symbol (`45,00 EUR`), for the `title`/`aria-label` that
   * `plan/03` §7 asks for "for clarity across currencies". `Intl` places the code per locale, so
   * no caller concatenates one.
   */
  readonly withIsoCode?: boolean;
  /** `always` for an explicit `+`, e.g. a refund line or an FX delta. Default: `auto`. */
  readonly signDisplay?: "auto" | "always" | "exceptZero" | "never";
  /**
   * `short` drops the minor digits of a whole amount (`£5`, `25 zł`) and keeps them otherwise
   * (`€6.50`): the offer's own promotional words only (spec 050 §14 A-orchestrator-2026-10-25
   * item 3). A transaction amount never passes it.
   */
  readonly wholeAmount?: "short";
}

const currencyFormats = new Map<string, Intl.NumberFormat>();

/**
 * Shift `minorUnits` right by `exponent` digits, as text. This is the whole of the minor→major
 * conversion in the codebase (§5.3 "behavioural contracts"): string slicing on the decimal
 * digits of an integer, so the result is exact for every integer `bigint` can hold and for every
 * exponent, including 0 (HUF renders no fraction part at all).
 */
export function decimalString(
  minorUnits: number | bigint,
  exponent: number,
): Intl.StringNumericLiteral {
  const units = BigInt(minorUnits);
  const negative = units < 0n;
  const digits = (negative ? -units : units).toString();
  const sign = negative ? "-" : "";
  if (exponent === 0) {
    return `${sign}${digits}` as Intl.StringNumericLiteral;
  }
  const padded = digits.padStart(exponent + 1, "0");
  const split = padded.length - exponent;
  const whole = padded.slice(0, split);
  const fraction = padded.slice(split);
  // The cast is the one place a built string meets `Intl`'s `${number}` template type; the
  // string is a decimal literal by construction (sign, digits, `.`, digits).
  return `${sign}${whole}.${fraction}` as Intl.StringNumericLiteral;
}

/**
 * `amountMinor` of `currency` at `exponent` fraction digits, in the BCP 47 `tag`'s format. The
 * callers validate: `format.ts` by `MoneySchema` and the registry, `client.ts` by its mirrors.
 */
export function formatMinorMoney(
  tag: string,
  currency: string,
  amountMinor: number | bigint,
  exponent: number,
  opts: FormatMoneyOptions = {},
): string {
  const options: Intl.NumberFormatOptions = {
    style: "currency",
    currency,
    currencyDisplay: opts.withIsoCode === true ? "code" : "symbol",
    signDisplay: opts.signDisplay ?? "auto",
    ...(opts.wholeAmount === "short"
      ? { trailingZeroDisplay: "stripIfInteger" as const }
      : {}),
  };
  const key = `${tag}|${JSON.stringify(options)}`;
  let format = currencyFormats.get(key);
  if (format === undefined) {
    format = new Intl.NumberFormat(tag, options);
    currencyFormats.set(key, format);
  }
  const amount = decimalString(amountMinor, exponent);
  return SIGN_FIRST_LANGUAGES.has(primaryLanguage(tag))
    ? signFirst(format.formatToParts(amount))
    : format.format(amount);
}

/**
 * The languages whose writers put the currency sign before the amount in every region. CLDR's
 * `en-150` (the formatting tag of `/en`, spec 003 §14 A1) keeps the euro first ("€45.00") but puts
 * every other sign after the digits ("45.00 £", "50.96 US$"), which no English reader writes and
 * which put "about 39.24 £, 50.96 US$ or 207.77 PLN" beside "€55.90" on every `en` product page
 * (QA-17 of `docs/audits/qa-2026-12-08.md`; TASK-536). The digits, grouping, decimal mark and sign
 * stay the tag's; only the sign's place moves, as `en-GB` places it ("£45.00", "PLN 45.00").
 */
const SIGN_FIRST_LANGUAGES: ReadonlySet<string> = new Set(["en"]);

function primaryLanguage(tag: string): string {
  return (tag.split("-")[0] ?? tag).toLowerCase();
}

const NUMBER_PARTS: ReadonlySet<string> = new Set([
  "integer",
  "nan",
  "infinity",
]);

/**
 * `parts` with the currency sign moved in front of the digits (after a plus or minus sign), and
 * the space that separated it dropped; an alphabetic sign ("PLN") keeps a no-break space before
 * the digits. Parts already in that order are joined unchanged.
 */
function signFirst(parts: readonly Intl.NumberFormatPart[]): string {
  const at = parts.findIndex((part) => part.type === "currency");
  const firstDigit = parts.findIndex((part) => NUMBER_PARTS.has(part.type));
  const currency = parts[at];
  if (currency === undefined || at < firstDigit) {
    return parts.map((part) => part.value).join("");
  }
  const rest = parts.filter(
    (part, index) =>
      index !== at && !(part.type === "literal" && Math.abs(index - at) === 1),
  );
  const lead = rest.findIndex((part) => NUMBER_PARTS.has(part.type));
  const gap = /\p{L}$/u.test(currency.value) ? "\u00a0" : "";
  return [
    ...rest.slice(0, lead).map((part) => part.value),
    currency.value,
    gap,
    ...rest.slice(lead).map((part) => part.value),
  ].join("");
}
