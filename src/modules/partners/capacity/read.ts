/**
 * What the florist "Your days" screen reads (spec 024 §5.3, AC-30; TASK-498), in the caller's
 * transaction. The florist's page runs it in the florist's own partner context, so row-level
 * security is what keeps it to the florist's rows (`partner_capacity_day`, `partner_blackout`,
 * `order_assignment`, `partner_order`); the country, its holidays and its calendar are public
 * facts. Nothing here reads a price, a surcharge, a buyer or another florist.
 */
import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { addDays, zonedDate } from "@/modules/geo";

import {
  type CapacitySetBy,
  FLORIST_DAYS_WINDOW,
  type FloristDaysFacts,
} from "./view.ts";

/** Any handle that runs one statement in an open transaction. */
export interface DaysExecutor {
  execute(query: SQL): PromiseLike<readonly unknown[]>;
}

const PartnerRow = z.object({
  capacity_per_day: z.coerce.number().int().nonnegative(),
  iana_zone: z.string().min(1),
  delivery_days: z.array(z.coerce.number().int()),
  sunday_delivery: z.enum(["none", "peak", "always"]),
  has_coverage: z.boolean(),
});

const DatedRow = z.object({
  date: z.iso.date(),
  kind: z.enum([
    "override",
    "dayOff",
    "committed",
    "busy",
    "closed",
    "holiday",
  ]),
  value: z.string().nullable(),
});

/**
 * The facts of one florist's next `days` days, from today in its country's zone; `null` when the
 * florist is not visible in this context (another florist's id).
 */
export async function floristDaysFacts(
  db: DaysExecutor,
  partnerId: string,
  now: Date,
  days: number = FLORIST_DAYS_WINDOW,
): Promise<FloristDaysFacts | null> {
  const [partner] = await db.execute(sql`
    SELECT p.capacity_per_day, c.iana_zone, c.delivery_days, c.sunday_delivery,
           EXISTS (SELECT 1 FROM partner_coverage pc WHERE pc.partner_id = p.id) AS has_coverage
      FROM fulfillment_partner p JOIN country c ON c.id = p.country_id
     WHERE p.id = ${partnerId}`);
  if (partner === undefined) return null;
  const facts = PartnerRow.parse(partner);
  const today = zonedDate(now, facts.iana_zone);
  const last = addDays(today, days - 1);
  const rows = await db.execute(sql`
    SELECT to_char(k.date, 'YYYY-MM-DD') AS date, 'override' AS kind,
           k.capacity::text || ':' || k.set_by_role AS value
      FROM partner_capacity_day k
     WHERE k.partner_id = ${partnerId} AND k.date BETWEEN ${today}::date AND ${last}::date
    UNION ALL
    SELECT to_char(b.date, 'YYYY-MM-DD'), 'dayOff', NULL
      FROM partner_blackout b
     WHERE b.partner_id = ${partnerId} AND b.date BETWEEN ${today}::date AND ${last}::date
    UNION ALL
    SELECT to_char(d.delivery_date, 'YYYY-MM-DD'), 'committed', count(*)::text
      FROM order_assignment a
      JOIN (SELECT o.id, o.delivery_date FROM "order" o
            UNION SELECT p.id, p.delivery_date FROM partner_order p) d ON d.id = a.order_id
     WHERE a.partner_id = ${partnerId} AND a.withdrawn_at IS NULL
       AND (a.response IS NULL OR a.response = 'accept')
       AND d.delivery_date BETWEEN ${today}::date AND ${last}::date
     GROUP BY d.delivery_date
    UNION ALL
    SELECT to_char(k.date, 'YYYY-MM-DD'),
           CASE k.kind WHEN 'closed' THEN 'closed' ELSE 'busy' END, k.occasion_key
      FROM country_calendar_day k JOIN fulfillment_partner p ON p.country_id = k.country_id
     WHERE p.id = ${partnerId} AND k.retired_at IS NULL
       AND k.date BETWEEN ${today}::date AND ${last}::date
    UNION ALL
    SELECT to_char(h.date, 'YYYY-MM-DD'), 'holiday', NULL
      FROM country_holiday h JOIN fulfillment_partner p ON p.country_id = h.country_id
     WHERE p.id = ${partnerId} AND h.closed
       AND h.date BETWEEN ${today}::date AND ${last}::date`);
  const overrides = new Map<
    string,
    { capacity: number; setBy: CapacitySetBy }
  >();
  const daysOff = new Set<string>();
  const committed = new Map<string, number>();
  const busy = new Map<string, string>();
  const closedDays = new Set<string>();
  const closedHolidays = new Set<string>();
  for (const raw of rows) {
    const row = DatedRow.parse(raw);
    switch (row.kind) {
      case "override": {
        const [capacity, setBy] = (row.value ?? "").split(":");
        overrides.set(row.date, {
          capacity: z.coerce.number().int().nonnegative().parse(capacity),
          setBy: z.enum(["florist", "admin"]).parse(setBy),
        });
        break;
      }
      case "dayOff":
        daysOff.add(row.date);
        break;
      case "committed":
        committed.set(row.date, Number(row.value));
        break;
      case "busy":
        if (row.value !== null) busy.set(row.date, row.value);
        break;
      case "closed":
        closedDays.add(row.date);
        break;
      case "holiday":
        closedHolidays.add(row.date);
        break;
    }
  }
  return {
    today,
    timeZone: facts.iana_zone,
    usual: facts.capacity_per_day,
    rule: {
      deliveryDays: facts.delivery_days,
      sundayDelivery: facts.sunday_delivery,
    },
    hasCoverage: facts.has_coverage,
    overrides,
    daysOff,
    committed,
    busy,
    closedDays,
    closedHolidays,
  };
}

/** What the admin Capacity tab reads besides the florist's own facts. */
export interface FloristDaysAdminFacts {
  /** The florist's days, with who set each day off. */
  readonly facts: FloristDaysFacts;
  readonly countryIso: string;
  /** A `demo` country: its capacity is not counted for buyers (spec 024 §2). */
  readonly demo: boolean;
}

const AdminCountryRow = z.object({
  iso2: z.string().length(2),
  status: z.enum(["live", "demo", "disabled"]),
});

const DayOffByRow = z.object({ date: z.iso.date(), by_admin: z.boolean() });

/**
 * The admin Capacity tab's read (spec 024 §5.3 last row; TASK-498), in an admin transaction: the
 * florist's facts as its own screen reads them, the destination's status, and who set each day
 * off. `partner_blackout` keeps no author, so a day off counts as admin's when an admin write
 * inserted the row now standing (its audit row is at or after the row's `created_at`; only
 * admin writes are audited); a florist's own day off, or one it added again after an admin's,
 * reads as the florist's.
 */
export async function floristDaysAdminFacts(
  db: DaysExecutor,
  partnerId: string,
  now: Date,
): Promise<FloristDaysAdminFacts | null> {
  const facts = await floristDaysFacts(db, partnerId, now);
  if (facts === null) return null;
  const [country] = await db.execute(sql`
    SELECT c.iso2, c.status FROM fulfillment_partner p JOIN country c ON c.id = p.country_id
     WHERE p.id = ${partnerId}`);
  const { iso2, status } = AdminCountryRow.parse(country);
  const last = addDays(facts.today, FLORIST_DAYS_WINDOW - 1);
  const daysOff = await db.execute(sql`
    SELECT to_char(b.date, 'YYYY-MM-DD') AS date,
           EXISTS (SELECT 1 FROM audit_log l
                    WHERE l.entity_table = 'partner_blackout'
                      AND l.entity_id = b.partner_id::text || ':' || to_char(b.date, 'YYYY-MM-DD')
                      AND l.after IS NOT NULL AND l.at >= b.created_at) AS by_admin
      FROM partner_blackout b
     WHERE b.partner_id = ${partnerId} AND b.date BETWEEN ${facts.today}::date AND ${last}::date`);
  const daysOffBy = new Map<string, CapacitySetBy>(
    daysOff.map((raw) => {
      const row = DayOffByRow.parse(raw);
      return [row.date, row.by_admin ? "admin" : "florist"];
    }),
  );
  return {
    facts: { ...facts, daysOffBy },
    countryIso: iso2,
    demo: status === "demo",
  };
}

/** An order an admin's day off leaves with the florist, for spec 020's reroute. */
export interface OrderToReroute {
  readonly orderId: string;
  readonly reference: string;
}

const OrderToRerouteRow = z.object({
  order_id: z.uuid(),
  reference: z.string(),
});

/** The orders behind `addFloristDayOff`'s affected assignments, by reference. */
export async function ordersToReroute(
  db: DaysExecutor,
  assignmentIds: readonly string[],
): Promise<readonly OrderToReroute[]> {
  if (assignmentIds.length === 0) return [];
  const ids = sql.join(
    assignmentIds.map((id) => sql`${id}`),
    sql`, `,
  );
  const rows = await db.execute(sql`
    SELECT a.order_id, order_reference(a.order_id) AS reference
      FROM order_assignment a
     WHERE a.id = ANY(ARRAY[${ids}]::uuid[])
     ORDER BY reference`);
  return rows.map((raw) => {
    const row = OrderToRerouteRow.parse(raw);
    return { orderId: row.order_id, reference: row.reference };
  });
}

/** The florist's destination zone (the clock its dates are named on). */
export async function partnerTimeZone(
  db: DaysExecutor,
  partnerId: string,
): Promise<string> {
  const [row] = await db.execute(sql`
    SELECT c.iana_zone FROM fulfillment_partner p JOIN country c ON c.id = p.country_id
     WHERE p.id = ${partnerId}`);
  return z.object({ iana_zone: z.string().min(1) }).parse(row).iana_zone;
}
