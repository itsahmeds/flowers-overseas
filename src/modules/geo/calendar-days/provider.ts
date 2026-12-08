/**
 * Where the country calendar is read from (spec 024 §5.2 `provider.ts`; TASK-496).
 *
 * Two providers behind one interface, chosen like the catalogue's (spec 012b): the committed
 * `seed/data/calendar-days.json` for development, tests and a deployment without a build
 * database; the `country_calendar_day` table, active rows only, where the catalogue is served
 * from the database. Spec 005's `dateSurcharges()` reads peak surcharges through here, so the
 * amounts the migration moved out of `country_price` keep reaching every price.
 */
import calendarDaysFile from "../../../../seed/data/calendar-days.json" with { type: "json" };
import { destinationPricingFor } from "@/config/catalogue/prices.data";
import { cmsSourceFor } from "@/config/countries";
import { buildDatabaseConfigured } from "@/lib/build-login";
import { appEnvironment } from "@/lib/env.schema";

import { dbCalendarDayProvider } from "../db/calendar-days.ts";
import {
  type CountryCalendarDay,
  CountryCalendarDaySchema,
  CountryCalendarDaySeedSchema,
} from "./schemas.ts";

/** A source of every active calendar day, all destinations. */
export interface CalendarDayProvider {
  activeDays(): Promise<readonly CountryCalendarDay[]>;
}

/** The committed rows, each in its country's currency, with an id naming its natural key. */
const committedDays: readonly CountryCalendarDay[] = calendarDaysFile.rows.map(
  (raw) => {
    const row = CountryCalendarDaySeedSchema.parse(raw);
    return CountryCalendarDaySchema.parse({
      ...row,
      id: `seed:${row.countryIso2}:${row.date}`,
      currency:
        row.surchargeMinor === null
          ? null
          : destinationPricingFor(row.countryIso2).currency,
    });
  },
);

export const staticCalendarDayProvider: CalendarDayProvider = {
  activeDays: () => Promise.resolve(committedDays),
};

let swapped: CalendarDayProvider | undefined;

/** The composition root: the database where the catalogue is served from it, else the file. */
export function calendarDayProvider(): CalendarDayProvider {
  if (swapped !== undefined) return swapped;
  return cmsSourceFor(
    appEnvironment(process.env),
    buildDatabaseConfigured(),
  ) === "database"
    ? dbCalendarDayProvider
    : staticCalendarDayProvider;
}

/** Run `body` with `provider` as the calendar (the test seam; never in the barrel). */
export async function withCalendarDayProvider<T>(
  provider: CalendarDayProvider,
  body: () => Promise<T>,
): Promise<T> {
  if (swapped !== undefined) {
    throw new Error(
      "withCalendarDayProvider() is already swapping; one swap at a time",
    );
  }
  swapped = provider;
  try {
    return await body();
  } finally {
    swapped = undefined;
  }
}
