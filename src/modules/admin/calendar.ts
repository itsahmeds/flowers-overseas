/**
 * The admin country calendar's read model (spec 024 §2 "Admin calendar", §5.3, AC-31; TASK-498;
 * artboards `admin-country-calendar-*`): one destination's month, each date with its kind,
 * occasion, surcharge, order-by, cap, florist sum, held, remaining and state, and for the chosen
 * date the florists behind the number.
 *
 * Capacity is counted only for a `live` destination with `delivery.capacity` on (spec 024 §12):
 * a `demo` country, a disabled one or a flag that is off reads no capacity, and its columns stay
 * blank (`capacity: null`), while its peak and closed days are shown and editable all the same.
 * The month is read in one admin transaction (audit action `calendar.read`): the country, its
 * active calendar rows and closed holidays, `dayCapacity` for the month, and the breakdown.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { DbActor, DbTransaction } from "@/lib/db";
import {
  type DayCapacity,
  addDays,
  capacityFlagOn,
  dayCapacityIn,
} from "@/modules/geo";
import {
  type WeekdayRule,
  floristCapacityOn,
  isoWeekdayOf,
  regularDeliveryDay,
} from "@/modules/partners";

import { type AdminRunner, adminRunner } from "./users";

export const CALENDAR_READ_ACTION = "calendar.read";

/** A date's state on the calendar; `notDeliveryDay` wins over what capacity says. */
export type CalendarDayState = DayCapacity["state"] | "notDeliveryDay";

export interface CalendarRowFacts {
  readonly id: string;
  readonly kind: "peak" | "closed";
  readonly occasionKey: string | null;
  readonly surchargeMinor: number | null;
  readonly orderBy: {
    readonly daysBefore: number;
    readonly localTime: string;
  } | null;
  readonly orderCap: number | null;
  readonly note: string | null;
}

export interface CalendarMonthDay {
  readonly date: string;
  readonly kind: "peak" | "closed" | "regular";
  readonly row: CalendarRowFacts | null;
  readonly deliveryDay: boolean;
  /** Blank (`null`) where capacity is not counted. */
  readonly capacity: DayCapacity | null;
  readonly state: CalendarDayState | null;
}

const SUNDAY = 7;

/**
 * One month's dates. A date is a delivery day on a regular weekday, or on a Sunday a peak row
 * opens where the country delivers Sundays on peak days; never on a closed row or a closed
 * holiday. Where capacity is counted the state is the capacity's, unless the date is not a
 * delivery day; where it is not, the state is blank too.
 */
export function calendarMonthDays(input: {
  readonly month: string;
  readonly rule: WeekdayRule;
  readonly rows: ReadonlyMap<string, CalendarRowFacts>;
  readonly closedHolidays: ReadonlySet<string>;
  /** `null` where capacity is not counted. */
  readonly capacity: ReadonlyMap<string, DayCapacity> | null;
}): readonly CalendarMonthDay[] {
  const first = `${input.month}-01`;
  const days: CalendarMonthDay[] = [];
  for (
    let date = first;
    date.startsWith(input.month);
    date = addDays(date, 1)
  ) {
    const row = input.rows.get(date) ?? null;
    const peakSunday =
      row?.kind === "peak" &&
      input.rule.sundayDelivery === "peak" &&
      isoWeekdayOf(date) === SUNDAY;
    const deliveryDay =
      row?.kind !== "closed" &&
      !input.closedHolidays.has(date) &&
      (regularDeliveryDay(input.rule, date) || peakSunday);
    const capacity = input.capacity?.get(date) ?? null;
    days.push({
      date,
      kind: row?.kind ?? "regular",
      row,
      deliveryDay,
      capacity,
      state:
        input.capacity === null
          ? null
          : deliveryDay
            ? (capacity?.state ?? null)
            : "notDeliveryDay",
    });
  }
  return days;
}

/** One florist of the destination on the chosen date. */
export interface CalendarFloristRow {
  readonly code: string;
  readonly cityLabel: string;
  readonly usual: number;
  readonly override: number | null;
  readonly setBy: "florist" | "admin" | null;
  readonly dayOff: boolean;
  /** `floristCapacityOn`: what routing uses. */
  readonly effective: number;
  readonly committed: number;
}

export interface CountryCalendarView {
  readonly iso2: string;
  readonly status: "live" | "demo" | "disabled";
  readonly timeZone: string;
  readonly currency: string;
  readonly capacityCounted: boolean;
  readonly flagOn: boolean;
  readonly days: readonly CalendarMonthDay[];
  readonly florists: readonly CalendarFloristRow[];
}

const CountryRow = z.object({
  id: z.uuid(),
  status: z.enum(["live", "demo", "disabled"]),
  iana_zone: z.string(),
  currency_code: z.string(),
  delivery_days: z.array(z.coerce.number().int()),
  sunday_delivery: z.enum(["none", "peak", "always"]),
});

const CalendarRow = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  kind: z.enum(["peak", "closed"]),
  occasion_key: z.string().nullable(),
  surcharge_minor: z.coerce.number().int().nullable(),
  order_by_days_before: z.coerce.number().int().nullable(),
  order_by_local: z.string().nullable(),
  order_cap: z.coerce.number().int().nullable(),
  note: z.string().nullable(),
});

const FloristRow = z.object({
  code: z.string(),
  city_label: z.string(),
  capacity_per_day: z.coerce.number().int(),
  override: z.coerce.number().int().nullable(),
  set_by_role: z.enum(["florist", "admin"]).nullable(),
  day_off: z.boolean(),
  committed: z.coerce.number().int(),
});

export const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/u);

/** The last calendar day of a `YYYY-MM` month: the day before the next month's first. */
export function lastDayOf(month: string): string {
  const nextMonth = addDays(`${month}-28`, 4).slice(0, 7);
  return addDays(`${nextMonth}-01`, -1);
}

/** The rows of the destination's florists in the mode's status, with coverage, on `date`. */
async function floristsOn(
  db: DbTransaction,
  countryId: string,
  date: string,
  rule: WeekdayRule,
): Promise<readonly CalendarFloristRow[]> {
  const rows = await db.execute(sql`
    SELECT p.code, p.city_label, p.capacity_per_day,
           k.capacity AS override, k.set_by_role,
           EXISTS (SELECT 1 FROM partner_blackout b
                    WHERE b.partner_id = p.id AND b.date = ${date}::date) AS day_off,
           (SELECT count(*) FROM order_assignment a JOIN "order" o ON o.id = a.order_id
             WHERE a.partner_id = p.id AND a.withdrawn_at IS NULL
               AND (a.response IS NULL OR a.response = 'accept')
               AND o.delivery_date = ${date}::date) AS committed
      FROM fulfillment_partner p
      LEFT JOIN partner_capacity_day k ON k.partner_id = p.id AND k.date = ${date}::date
     WHERE p.country_id = ${countryId} AND p.status = 'active'
       AND EXISTS (SELECT 1 FROM partner_coverage pc WHERE pc.partner_id = p.id)
     ORDER BY p.code`);
  const regularDay = regularDeliveryDay(rule, date);
  return rows.map((raw) => {
    const row = FloristRow.parse(raw);
    return {
      code: row.code,
      cityLabel: row.city_label,
      usual: row.capacity_per_day,
      override: row.override,
      setBy: row.set_by_role,
      dayOff: row.day_off,
      effective: floristCapacityOn({
        defaultCapacity: row.capacity_per_day,
        override: row.override,
        dayOff: row.day_off,
        regularDay,
      }),
      committed: row.committed,
    };
  });
}

export interface CountryCalendarDeps {
  readonly run: AdminRunner;
  readonly flagOn: (iso2: string) => Promise<boolean>;
}

const defaultDeps: CountryCalendarDeps = {
  run: adminRunner,
  flagOn: capacityFlagOn,
};

/** One destination's month and the chosen date's florists; `undefined` for an unknown country. */
export async function countryCalendar(
  actor: DbActor,
  input: {
    readonly iso2: string;
    readonly month: string;
    readonly date: string;
  },
  deps: CountryCalendarDeps = defaultDeps,
): Promise<CountryCalendarView | undefined> {
  const month = MonthSchema.parse(input.month);
  const flagOn = await deps.flagOn(input.iso2);
  return deps.run({ ...actor, action: CALENDAR_READ_ACTION }, async (db) => {
    const [raw] = await db.execute(sql`
        SELECT id, status, iana_zone, currency_code, delivery_days, sunday_delivery
          FROM country WHERE iso2 = ${input.iso2}`);
    if (raw === undefined) return undefined;
    const country = CountryRow.parse(raw);
    const rule: WeekdayRule = {
      deliveryDays: country.delivery_days,
      sundayDelivery: country.sunday_delivery,
    };
    const from = `${month}-01`;
    const to = lastDayOf(month);
    const dated = await db.execute(sql`
        SELECT id, to_char(date, 'YYYY-MM-DD') AS date, kind, occasion_key, surcharge_minor,
               order_by_days_before, to_char(order_by_local, 'HH24:MI') AS order_by_local,
               order_cap, note
          FROM country_calendar_day
         WHERE country_id = ${country.id} AND retired_at IS NULL
           AND date BETWEEN ${from}::date AND ${to}::date`);
    const holidays = await db.execute(sql`
        SELECT to_char(date, 'YYYY-MM-DD') AS date FROM country_holiday
         WHERE country_id = ${country.id} AND closed
           AND date BETWEEN ${from}::date AND ${to}::date`);
    const capacityCounted = country.status === "live" && flagOn;
    const capacity = capacityCounted
      ? new Map(
          (
            await dayCapacityIn(db, {
              countryIso: input.iso2,
              from,
              to,
              mode: "live",
            })
          ).map((day) => [day.date, day]),
        )
      : null;
    const rows = new Map(
      dated.map((value) => {
        const row = CalendarRow.parse(value);
        return [
          row.date,
          {
            id: row.id,
            kind: row.kind,
            occasionKey: row.occasion_key,
            surchargeMinor: row.surcharge_minor,
            orderBy:
              row.order_by_days_before === null || row.order_by_local === null
                ? null
                : {
                    daysBefore: row.order_by_days_before,
                    localTime: row.order_by_local,
                  },
            orderCap: row.order_cap,
            note: row.note,
          } satisfies CalendarRowFacts,
        ];
      }),
    );
    return {
      iso2: input.iso2,
      status: country.status,
      timeZone: country.iana_zone,
      currency: country.currency_code,
      capacityCounted,
      flagOn,
      days: calendarMonthDays({
        month,
        rule,
        rows,
        closedHolidays: new Set(
          holidays.map(
            (value) => z.object({ date: z.string() }).parse(value).date,
          ),
        ),
        capacity,
      }),
      florists: capacityCounted
        ? await floristsOn(db, country.id, input.date, rule)
        : [],
    };
  });
}
