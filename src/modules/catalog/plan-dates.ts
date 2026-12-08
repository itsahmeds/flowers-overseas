/**
 * The surcharge days a plan's dates must avoid (spec 049 §2 "Dates and cutoffs"; TASK-481).
 *
 * `planSchedule` and `isStandardDate` are pure and take surcharge dates as data; this reads them
 * from spec 005's `dateSurcharges()` for the span a plan can reach, in windows of at most
 * `SURCHARGE_WINDOW_DAYS` (the catalogue's range bound). In the catalogue since TASK-482, so the plan
 * page reads it without importing the plan service.
 */
import type { CountryIso2 } from "@/config/countries";
import { dateSurcharges } from "./pricing/resolve";
import { addDays, type StandardDateSources } from "@/modules/geo";

/** `dateSurcharges()`'s longest range, in days (spec 005's `MAX_SURCHARGE_RANGE_DAYS`). */
const SURCHARGE_WINDOW_DAYS = 366;

/** Twelve months of deliveries, the last moved forward at most a month: 13 months and a margin. */
export const PLAN_SPAN_DAYS = 430;

/** The standard-date sources for `countryIso` from `from` over `days` days. */
export async function standardDateSources(
  countryIso: CountryIso2,
  from: string,
  days: number = PLAN_SPAN_DAYS,
): Promise<StandardDateSources> {
  const surchargeDates = new Set<string>();
  for (let offset = 0; offset < days; offset += SURCHARGE_WINDOW_DAYS) {
    const windowFrom = addDays(from, offset);
    const windowTo = addDays(
      from,
      Math.min(offset + SURCHARGE_WINDOW_DAYS, days) - 1,
    );
    for (const surcharge of await dateSurcharges(countryIso, {
      from: windowFrom,
      to: windowTo,
    })) {
      surchargeDates.add(surcharge.date);
    }
  }
  return { surchargeDates };
}
