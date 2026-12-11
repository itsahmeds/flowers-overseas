/**
 * Locale-correct formatting (spec 003 §2 "Formatters", §5.2, §5.3, §8 "Price display", AC-15…
 * AC-17; `plan/03` §7; TASK-036).
 *
 * This file and `collate.ts` are the **only** places in `src/` allowed to construct an `Intl.*`
 * formatter or call a `toLocale*` method; `fo/no-adhoc-intl` (TASK-037) is what makes that true
 * rather than stated. Everything a page renders as a number, a price, a percentage, a date, a
 * time, a list or a date range comes from one of the functions below, so "exactly one way to
 * render a price" (§4) is a fact about the import graph.
 *
 * Three rules shape the implementation.
 *
 *  1. **No float ever holds money.** `formatMoney` takes integer minor units (`number` or
 *     `bigint`) plus the currency's `minorUnitExponent` and builds a **decimal string** by digit
 *     shifting, which it hands to `Intl.NumberFormat` (ES2023 string input). There is no
 *     division, no `Number()`, no `toFixed` and no `Math.pow` on the money path — asserted both
 *     by formatting 9007199254740993 minor units exactly and by a source scan in
 *     `tests/unit/i18n-format.test.ts`. The same digit-shifting builds the percentage from
 *     integer basis points.
 *  2. **The caller passes our `LocaleCode`, never a BCP 47 tag.** The tag is resolved through
 *     `getLocaleRegistry()`, so a database-backed locale set (spec 002/012) moves formatting with
 *     it and no caller changes (AC-5). An unknown code throws: locale codes reach this module
 *     from the routing gate (`isLaunchLocale`), never raw from a URL.
 *  3. **Zone-bound values require a zone.** `formatTimeInZone` *and* `formatDate` take a required
 *     IANA zone, because in a relay "local" is ambiguous (§5.2, `plan/03` §10): a delivery date
 *     is a calendar date in the *recipient's* zone, and rendering it in the server's zone is how
 *     a bouquet arrives a day late. There is deliberately no zone-less overload.
 *
 * Two documented choices, so the reviewer does not have to reverse-engineer them:
 *
 *  - `formatNumber` groups thousands **always**, which is `plan/03` §7's expected `1 234,50` for
 *    `pl` rather than CLDR's `minimumGroupingDigits: 2` answer (`1234,5`). `formatMoney` keeps
 *    CLDR's default grouping, so a rendered price is exactly what ICU says a price looks like in
 *    that locale (`pl` prices below 10 000 zł are ungrouped) and the `currencies` fixture stays
 *    plain `Intl.NumberFormat` output as `tests/fixtures/index.ts` promises. Prices are the only
 *    money; quantities and measurements are the only plain numbers, so the two never sit side by
 *    side in one string.
 *  - `formatTimeInZone` renders the zone label with `Intl`'s own generic zone name
 *    (`timeZoneName: "longGeneric"` → "Central European Time"). `Intl` exposes no exemplar-city
 *    label, so §2's illustrative "14:00 Warsaw time" needs a city noun that only corridor data
 *    plus catalogue copy can supply (spec 008/004); this module refuses to hand-concatenate one.
 */
import { z } from "zod";

import {
  CURRENCY_CODES,
  type CurrencyCode,
  currencyConfig,
} from "../../config/currencies.ts";

import {
  type FormatMoneyOptions,
  decimalString,
  formatMinorMoney,
} from "./money-format.ts";
import { type LocaleCode, getLocaleRegistry } from "./registry.ts";
import { formatDuration as formatDurationIn } from "./time-format.ts";

/* -------------------------------------------------------------------------- */
/* Boundary schemas                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Integer minor units. `bigint` is accepted alongside `number` because AC-15 requires
 * 9007199254740993 (2^53 + 1) minor units to format *exactly*, and that value is not
 * representable as a JS `number` — `9007199254740993 === 9007199254740992` is `true`. A `number`
 * is therefore restricted to a safe integer (zod 4's `.int()` already rejects anything above
 * `Number.MAX_SAFE_INTEGER`) and anything larger must arrive as a `bigint`, which is also what
 * Postgres `bigint` columns hand back through Drizzle. This widens spec §5.3's stated
 * `z.number().int()` to `number | bigint`; it rejects everything §5.3 rejects (a float, a
 * numeric string, `NaN`) and additionally refuses a `number` that has already lost precision.
 */
const MinorUnitsSchema = z.union([z.bigint(), z.number().int()]);

/**
 * ISO-4217 code, restricted to the configured currency set (`src/config/currencies.ts`). The
 * assertion re-attaches the literal union `CurrencyCode` to `CURRENCY_CODES`, which
 * `src/config/currencies.ts` widens to `readonly string[]` for its seed projection; both are
 * derived from the same tuple, and `tests/unit/i18n-format.test.ts` asserts the two agree.
 */
const CurrencyCodeSchema = z.enum(CURRENCY_CODES as readonly CurrencyCode[]);

/**
 * Money is an integer amount of minor units plus a currency — never a decimal, never a bare
 * number (`plan/12` §2, `fo/no-float-money`). Parsed on every `formatMoney` call, so a float
 * that slipped past `tsc` at an API boundary fails loudly at the last moment before display.
 */
export const MoneySchema = z
  .object({
    amountMinor: MinorUnitsSchema,
    currency: CurrencyCodeSchema,
  })
  .strict();

export interface Money {
  readonly amountMinor: number | bigint;
  readonly currency: CurrencyCode;
}

/** A valid IANA zone identifier, as accepted by ICU on this platform. */
const TimeZoneSchema = z.string().refine(isIanaTimeZone, {
  message: "must be an IANA time-zone identifier, e.g. `Europe/Warsaw`",
});

/** A `Date` that is not an Invalid Date (zod rejects `NaN` time values). */
const InstantSchema = z.date();

function isIanaTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Cached Intl instances                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Constructing an `Intl.*` formatter is the expensive part (locale data lookup), formatting is
 * cheap, and a product grid formats the same price shape a hundred times per render — so every
 * instance is memoised per (tag, options) key. The caches are module-level and unbounded by
 * design: the key space is the locale set times a handful of literal option objects.
 */
const numberFormats = new Map<string, Intl.NumberFormat>();
const dateTimeFormats = new Map<string, Intl.DateTimeFormat>();
const listFormats = new Map<string, Intl.ListFormat>();
const relativeTimeFormats = new Map<string, Intl.RelativeTimeFormat>();
const graphemeSegmenters = new Map<string, Intl.Segmenter>();

function cacheKey(tag: string, options: object): string {
  return `${tag}|${JSON.stringify(options)}`;
}

function numberFormat(
  tag: string,
  options: Intl.NumberFormatOptions,
): Intl.NumberFormat {
  const key = cacheKey(tag, options);
  const cached = numberFormats.get(key);
  if (cached !== undefined) return cached;
  const created = new Intl.NumberFormat(tag, options);
  numberFormats.set(key, created);
  return created;
}

function dateTimeFormat(
  tag: string,
  options: Intl.DateTimeFormatOptions,
): Intl.DateTimeFormat {
  const key = cacheKey(tag, options);
  const cached = dateTimeFormats.get(key);
  if (cached !== undefined) return cached;
  const created = new Intl.DateTimeFormat(tag, options);
  dateTimeFormats.set(key, created);
  return created;
}

function listFormat(
  tag: string,
  options: Intl.ListFormatOptions,
): Intl.ListFormat {
  const key = cacheKey(tag, options);
  const cached = listFormats.get(key);
  if (cached !== undefined) return cached;
  const created = new Intl.ListFormat(tag, options);
  listFormats.set(key, created);
  return created;
}

function relativeTimeFormat(
  tag: string,
  options: Intl.RelativeTimeFormatOptions,
): Intl.RelativeTimeFormat {
  const key = cacheKey(tag, options);
  const cached = relativeTimeFormats.get(key);
  if (cached !== undefined) return cached;
  const created = new Intl.RelativeTimeFormat(tag, options);
  relativeTimeFormats.set(key, created);
  return created;
}

function graphemeSegmenter(tag: string): Intl.Segmenter {
  const cached = graphemeSegmenters.get(tag);
  if (cached !== undefined) return cached;
  const created = new Intl.Segmenter(tag, { granularity: "grapheme" });
  graphemeSegmenters.set(tag, created);
  return created;
}

/**
 * Our locale code → the BCP 47 tag ICU is given. Read through the registry (rule 2 above), so
 * `en-gb` becomes `en-GB` in exactly one place and a hydrated registry can change a tag without
 * touching a formatter.
 *
 * The tag is the locale's **`formattingTag`**, not its `bcp47`: for `en` those differ
 * (`en-150` vs `en`) because `/en` is pan-European English — European date order, 24-hour clock,
 * Monday-first weeks — while its document language stays plain `en` (`src/config/locales.ts`,
 * AC-6, `docs/decisions-log.md` 2026-09-08). `bcp47` belongs to `<html lang>` and `hreflang`
 * and is deliberately not read here; for every other configured locale the two are equal.
 */
function tagFor(locale: LocaleCode): string {
  const config = getLocaleRegistry().get(locale);
  if (config === undefined) {
    throw new Error(`unknown locale code: ${locale}`);
  }
  return config.formattingTag;
}

/* -------------------------------------------------------------------------- */
/* The integer → decimal-string path                                           */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* Public formatters                                                           */
/* -------------------------------------------------------------------------- */

export type { FormatMoneyOptions } from "./money-format.ts";

/**
 * `minutes` as a short duration in `locale`'s words, hours and minutes or minutes under an hour
 * (spec 004 §14 A-founder-2026-10-24a item 10: the delivery countdown). The one implementation is
 * `time-format.ts`'s, which the browser reaches through `client.ts` with the same tag.
 */
export function formatDuration(minutes: number, locale: LocaleCode): string {
  return formatDurationIn(minutes, tagFor(locale));
}

/**
 * The only price renderer in the application. Integer minor units in, localised currency string
 * out; the price a buyer sees is the integer we charge, rendered (`CLAUDE.md`, §8).
 */
export function formatMoney(
  money: Money,
  locale: LocaleCode,
  opts: FormatMoneyOptions = {},
): string {
  const { amountMinor, currency } = MoneySchema.parse(money);
  const { minorUnitExponent } = currencyConfig(currency);
  return formatMinorMoney(
    tagFor(locale),
    currency,
    amountMinor,
    minorUnitExponent,
    opts,
  );
}

/**
 * Integer minor units as a **locale-independent** decimal string at the currency's exponent —
 * `{ amountMinor: 4590, currency: "EUR" }` → `"45.90"` (spec 005 §6 "the price identity", AC-11;
 * TASK-067).
 *
 * This is not a *formatter*: there is no locale, no symbol, no grouping and no `Intl` involved.
 * It exists because schema.org's `Offer.price` is a machine value that must use a dot separator
 * and the currency's own number of fraction digits, and because the alternative — a second
 * digit-shifting implementation inside `modules/catalog` — would be a second money-rendering path
 * in a codebase whose whole money story is that there is exactly one (`plan/12` §2, §4). It
 * shares `decimalString()` with `formatMoney`, so the digits a page prints and the digits the
 * JSON-LD carries are produced by the same code and cannot drift by a cent (`plan/02` §15's
 * manual-action risk).
 */
export function moneyDecimalString(money: Money): string {
  const { amountMinor, currency } = MoneySchema.parse(money);
  const { minorUnitExponent } = currencyConfig(currency);
  return decimalString(amountMinor, minorUnitExponent);
}

export interface FormatNumberOptions {
  /** Exact number of fraction digits (minimum and maximum both). Default: CLDR's choice. */
  readonly fractionDigits?: number;
  /** `auto` restores CLDR's `minimumGroupingDigits`; the default groups always (see header). */
  readonly grouping?: "always" | "auto";
}

/** Plain numbers: quantities, counts, distances, stem counts. Never money (`formatMoney`). */
export function formatNumber(
  value: number | bigint,
  locale: LocaleCode,
  opts: FormatNumberOptions = {},
): string {
  const fractionDigits = z
    .number()
    .int()
    .min(0)
    .max(20)
    .optional()
    .parse(opts.fractionDigits);
  return numberFormat(tagFor(locale), {
    useGrouping: opts.grouping ?? "always",
    ...(fractionDigits === undefined
      ? {}
      : {
          minimumFractionDigits: fractionDigits,
          maximumFractionDigits: fractionDigits,
        }),
  }).format(value);
}

/**
 * VAT and every other rate is carried as integer basis points (`plan/07` §2 wording, §8), so
 * 2000 → `20%` in `en-gb`, `20 %` in `de`. The bp integer is digit-shifted by four to the
 * decimal string `Intl` multiplies back by 100; up to two fraction digits survive (1950 →
 * `19,5 %`), which is every rate a basis-point integer can express that a buyer must read.
 */
export function formatPercentFromBasisPoints(
  basisPoints: number,
  locale: LocaleCode,
): string {
  const bp = z.number().int().parse(basisPoints);
  return numberFormat(tagFor(locale), {
    style: "percent",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(decimalString(bp, 4));
}

/**
 * Spec 030b §5.2 `format.ts` (TASK-440): the admin finance formatters. Each builds an exact
 * decimal string by integer arithmetic (`decimalString`) and hands that string to
 * `Intl.NumberFormat`, so no float is ever formed.
 *
 *  - `formatRatePpm(865000, "EUR", "GBP")` → `1 EUR = 0.865000 GBP`: a rate in parts per million
 *    of the quote currency per one unit of the base, six decimals always (§7 "Formatting");
 *  - `formatPercentBp(2536)` → `25.36%`: basis points of a percentage, two decimals always (a
 *    margin; `formatPercentFromBasisPoints` is the buyer-facing VAT rate with up to two);
 *  - `formatRatingBp(9000)` → `4.50`: a 0 to 10 000 bp rating on the five-point scale, two
 *    decimals, half away from zero.
 */
export function formatRatePpm(
  ratePpm: number | bigint,
  base: string,
  quote: string,
  locale: LocaleCode,
): string {
  const ppm = BigInt(
    z
      .union([z.number().int().positive(), z.bigint().positive()])
      .parse(ratePpm),
  );
  const rate = numberFormat(tagFor(locale), {
    minimumFractionDigits: 6,
    maximumFractionDigits: 6,
    useGrouping: "always",
  }).format(decimalString(ppm, 6));
  const one = numberFormat(tagFor(locale), {}).format(1);
  return `${one} ${base} = ${rate} ${quote}`;
}

export function formatPercentBp(
  basisPoints: number | bigint,
  locale: LocaleCode,
): string {
  const bp = BigInt(z.union([z.number().int(), z.bigint()]).parse(basisPoints));
  return numberFormat(tagFor(locale), {
    style: "percent",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(decimalString(bp, 4));
}

export function formatRatingBp(
  basisPoints: number | bigint,
  locale: LocaleCode,
): string {
  const bp = BigInt(
    z
      .union([z.number().int().min(0).max(10_000), z.bigint()])
      .parse(basisPoints),
  );
  // bp × 5 ÷ 10 000 out of 5, in hundredths: bp ÷ 20, half away from zero (bp is never negative).
  const hundredths = (bp * 2n + 20n) / 40n;
  return numberFormat(tagFor(locale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(decimalString(hundredths, 2));
}

/**
 * Spec 030b §5.3 (TASK-440): an amount in minor units as a plain number in its currency's
 * exponent, no symbol (`5302` EUR → `53.02`, `-19` → `-0.19`): the finance tables name the
 * reporting currency in the column header and show the number only.
 */
export function formatMinorNumber(
  amountMinor: number | bigint,
  currency: CurrencyCode,
  locale: LocaleCode,
): string {
  const units = BigInt(
    z.union([z.number().int(), z.bigint()]).parse(amountMinor),
  );
  const { minorUnitExponent } = currencyConfig(currency);
  return numberFormat(tagFor(locale), {
    minimumFractionDigits: minorUnitExponent,
    maximumFractionDigits: minorUnitExponent,
  }).format(decimalString(units, minorUnitExponent));
}

/**
 * `short` is the numeric form (`14/02/2027` / `14.02.2027`) for tables and metadata;
 * `deliveryDate` is `plan/03` §7's unambiguous weekday + month-name form (`Sat 13 Feb`,
 * `Sa., 13. Feb.`, `sob., 13 lut`) and is the one a buyer picks and a florist reads.
 *
 * `calendarDate` is the third, added by TASK-091 for spec 007's occasion calendar: the full
 * weekday, day, month **and year** the corridor artboards print ("Sunday 1 November 2026"). The
 * year is load-bearing there and nowhere else — the calendar is a twelve-month window that
 * crosses a new year, so `deliveryDate`'s year-less form would print two "8 March" rows a year
 * apart. It is a style on the one formatter rather than an `Intl` call in the calendar component,
 * because `fo/no-adhoc-intl` allows exactly one door (spec 003 §2, AC-21).
 *
 * `dayMonth` is the fourth, added by TASK-178 for spec 004 §14 A21 clause 6's equivalents line:
 * the day and the full month name only ("8 September", "8. September", "8 września"), the date
 * of the exchange rate the artboards print. No weekday and no year: a rate is shown only while it
 * is under 48 hours old, so the year can never be ambiguous on the page.
 *
 * `dayMonthShort` is `deliveryDate` without its weekday ("15 Dec", "15. Dez.", "15 gru", "Dec 15"),
 * added by TASK-654 for the product page's date chip, which prints the weekday on a line of its
 * own above it (`formatDateParts(…, "deliveryDate").weekday`) so neither line re-breaks when the
 * display face swaps in.
 *
 * `dayMonthTime` is the fifth, added by TASK-218 for spec 012's audit log (artboard
 * `admin-audit-desktop.dc.html`): the day, the short month and a 24-hour time ("5 Oct, 12:02"),
 * in the viewer's zone, which the column header names. Admin-only; no buyer page prints it.
 *
 * Three more, added by TASK-222 for spec 012's order detail (artboard
 * `admin-order-detail-desktop.dc.html`), each in the viewer's zone and admin-only:
 * `dayMonthYearTime` is the placed instant in the page head ("5 Oct 2026, 11:05"),
 * `dayMonthTimeSeconds` a timeline event ("5 Oct, 11:05:02", where events a second apart must
 * read apart), and `time` an assignment's offer and answer ("11:05").
 *
 * Two more, added by TASK-338 for spec 018's tracking page (artboard
 * `track-order-desktop.dc.html`), each in the **destination's** zone: `stepTime` dates a timeline
 * step with the short zone name ("Tue 6 Oct, 19:22 CEST", spec 018 §7 "Formatting"), and
 * `weekdayDayMonth` is the delivery line and the calendar tile ("Thursday 8 October"; no year,
 * because a tracking link lives 90 days after the delivery date).
 *
 * `monthName` is the month alone, standalone ("March", "März", "marzec"), added by TASK-353 for
 * spec 018 C.7.4's reminder form (`account-reminders-*`: the month select). Read in UTC.
 * `longDate` is the sixth, added by TASK-322 for spec 044's blog (artboards `blog-index-*` and
 * `blog-post-*`): the day, the full month name and the year with no weekday ("21 October 2026",
 * "21. Oktober 2026", "21 października 2026"), the absolute date a post was published or updated.
 * `calendarDate` would add a weekday the artboards do not print, and a post's date is never
 * relative (§2.7), so the year is always there.
 */
export type DateStyle =
  | "short"
  | "deliveryDate"
  | "calendarDate"
  | "dayMonth"
  | "dayMonthShort"
  | "dayMonthTime"
  | "dayMonthYear"
  | "dayMonthYearTime"
  | "dayMonthTimeSeconds"
  | "time"
  | "stepTime"
  | "weekdayDayMonth"
  | "monthName"
  // Spec 022a §7 (TASK-372, TASK-373): a review's "Delivered {month year}", month long.
  | "monthYear"
  | "longDate";

const DATE_STYLE_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  short: { day: "2-digit", month: "2-digit", year: "numeric" },
  deliveryDate: { weekday: "short", day: "numeric", month: "short" },
  dayMonth: { day: "numeric", month: "long" },
  dayMonthShort: { day: "numeric", month: "short" },
  monthName: { month: "long" },
  longDate: { day: "numeric", month: "long", year: "numeric" },
  dayMonthTime: {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  },
  calendarDate: {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  },
  // Spec 012 (TASK-221): a calendar day with its year, "2 Oct 2026" (signed terms, days off).
  dayMonthYear: { day: "numeric", month: "short", year: "numeric" },
  dayMonthYearTime: {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  },
  dayMonthTimeSeconds: {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  },
  time: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  stepTime: {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZoneName: "short",
  },
  weekdayDayMonth: { weekday: "long", day: "numeric", month: "long" },
  monthYear: { month: "long", year: "numeric" },
};

/**
 * Render a calendar date in a given IANA zone. The zone is required (rule 3): the same instant
 * is two different calendar dates either side of midnight, and the date that matters is the one
 * in the recipient's country.
 */
export function formatDate(
  date: Date,
  locale: LocaleCode,
  style: DateStyle,
  timeZone: string,
): string {
  const instant = InstantSchema.parse(date);
  const zone = TimeZoneSchema.parse(timeZone);
  return dateTimeFormat(tagFor(locale), {
    ...DATE_STYLE_OPTIONS[style],
    timeZone: zone,
  }).format(instant);
}

/** `YYYY-MM-DDTHH:mm`, the value of an `<input type="datetime-local">`. */
const WALL_CLOCK = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/u;

/** The numeric wall-clock parts of `instant` in `timeZone`, through the one `Intl` door. */
function wallClockParts(instant: Date, timeZone: string): number[] {
  const parts = dateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const value = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return [
    value("year"),
    value("month"),
    value("day"),
    value("hour"),
    value("minute"),
  ];
}

/**
 * The instant a wall-clock time names in `timeZone` (spec 047 §13 Q13, TASK-446: codes are entered
 * in Europe/London and stored in UTC). `local` is `YYYY-MM-DDTHH:mm`; null when it is not one. A
 * time the clocks skip (the spring-forward hour) moves forward by the gap; a time they repeat
 * (the autumn hour) is the first of the two.
 */
export function wallClockToInstant(
  local: string,
  timeZone: string,
): Date | null {
  const match = WALL_CLOCK.exec(local);
  if (match === null) return null;
  const zone = TimeZoneSchema.parse(timeZone);
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  if (Number.isNaN(asUtc)) return null;
  const offsetAt = (instant: number): number => {
    const [y, mo, d, h, mi] = wallClockParts(new Date(instant), zone) as [
      number,
      number,
      number,
      number,
      number,
    ];
    return Date.UTC(y, mo - 1, d, h, mi) - instant;
  };
  const halfDay = 43_200_000;
  const before = asUtc - offsetAt(asUtc - halfDay);
  const after = asUtc - offsetAt(asUtc + halfDay);
  const valid = [before, after].filter((c) => offsetAt(c) === asUtc - c);
  // Both valid: the repeated autumn hour, take the first. None: the skipped spring hour, which
  // moves forward by the gap.
  return new Date(valid.length > 0 ? Math.min(...valid) : before);
}

/** `instant` as `YYYY-MM-DDTHH:mm` in `timeZone`, for an `<input type="datetime-local">`. */
export function instantToWallClock(instant: Date, timeZone: string): string {
  const [year, month, day, hour, minute] = wallClockParts(
    InstantSchema.parse(instant),
    TimeZoneSchema.parse(timeZone),
  ).map((n) => String(n).padStart(2, "0"));
  return `${year ?? ""}-${month ?? ""}-${day ?? ""}T${hour ?? ""}:${minute ?? ""}`;
}

/** The four parts of one `calendarDate` value, each the locale's own spelling of it. */
export interface DateParts {
  readonly day: string;
  readonly month: string;
  readonly weekday: string;
  readonly year: string;
}

/**
 * A country's name in the locale's language, through `Intl.DisplayNames` (spec 010 §2 step 2:
 * the buyer's country of residence, every country selectable). An unknown code reads as itself.
 */
export function formatRegionName(
  countryIso: string,
  locale: LocaleCode,
): string {
  const code = z
    .string()
    .regex(/^[A-Z]{2}$/u)
    .parse(countryIso);
  return (
    new Intl.DisplayNames([tagFor(locale)], {
      type: "region",
      fallback: "code",
    }).of(code) ?? code
  );
}

/**
 * A currency's name in the locale's language, through `Intl.DisplayNames` (spec 047 §7: the
 * `wrongCurrency` refusal names the currency, "Euro", "złoty"; TASK-447). An unknown code reads as
 * itself.
 */
export function formatCurrencyName(
  currencyCode: string,
  locale: LocaleCode,
): string {
  const code = z
    .string()
    .regex(/^[A-Z]{3}$/u)
    .parse(currencyCode);
  return (
    new Intl.DisplayNames([tagFor(locale)], {
      type: "currency",
      fallback: "code",
    }).of(code) ?? code
  );
}

/**
 * A language's name in the locale's language, through `Intl.DisplayNames` (spec 046 §5.3: the
 * feeds pages name a feed "Poland · Polish"; TASK-455). `languageTag` is a BCP 47 tag; a region
 * subtag is named in full ("English (United Kingdom)"). An unknown tag reads as itself.
 */
export function formatLanguageName(
  languageTag: string,
  locale: LocaleCode,
): string {
  const tag = z
    .string()
    .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/u)
    .parse(languageTag);
  return (
    new Intl.DisplayNames([tagFor(locale)], {
      type: "language",
      languageDisplay: "standard",
      fallback: "code",
    }).of(tag) ?? tag
  );
}

/**
 * The day, month, weekday and year of **one** `calendarDate` value, as `Intl` spells each part in
 * that value (spec 004 §14 A23 clause 5; TASK-187). The country occasion page's date card sets them
 * apart ("26" · "May" · "Wednesday" · "2027"); they come from `formatToParts` of the same
 * formatter and options `formatDate(…, "calendarDate", zone)` uses, so the parts can never name a
 * different day from the sentence beside them, and no component touches `Intl`.
 *
 * `style` picks the preset the parts come from: `calendarDate` (the default, long weekday) or
 * `deliveryDate` (short weekday and month), which the checkout's day tiles set apart ("Thu" ·
 * "8"; spec 010 §5.3, TASK-204).
 */
export function formatDateParts(
  date: Date,
  locale: LocaleCode,
  timeZone: string,
  style: "calendarDate" | "deliveryDate" = "calendarDate",
): DateParts {
  const instant = InstantSchema.parse(date);
  const zone = TimeZoneSchema.parse(timeZone);
  const parts = dateTimeFormat(tagFor(locale), {
    ...DATE_STYLE_OPTIONS[style],
    timeZone: zone,
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return {
    day: part("day"),
    month: part("month"),
    weekday: part("weekday"),
    year: part("year"),
  };
}

/** Which zone label `formatTimeInZone` appends; `longGeneric` is the default (see header). */
export type ZoneNameStyle = "long" | "short" | "longGeneric" | "shortGeneric";

export interface FormatTimeInZoneOptions {
  readonly zoneName?: ZoneNameStyle;
}

/**
 * A wall-clock time in an explicit zone, with the zone named — the cutoff wording of `plan/03`
 * §7/§10 ("shown in the recipient's local time with explicit zone"). There is no zone-less
 * overload, and the zone is validated, so a cutoff cannot be rendered in the server's zone by
 * omission (AC-17).
 */
export function formatTimeInZone(
  instant: Date,
  locale: LocaleCode,
  timeZone: string,
  opts: FormatTimeInZoneOptions = {},
): string {
  const at = InstantSchema.parse(instant);
  const zone = TimeZoneSchema.parse(timeZone);
  return dateTimeFormat(tagFor(locale), {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: zone,
    timeZoneName: opts.zoneName ?? "longGeneric",
  }).format(at);
}

/* -------------------------------------------------------------------------- */
/* The zone reader: ICU's only non-formatting door (spec 009 §2; `plan/03` §10). */
/* -------------------------------------------------------------------------- */

/**
 * A wall clock in some IANA zone, as integers. Months are 1–12 and days 1–31, i.e. what a human
 * reads off a calendar, not `Date`'s zero-based month.
 */
export interface ZonedClock {
  readonly year: number;
  /** 1–12. */
  readonly month: number;
  /** 1–31. */
  readonly day: number;
  /** 0–23, on a 24-hour clock: midnight is `0`, never `24`. */
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

/**
 * **What time is it in `timeZone` at `instant`?** — the one primitive spec 009's delivery
 * calendar needs from ICU, and the only function in this file that returns numbers instead of a
 * string.
 *
 * It is here, in a module whose header says "no date is computed here", for one reason and it is
 * a rule rather than a preference: `fo/no-adhoc-intl` denies `Intl.*` everywhere in `src/` except
 * this file and `collate.ts`, and `CLAUDE.md` forbids disabling a lint rule. ICU's zone database
 * is the only source in the runtime for "was Warsaw on CET or CEST at this instant" (Node ships
 * no `Temporal` and the project has no date dependency), so either the door is opened here or a
 * second `Intl` door is opened somewhere else. **Nothing is computed here**: no day is added, no
 * cutoff is compared, no window is built, no date is rendered. The arithmetic that turns these
 * integers into a delivery grid, and every DST decision in it, stays in
 * `src/modules/geo/delivery/` where `plan/03` §9/§10 and spec 009 §3 put it.
 *
 * `hourCycle: "h23"` is load-bearing: `hour12` locales render midnight as `24` under `h24` and as
 * `12 AM` under the default, and a delivery calendar that read midnight as hour 24 would put the
 * cutoff comparison a day out. The tag is fixed at `en-US-u-ca-iso8601` — not the reader's locale
 * — because the answer is a number, not copy: a Hijri or Buddhist calendar (locales `ar-SA`,
 * `th-TH` select them by default) would return a different `year` for the same instant.
 *
 * @throws when `timeZone` is not an IANA identifier ICU knows, or `instant` is an Invalid Date.
 */
export function zonedClock(instant: Date, timeZone: string): ZonedClock {
  const at = InstantSchema.parse(instant);
  const zone = TimeZoneSchema.parse(timeZone);
  const parts = dateTimeFormat(ZONE_CLOCK_TAG, {
    ...ZONE_CLOCK_OPTIONS,
    timeZone: zone,
  }).formatToParts(at);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((candidate) => candidate.type === type);
    if (part === undefined) {
      throw new Error(
        `ICU returned no \`${type}\` part for zone \`${zone}\`: the zone clock cannot be read`,
      );
    }
    return Number(part.value);
  };
  // `era` is requested so a year before 1 CE is not silently read as its positive mirror; the
  // delivery calendar never sees one, and a reader that did would rather have the throw.
  const era = parts.find((candidate) => candidate.type === "era")?.value;
  if (era !== undefined && era !== "AD") {
    throw new Error(
      `zone clock in \`${zone}\` fell in era \`${era}\`; only the common era is supported`,
    );
  }
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

/** Fixed, deliberately not the reader's locale — see `zonedClock`. */
const ZONE_CLOCK_TAG = "en-US-u-ca-iso8601";

const ZONE_CLOCK_OPTIONS: Intl.DateTimeFormatOptions = {
  era: "short",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
};

/**
 * Thresholds for picking the unit `Intl.RelativeTimeFormat` is given, coarsest last. The month
 * and year lengths are the display approximations 30 and 365 days, not calendar lengths: this
 * function chooses a *word* for a rounded age ("2 hours ago", "last year"), and an average-length
 * year would render exactly twelve months ago as "11 months ago". Calendar-exact arithmetic —
 * occasion dates, cutoffs, DST — is spec 009 and does not go through here (§2 "No date is
 * computed here").
 */
const RELATIVE_UNITS: readonly {
  unit: Intl.RelativeTimeFormatUnit;
  ms: number;
}[] = [
  { unit: "second", ms: 1000 },
  { unit: "minute", ms: 60_000 },
  { unit: "hour", ms: 3_600_000 },
  { unit: "day", ms: 86_400_000 },
  { unit: "week", ms: 604_800_000 },
  { unit: "month", ms: 2_592_000_000 },
  { unit: "year", ms: 31_536_000_000 },
];

/**
 * `from` expressed relative to `to`: "2 hours ago" for an event two hours before the reference
 * instant, "in 3 days" for one after it. Used by the tracking page (`plan/03` §7) and by
 * anything that says how stale a status is. No date is *computed* here — occasion arithmetic,
 * cutoffs and DST are spec 009.
 */
export function formatRelativeTime(
  from: Date,
  to: Date,
  locale: LocaleCode,
): string {
  const start = InstantSchema.parse(from);
  const reference = InstantSchema.parse(to);
  const deltaMs = start.getTime() - reference.getTime();
  const magnitude = Math.abs(deltaMs);
  let chosen = RELATIVE_UNITS[0];
  for (const candidate of RELATIVE_UNITS) {
    if (magnitude >= candidate.ms) chosen = candidate;
  }
  if (chosen === undefined) throw new Error("no relative-time unit configured");
  const value = Math.trunc(deltaMs / chosen.ms);
  return relativeTimeFormat(tagFor(locale), { numeric: "auto" }).format(
    value,
    chosen.unit,
  );
}

/**
 * `conjunction` = "a, b and c"; `disjunction` = "a, b or c" (`plan/03` §7 "Lists"); `unit` = "a, b"
 * with no final word, for a list a message continues (the home's "France, Germany and 4 more",
 * spec 004 §14 A-founder-2026-10-24a item 4.6).
 */
export type ListType = "conjunction" | "disjunction" | "unit";

export function formatList(
  items: readonly string[],
  locale: LocaleCode,
  type: ListType = "conjunction",
): string {
  const values = z.array(z.string()).parse(items);
  return listFormat(tagFor(locale), { style: "long", type }).format(values);
}

/**
 * A date range in one locale-correct string (`14–18.02.2027` in `pl`, `14.–18.02.27` in `de`) —
 * delivery windows and occasion promo windows. `plan/03` §7 and spec §2 scope `formatRange` to
 * dates; a money range ("from 45,00 €") is copy with one embedded price, so it stays an ICU
 * message key over `formatMoney` rather than a second money renderer here.
 */
export function formatRange(
  start: Date,
  end: Date,
  locale: LocaleCode,
  style: DateStyle,
  timeZone: string,
): string {
  const from = InstantSchema.parse(start);
  const until = InstantSchema.parse(end);
  const zone = TimeZoneSchema.parse(timeZone);
  return dateTimeFormat(tagFor(locale), {
    ...DATE_STYLE_OPTIONS[style],
    timeZone: zone,
  }).formatRange(from, until);
}

/** The two ends of a date range, each as `Intl` writes it, for a template that joins them in words. */
export interface RangeEnds {
  readonly start: string;
  readonly end: string;
}

/**
 * A date range split into its two ends (TASK-437), so a message key can join them in words
 * ("19 to 25 Oct 2026") instead of the dash `formatRange` prints (founder 2026-10-05: no dash
 * anywhere). The start is what `Intl.DateTimeFormat#formatRangeToParts` gives the start, with the
 * fields both ends share left to the end ("19", "26 Oct", "28 Dec 2026"; a field shared *before*
 * the start, as in `en-US`'s "Oct 19", stays with it); the end is the end date in full. A range
 * that collapses to one formatted value returns that value twice; the caller decides to print one.
 */
export function formatRangeEnds(
  start: Date,
  end: Date,
  locale: LocaleCode,
  style: DateStyle,
  timeZone: string,
): RangeEnds {
  const from = InstantSchema.parse(start);
  const until = InstantSchema.parse(end);
  const zone = TimeZoneSchema.parse(timeZone);
  const format = dateTimeFormat(tagFor(locale), {
    ...DATE_STYLE_OPTIONS[style],
    timeZone: zone,
  });
  const whole = format.format(until);
  const parts = format.formatRangeToParts(from, until);
  let lastStart = -1;
  parts.forEach((part, index) => {
    if (part.source === "startRange") lastStart = index;
  });
  if (lastStart === -1) return { start: whole, end: whole };
  const startText = parts
    .slice(0, lastStart + 1)
    .map((part) => part.value)
    .join("")
    .trim();
  return { start: startText, end: whole };
}

/**
 * How many letters a reader sees in `text` (spec 010 §2, §7, AC-10, §13 Q9; TASK-200).
 *
 * The card message, "sign as", the delivery note and the names are limited in **graphemes**, not
 * in UTF-16 code units: "ł" is one letter whether it arrives precomposed or as `l` plus a
 * combining stroke, "Ж" is one, and a family emoji built from four people and three zero-width
 * joiners is one. `text.length` would count that emoji as eleven and refuse a card a buyer can
 * see is well inside the limit.
 *
 * The text is normalised to NFC first, which is the form the checkout stores (§7), so the count
 * is the count of what is kept. `Intl.Segmenter` is constructed here and nowhere else
 * (`fo/no-adhoc-intl`), cached per locale like every other formatter in this file.
 */
export function countGraphemes(text: string, locale: LocaleCode): number {
  const value = z.string().parse(text).normalize("NFC");
  return Array.from(graphemeSegmenter(tagFor(locale)).segment(value)).length;
}
