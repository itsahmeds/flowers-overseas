/**
 * `dayCapacity` (spec 024 §5.2, AC-17; TASK-496): one destination's capacity per date over a
 * range, in one aggregate query. The database half of `delivery/capacity.ts`.
 *
 * Eligible florists are the destination's florists in the status the mode routes to (`active`
 * for `live`, `demo` for `test`, spec 016) with at least one coverage row. Each one's capacity on
 * a date is `floristCapacityOn` over its default, its override, its day off and the country's
 * weekday rule. Held counts the same-mode orders delivered to the destination that date whose
 * status `holds_capacity`.
 */
import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { floristCapacityOn, regularDeliveryDay } from "@/modules/partners";

import { type DayCapacity, dayCapacityFrom } from "../delivery/capacity.ts";

/** Any handle that runs one statement in an open transaction (a Drizzle tx, the order engine's). */
export interface CapacityExecutor {
  execute(query: SQL): PromiseLike<readonly unknown[]>;
}

export const CapacityModeSchema = z.enum(["live", "test"]);
export type CapacityMode = z.infer<typeof CapacityModeSchema>;

const PARTNER_STATUS_FOR_MODE: Readonly<Record<CapacityMode, string>> = {
  live: "active",
  test: "demo",
};

export const DayCapacityQuerySchema = z
  .object({
    countryIso: z.string().regex(/^[A-Z]{2}$/u),
    from: z.iso.date(),
    to: z.iso.date(),
    mode: CapacityModeSchema,
  })
  .strict()
  .refine((query) => query.from <= query.to, {
    message: "`from` is on or before `to`",
  });
export type DayCapacityQuery = z.infer<typeof DayCapacityQuerySchema>;

const DayRow = z.object({
  date: z.string(),
  delivery_days: z.array(z.string()),
  sunday_delivery: z.enum(["none", "peak", "always"]),
  order_cap: z.coerce.number().int().nullable(),
  held: z.coerce.number().int().nonnegative(),
  florists: z.array(
    z.object({
      capacity: z.coerce.number().int().nonnegative(),
      override: z.coerce.number().int().nonnegative().nullable(),
      dayOff: z.boolean(),
    }),
  ),
});

/** Each date of the range with its capacity facts, in date order. */
export async function dayCapacity(
  db: CapacityExecutor,
  query: DayCapacityQuery,
): Promise<readonly DayCapacity[]> {
  const { countryIso, from, to, mode } = DayCapacityQuerySchema.parse(query);
  const rows = await db.execute(sql`
    WITH c AS (SELECT id, delivery_days, sunday_delivery FROM country WHERE iso2 = ${countryIso}),
    days AS (
      SELECT to_char(d, 'YYYY-MM-DD') AS date, d::date AS day
        FROM generate_series(${from}::date, ${to}::date, interval '1 day') AS d),
    florists AS (
      SELECT p.id, p.capacity_per_day FROM fulfillment_partner p, c
       WHERE p.country_id = c.id AND p.status = ${PARTNER_STATUS_FOR_MODE[mode]}
         AND EXISTS (SELECT 1 FROM partner_coverage pc WHERE pc.partner_id = p.id))
    SELECT days.date, c.delivery_days, c.sunday_delivery,
           (SELECT k.order_cap FROM country_calendar_day k
             WHERE k.country_id = c.id AND k.date = days.day AND k.retired_at IS NULL) AS order_cap,
           (SELECT count(*) FROM "order" o JOIN order_status s ON s.key = o.status
             WHERE o.destination_country_id = c.id AND o.delivery_date = days.day
               AND o.mode = ${mode} AND s.holds_capacity) AS held,
           coalesce((SELECT json_agg(json_build_object(
                       'capacity', f.capacity_per_day,
                       'override', (SELECT o.capacity FROM partner_capacity_day o
                                     WHERE o.partner_id = f.id AND o.date = days.day),
                       'dayOff', EXISTS (SELECT 1 FROM partner_blackout b
                                          WHERE b.partner_id = f.id AND b.date = days.day))
                       ORDER BY f.id)
                     FROM florists f), '[]'::json) AS florists
      FROM days, c
     ORDER BY days.date`);
  return rows.map((raw) => {
    const row = DayRow.parse(raw);
    const rule = {
      deliveryDays: row.delivery_days.map(Number),
      sundayDelivery: row.sunday_delivery,
    };
    const regularDay = regularDeliveryDay(rule, row.date);
    return dayCapacityFrom({
      date: row.date,
      floristCapacities: row.florists.map((florist) =>
        floristCapacityOn({
          defaultCapacity: florist.capacity,
          override: florist.override,
          dayOff: florist.dayOff,
          regularDay,
        }),
      ),
      orderCap: row.order_cap,
      held: row.held,
    });
  });
}
