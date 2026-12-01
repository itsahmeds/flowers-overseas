/**
 * Spec 024's capacity jobs (§5.2 "Jobs", §11; AC-21, AC-25, AC-26, AC-33; TASK-499), the database
 * half of `delivery/watch.ts`.
 *
 *  - `runCapacityWatch`: once a minute, for each destination with florists and capacity modelled,
 *    the next `CAPACITY_WATCH_DAYS` destination days in each mode against what the watch last
 *    recorded (`capacity_watch`, `0061`). A date whose state changed (a release that reopens a full
 *    date: spec 013's sweep to `abandoned`, a cancellation with its full refund) purges
 *    `delivery:{iso2}` once, for a `live` destination's `live` dates (the tag is nothing
 *    elsewhere); held first reaching 80 % or 100 % of effective capacity is handed to `alert` once
 *    per (destination, date, mode, threshold). One system transaction per destination, under a
 *    transaction lock, so two runs at once record, purge and alert once.
 *  - `peakReadinessDue`: the `peak` rows of `live` destinations exactly 14 or 3 destination days
 *    ahead (none for a `demo` destination).
 *  - `peakReadinessFacts`: one peak date's digest: each eligible florist's effective capacity and
 *    whether it set an override, the order cap, held and effective capacity.
 *  - `cutoffPurgeSchedules`: each `live` destination's zone, cutoff and peak order-by lines.
 *
 * Countries, dates and counts only: no order, postcode, name or contact detail is read, logged or
 * handed on. Florists are named by their shop code, in the founder's digest only.
 */
import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import {
  CAPACITY_WATCH_DAYS,
  type CapacityAlertThreshold,
} from "@/config/peak-capacity";
import type { Logger } from "@/lib/logger";
import { floristCapacityOn, regularDeliveryDay } from "@/modules/partners";

import { dayCapacityFrom } from "../delivery/capacity.ts";
import {
  type CutoffPurgeSchedule,
  UNWATCHED,
  type WatchMemory,
  type WatchState,
  readinessLead,
  watchVerdict,
} from "../delivery/watch.ts";
import { addDays, zonedDate } from "../delivery/zone.ts";

import {
  type CapacityExecutor,
  type CapacityMode,
  dayCapacity,
} from "./capacity.ts";

/** One system transaction (`withSystemContext` in production). */
export type CapacityJobTransaction = <T>(
  fn: (db: CapacityExecutor) => Promise<T>,
) => Promise<T>;

/** What an alert carries: a destination, a date and counts. Nothing about a person. */
export interface CapacityThresholdCrossed {
  readonly iso2: string;
  readonly date: string;
  readonly threshold: CapacityAlertThreshold;
  readonly held: number;
  readonly effective: number;
}

export interface CapacityWatchDeps {
  readonly transaction: CapacityJobTransaction;
  /** Is capacity modelled for the destination (the `delivery.capacity` flag)? */
  readonly capacityGate: (iso2: string) => Promise<boolean>;
  readonly invalidate: (tags: readonly string[]) => Promise<unknown>;
  /**
   * Sends one threshold's ops alert, idempotent on (country, date, threshold): true when this
   * call sent it, false when it had already gone. A throw (email held, a provider error) leaves
   * the threshold unrecorded, so the next run tries again.
   */
  readonly alert: (crossed: CapacityThresholdCrossed) => Promise<boolean>;
  readonly now: () => Date;
  readonly log: Logger;
}

export interface CapacityWatchResult {
  readonly purged: readonly string[];
  readonly alerted: readonly CapacityThresholdCrossed[];
}

/**
 * Both modes are watched, so a purge follows whichever mode the destination's pages read; only
 * `live` orders are alerted (a `test` order is nobody's delivery).
 */
const CAPACITY_MODES: readonly CapacityMode[] = ["live", "test"];
/** A destination's watch rows are kept this many days after their date, then deleted. */
const KEEP_DAYS_AFTER_DATE = 7;

const WatchedCountryRow = z.object({
  id: z.uuid(),
  iso2: z.string().regex(/^[A-Z]{2}$/u),
  status: z.string(),
  iana_zone: z.string().min(3),
});
type WatchedCountry = z.infer<typeof WatchedCountryRow>;

const MemoryRow = z.object({
  date: z.string(),
  state: z.enum(["open", "full", "noFlorists"]),
  alerted: z.array(z.coerce.number()),
});

async function rowsOf<T>(
  db: CapacityExecutor,
  query: SQL,
  schema: z.ZodType<T>,
): Promise<T[]> {
  return (await db.execute(query)).map((row) => schema.parse(row));
}

/** Destinations with at least one florist a mode routes to: the only ones with capacity. */
async function watchedCountries(
  db: CapacityExecutor,
): Promise<WatchedCountry[]> {
  return rowsOf(
    db,
    sql`SELECT c.id, c.iso2, c.status, c.iana_zone FROM country c
         WHERE EXISTS (SELECT 1 FROM fulfillment_partner p
                        WHERE p.country_id = c.id AND p.status IN ('active', 'demo'))
         ORDER BY c.iso2`,
    WatchedCountryRow,
  );
}

async function memoryOf(
  db: CapacityExecutor,
  countryId: string,
  mode: CapacityMode,
  from: string,
): Promise<Map<string, WatchMemory>> {
  const rows = await rowsOf(
    db,
    sql`SELECT to_char(date, 'YYYY-MM-DD') AS date, state, alerted FROM capacity_watch
         WHERE country_id = ${countryId} AND mode = ${mode} AND date >= ${from}::date`,
    MemoryRow,
  );
  return new Map(
    rows.map((row) => [
      row.date,
      {
        state: row.state,
        alerted: row.alerted.filter(
          (n): n is CapacityAlertThreshold => n === 80 || n === 100,
        ),
      },
    ]),
  );
}

/** Records a date's state (its alerted thresholds kept). */
async function recordState(
  db: CapacityExecutor,
  key: WatchKey,
  state: WatchState,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO capacity_watch (country_id, date, mode, state)
    VALUES (${key.countryId}, ${key.date}::date, ${key.mode}, ${state})
    ON CONFLICT (country_id, date, mode)
    DO UPDATE SET state = EXCLUDED.state, updated_at = now()`);
}

/** Records one threshold as alerted for a date (its state as `state` if it has no row yet). */
async function recordAlerted(
  db: CapacityExecutor,
  key: WatchKey,
  state: WatchState,
  threshold: CapacityAlertThreshold,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO capacity_watch (country_id, date, mode, state, alerted)
    VALUES (${key.countryId}, ${key.date}::date, ${key.mode}, ${state},
            ARRAY[${threshold}]::smallint[])
    ON CONFLICT (country_id, date, mode)
    DO UPDATE SET alerted = ARRAY(SELECT DISTINCT unnest(capacity_watch.alerted || EXCLUDED.alerted)
                                  ORDER BY 1),
                  updated_at = now()`);
}

interface WatchKey {
  readonly countryId: string;
  readonly date: string;
  readonly mode: CapacityMode;
}

interface CountryWatch {
  readonly changes: readonly (WatchKey & { readonly state: WatchState })[];
  readonly crossed: readonly (CapacityThresholdCrossed & {
    readonly state: WatchState;
  })[];
}

/** One destination, both modes, in the caller's transaction (the lock is held to its end). */
async function watchCountry(
  db: CapacityExecutor,
  country: WatchedCountry,
  now: Date,
): Promise<CountryWatch> {
  await db.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext(${`capacity.watch:${country.iso2}`})) AS locked`,
  );
  const today = zonedDate(now, country.iana_zone);
  const changes: (WatchKey & { state: WatchState })[] = [];
  const crossed: (CapacityThresholdCrossed & { state: WatchState })[] = [];
  for (const mode of CAPACITY_MODES) {
    const memory = await memoryOf(db, country.id, mode, today);
    const days = await dayCapacity(db, {
      countryIso: country.iso2,
      from: today,
      to: addDays(today, CAPACITY_WATCH_DAYS - 1),
      mode,
    });
    for (const day of days) {
      const verdict = watchVerdict(memory.get(day.date) ?? UNWATCHED, day);
      const key = { countryId: country.id, date: day.date, mode };
      if (verdict.stateChanged) {
        await recordState(db, key, day.state);
        changes.push({ ...key, state: day.state });
      }
      if (mode !== "live") continue;
      for (const threshold of verdict.newThresholds) {
        crossed.push({
          iso2: country.iso2,
          date: day.date,
          threshold,
          held: day.held,
          effective: day.effective,
          state: day.state,
        });
      }
    }
  }
  await db.execute(sql`
    DELETE FROM capacity_watch
     WHERE country_id = ${country.id}
       AND date < ${addDays(today, -KEEP_DAYS_AFTER_DATE)}::date`);
  return { changes, crossed };
}

/** The log line of a state change: `capacity.date_full`, `capacity.date_reopened`, … */
function changeEvent(state: WatchState): string {
  if (state === "open") return "capacity.date_reopened";
  return state === "full" ? "capacity.date_full" : "capacity.date_no_florists";
}

/** `capacity.watch`: one pass over every watched destination (the file header). */
export async function runCapacityWatch(
  deps: CapacityWatchDeps,
): Promise<CapacityWatchResult> {
  const now = deps.now();
  const countries = await deps.transaction((db) => watchedCountries(db));
  const purged: string[] = [];
  const alerted: CapacityThresholdCrossed[] = [];
  for (const country of countries) {
    if (!(await deps.capacityGate(country.iso2))) continue;
    const watch = await deps.transaction((db) =>
      watchCountry(db, country, now),
    );
    for (const change of watch.changes) {
      deps.log.info(
        { iso2: country.iso2, date: change.date, mode: change.mode },
        changeEvent(change.state),
      );
    }
    // The tag is nothing while the destination is not live (`src/lib/cache.ts`).
    if (watch.changes.length > 0 && country.status === "live") {
      const tag = `delivery:${country.iso2}`;
      await deps.invalidate([tag]);
      purged.push(tag);
    }
    for (const { state, ...crossed } of watch.crossed) {
      const fields = {
        iso2: crossed.iso2,
        date: crossed.date,
        threshold: crossed.threshold,
        held: crossed.held,
        effective: crossed.effective,
      };
      try {
        const sent = await deps.alert(crossed);
        await deps.transaction((db) =>
          recordAlerted(
            db,
            { countryId: country.id, date: crossed.date, mode: "live" },
            state,
            crossed.threshold,
          ),
        );
        if (sent) {
          deps.log.info(fields, "capacity.threshold_crossed");
          alerted.push(crossed);
        }
      } catch (error) {
        deps.log.warn(
          {
            ...fields,
            error_class: error instanceof Error ? error.name : "unknown",
          },
          "capacity.alert_not_sent",
        );
      }
    }
  }
  return { purged, alerted };
}

/* -------------------------------------------------------------------------- */
/* peak.readiness                                                              */
/* -------------------------------------------------------------------------- */

/** One digest to send: a live destination's peak date and how many days ahead it is. */
export interface PeakReadinessDue {
  readonly iso2: string;
  readonly date: string;
  readonly lead: number;
}

const PeakRow = z.object({
  iso2: z.string().regex(/^[A-Z]{2}$/u),
  iana_zone: z.string().min(3),
  date: z.string(),
});

/** The active `peak` rows of `live` destinations exactly 14 or 3 of their days after `now`. */
export async function peakReadinessDue(
  db: CapacityExecutor,
  now: Date,
): Promise<PeakReadinessDue[]> {
  const rows = await rowsOf(
    db,
    sql`SELECT c.iso2, c.iana_zone, to_char(k.date, 'YYYY-MM-DD') AS date
          FROM country_calendar_day k JOIN country c ON c.id = k.country_id
         WHERE k.kind = 'peak' AND k.retired_at IS NULL AND c.status = 'live'
           AND k.date BETWEEN (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')::date
                          AND (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')::date + 15
         ORDER BY c.iso2, k.date`,
    PeakRow,
  );
  return rows.flatMap((row) => {
    const lead = readinessLead(zonedDate(now, row.iana_zone), row.date);
    return lead === null ? [] : [{ iso2: row.iso2, date: row.date, lead }];
  });
}

/** One florist line of the digest: its shop code, its capacity that day, whether it set it. */
export interface ReadinessFlorist {
  readonly code: string;
  readonly capacity: number;
  readonly overrideSet: boolean;
}

export interface PeakReadinessFacts {
  readonly iso2: string;
  readonly date: string;
  readonly occasionKey: string | null;
  readonly orderCap: number | null;
  readonly held: number;
  readonly effective: number;
  readonly florists: readonly ReadinessFlorist[];
  /** §5.2's flag: no effective capacity, or no florist set its capacity for the date. */
  readonly flagged: boolean;
}

const ReadinessRow = z.object({
  delivery_days: z.array(z.string()),
  sunday_delivery: z.enum(["none", "peak", "always"]),
  occasion_key: z.string().nullable(),
  order_cap: z.coerce.number().int().nullable(),
  held: z.coerce.number().int().nonnegative(),
  florists: z.array(
    z.object({
      code: z.string().min(1),
      capacity: z.coerce.number().int().nonnegative(),
      override: z.coerce.number().int().nonnegative().nullable(),
      dayOff: z.boolean(),
    }),
  ),
});

/** The digest's facts for one `live` destination's peak date (live orders, active florists). */
export async function peakReadinessFacts(
  db: CapacityExecutor,
  iso2: string,
  date: string,
): Promise<PeakReadinessFacts> {
  const [raw] = await db.execute(sql`
    WITH c AS (SELECT id, delivery_days, sunday_delivery FROM country WHERE iso2 = ${iso2})
    SELECT c.delivery_days, c.sunday_delivery,
           (SELECT k.occasion_key FROM country_calendar_day k
             WHERE k.country_id = c.id AND k.date = ${date}::date AND k.retired_at IS NULL)
             AS occasion_key,
           (SELECT k.order_cap FROM country_calendar_day k
             WHERE k.country_id = c.id AND k.date = ${date}::date AND k.retired_at IS NULL)
             AS order_cap,
           (SELECT count(*) FROM "order" o JOIN order_status s ON s.key = o.status
             WHERE o.destination_country_id = c.id AND o.delivery_date = ${date}::date
               AND o.mode = 'live' AND s.holds_capacity) AS held,
           coalesce((SELECT json_agg(json_build_object(
                       'code', p.code,
                       'capacity', p.capacity_per_day,
                       'override', (SELECT o.capacity FROM partner_capacity_day o
                                     WHERE o.partner_id = p.id AND o.date = ${date}::date),
                       'dayOff', EXISTS (SELECT 1 FROM partner_blackout b
                                          WHERE b.partner_id = p.id AND b.date = ${date}::date))
                       ORDER BY p.code)
                     FROM fulfillment_partner p
                    WHERE p.country_id = c.id AND p.status = 'active'
                      AND EXISTS (SELECT 1 FROM partner_coverage pc WHERE pc.partner_id = p.id)),
                    '[]'::json) AS florists
      FROM c`);
  if (raw === undefined) {
    throw new Error(`PEAK_READINESS_FACTS_MISSING: no destination ${iso2}`);
  }
  const row = ReadinessRow.parse(raw);
  const regularDay = regularDeliveryDay(
    {
      deliveryDays: row.delivery_days.map(Number),
      sundayDelivery: row.sunday_delivery,
    },
    date,
  );
  const florists = row.florists.map((florist) => ({
    code: florist.code,
    capacity: floristCapacityOn({
      defaultCapacity: florist.capacity,
      override: florist.override,
      dayOff: florist.dayOff,
      regularDay,
    }),
    overrideSet: florist.override !== null,
  }));
  const day = dayCapacityFrom({
    date,
    floristCapacities: florists.map((florist) => florist.capacity),
    orderCap: row.order_cap,
    held: row.held,
  });
  return {
    iso2,
    date,
    occasionKey: row.occasion_key,
    orderCap: row.order_cap,
    held: day.held,
    effective: day.effective,
    florists,
    flagged:
      day.effective === 0 || !florists.some((florist) => florist.overrideSet),
  };
}

/* -------------------------------------------------------------------------- */
/* delivery.cutoff_purge                                                       */
/* -------------------------------------------------------------------------- */

const ScheduleRow = z.object({
  iso2: z.string().regex(/^[A-Z]{2}$/u),
  iana_zone: z.string().min(3),
  same_day_cutoff_local: z.string().nullable(),
  order_bys: z.array(z.object({ date: z.string(), localTime: z.string() })),
});

/** Each `live` destination's purge schedule; order-by lines of peak rows from `from` on. */
export async function cutoffPurgeSchedules(
  db: CapacityExecutor,
  from: string,
): Promise<(CutoffPurgeSchedule & { readonly iso2: string })[]> {
  const rows = await rowsOf(
    db,
    sql`SELECT c.iso2, c.iana_zone,
               to_char(c.same_day_cutoff_local, 'HH24:MI') AS same_day_cutoff_local,
               coalesce((SELECT json_agg(json_build_object(
                           'date', to_char(k.date - k.order_by_days_before, 'YYYY-MM-DD'),
                           'localTime', to_char(k.order_by_local, 'HH24:MI'))
                           ORDER BY k.date)
                         FROM country_calendar_day k
                        WHERE k.country_id = c.id AND k.kind = 'peak' AND k.retired_at IS NULL
                          AND k.order_by_days_before IS NOT NULL
                          AND k.date >= ${from}::date), '[]'::json) AS order_bys
          FROM country c WHERE c.status = 'live' ORDER BY c.iso2`,
    ScheduleRow,
  );
  return rows.map((row) => ({
    iso2: row.iso2,
    ianaZone: row.iana_zone,
    sameDayCutoffLocal: row.same_day_cutoff_local,
    orderBys: row.order_bys,
  }));
}
