/**
 * The country calendar read from `country_calendar_day`, active rows only (spec 024 §5.2;
 * TASK-496). The database half of `calendar-days/provider.ts`, kept here with the module's other
 * database code (`pnpm check:no-db`).
 */
import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { withDbContext } from "@/lib/db";

import type { CalendarDayProvider } from "../calendar-days/provider.ts";
import {
  type CountryCalendarDay,
  CountryCalendarDaySchema,
} from "../calendar-days/schemas.ts";

const CalendarDayRow = z.object({
  id: z.uuid(),
  country_iso2: z.string(),
  date: z.string(),
  kind: z.string(),
  occasion_key: z.string().nullable(),
  surcharge_minor: z.coerce.number().int().nullable(),
  currency_code: z.string().nullable(),
  order_by_days_before: z.coerce.number().int().nullable(),
  order_by_local: z.string().nullable(),
  order_cap: z.coerce.number().int().nullable(),
});

/** One table row as the schema's shape. */
export function calendarDayFromRow(raw: unknown): CountryCalendarDay {
  const row = CalendarDayRow.parse(raw);
  return CountryCalendarDaySchema.parse({
    id: row.id,
    countryIso2: row.country_iso2,
    date: row.date,
    kind: row.kind,
    occasionKey: row.occasion_key,
    surchargeMinor: row.surcharge_minor,
    currency: row.currency_code,
    orderBy:
      row.order_by_days_before === null || row.order_by_local === null
        ? null
        : {
            daysBefore: row.order_by_days_before,
            localTime: row.order_by_local,
          },
    orderCap: row.order_cap,
  });
}

/** The active rows, joined to the country for its ISO code. */
export const ACTIVE_CALENDAR_DAYS_SQL = sql`
  SELECT d.id, c.iso2 AS country_iso2, to_char(d.date, 'YYYY-MM-DD') AS date, d.kind,
         d.occasion_key, d.surcharge_minor, d.currency_code, d.order_by_days_before,
         to_char(d.order_by_local, 'HH24:MI') AS order_by_local, d.order_cap
    FROM country_calendar_day d JOIN country c ON c.id = d.country_id
   WHERE d.retired_at IS NULL
   ORDER BY c.iso2, d.date`;

export const dbCalendarDayProvider: CalendarDayProvider = {
  activeDays: () =>
    withDbContext({ role: "public", requestId: randomUUID() }, async (db) =>
      (await db.execute(ACTIVE_CALENDAR_DAYS_SQL)).map(calendarDayFromRow),
    ),
};
