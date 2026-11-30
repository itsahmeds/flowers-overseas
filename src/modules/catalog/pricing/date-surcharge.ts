/**
 * One date surcharge per date (spec 024 §2 "Peak surcharges and price", §13 Q3, AC-7; TASK-496).
 *
 * A peak day's surcharge is a `country_calendar_day` row since migration `0053`; the Sunday one
 * stays a `country_price` row. On a date with both, the peak replaces the Sunday surcharge: the
 * buyer pays one date surcharge, never two. A peak row with no surcharge leaves the Sunday one in
 * place. The peak amount applies to every product of the country, a product created after the row
 * included, and carries no row of its own.
 */
import type { CountryCalendarDay } from "@/modules/geo";

import { SurchargeSchema } from "../schemas";
import type { IsoDate, Surcharge } from "../types";

const PEAK_DAY_LABEL_KEY = "catalog.surcharge.peakDay";

/** The surcharge a calendar day puts on its date, or undefined when it carries none. */
export function peakSurcharge(day: CountryCalendarDay): Surcharge | undefined {
  if (
    day.kind !== "peak" ||
    day.surchargeMinor === null ||
    day.currency === null
  ) {
    return undefined;
  }
  return SurchargeSchema.parse({
    kind: "peak_day",
    amountMinor: day.surchargeMinor,
    currency: day.currency,
    appliesFrom: day.date,
    appliesTo: day.date,
    labelKey: PEAK_DAY_LABEL_KEY,
  });
}

/** The one surcharge of a date: the peak's when it has one, else the Sunday's, else none. */
export function dateSurchargeOn(input: {
  readonly sunday: Surcharge | undefined;
  readonly calendarDay: CountryCalendarDay | undefined;
}): Surcharge | undefined {
  const peak =
    input.calendarDay === undefined
      ? undefined
      : peakSurcharge(input.calendarDay);
  return peak ?? input.sunday;
}

/** The active calendar day of `countryIso` on `date`, if any. */
export function calendarDayOn(
  days: readonly CountryCalendarDay[],
  countryIso: string,
  date: IsoDate,
): CountryCalendarDay | undefined {
  return days.find(
    (day) => day.countryIso2 === countryIso && day.date === date,
  );
}
