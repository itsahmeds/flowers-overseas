/**
 * The country calendar's commands (spec 024 §5.2 "Commands", AC-4, AC-5; TASK-496): admin writes
 * a peak or closed day by superseding the active one, and next year's peak days are suggested
 * from the occasions marked `peak`. Each write is one admin transaction (audit by trigger) with
 * the cache invalidated after commit. Kept beside the module's other database code
 * (`pnpm check:no-db`), apart from the read the price path imports.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { invalidate } from "@/lib/cache";
import {
  type AdminContextInput,
  type DbTransaction,
  withAdminContext,
} from "@/lib/db";
import { can } from "@/modules/admin";

import { OccasionRuleSchema } from "../../../../seed/schema/catalogue.ts";
import {
  CalendarDayInputSchema,
  OrderBySchema,
  type PeakSuggestion,
} from "../calendar-days/schemas.ts";
import {
  peakSuggestions,
  writableSuggestions,
} from "../calendar-days/suggest.ts";

/** An admin user: who it is and which roles it holds. */
export interface CalendarActor {
  readonly userId: string;
  readonly roles: readonly string[];
}

/** Runs `fn` in one admin transaction carrying `context.action` (`withAdminContext`). */
export type CalendarAdminRunner = <T>(
  context: AdminContextInput,
  fn: (db: DbTransaction) => Promise<T>,
) => Promise<T>;

export interface CalendarCommandDeps {
  readonly run: CalendarAdminRunner;
  readonly invalidate: (tags: readonly string[]) => Promise<unknown>;
}

const defaultDeps = (): CalendarCommandDeps => ({
  run: withAdminContext,
  invalidate,
});

export const CALENDAR_DAY_ACTION = "calendar_day.upsert";

export type CalendarCommandResult =
  | { readonly ok: true; readonly id: string }
  | {
      readonly ok: false;
      readonly reason: "forbidden" | "invalid" | "not_found";
    }
  | {
      readonly ok: false;
      readonly reason: "CAP_BELOW_HELD";
      readonly held: number;
    };

/**
 * The cache tags a calendar edit dirties: the destination's delivery dates and its listings
 * (spec 024 §5.2). `catalog:{iso2}` is spelled as spec 005's `cacheTagsFor({ kind: "catalog" })`
 * spells it (`tests/unit/peak-capacity.test.ts` holds the two equal).
 */
export function calendarDayTags(iso2: string): readonly string[] {
  return [`delivery:${iso2}`, `catalog:${iso2}`];
}

const CountryRow = z.object({
  id: z.uuid(),
  currency_code: z.string(),
});

async function countryOf(
  db: DbTransaction,
  iso2: string,
): Promise<z.infer<typeof CountryRow> | undefined> {
  const [row] = await db.execute(
    sql`SELECT id, currency_code FROM country WHERE iso2 = ${iso2}`,
  );
  return row === undefined ? undefined : CountryRow.parse(row);
}

/** The most orders of one mode holding a slot on the date: the floor an order cap may not cross. */
async function heldOn(
  db: DbTransaction,
  countryId: string,
  date: string,
): Promise<number> {
  const [row] = await db.execute(sql`
    SELECT coalesce(max(n), 0)::int AS held FROM (
      SELECT count(*) AS n FROM "order" o JOIN order_status s ON s.key = o.status
       WHERE o.destination_country_id = ${countryId} AND o.delivery_date = ${date}::date
         AND s.holds_capacity
       GROUP BY o.mode) AS by_mode`);
  return z.object({ held: z.coerce.number().int() }).parse(row).held;
}

/**
 * `upsertCalendarDay`: retire the active row of the (country, date), if any, and insert the new
 * one, in one admin transaction (one audit row per row written); then invalidate the
 * destination's delivery dates and listings. A surcharge change on a date with orders is allowed
 * (their lines keep their amount); an order cap below the date's held orders is refused.
 */
export async function upsertCalendarDay(
  actor: CalendarActor,
  input: unknown,
  deps: CalendarCommandDeps = defaultDeps(),
): Promise<CalendarCommandResult> {
  if (!can(actor.roles, "calendar.edit"))
    return { ok: false, reason: "forbidden" };
  const parsed = CalendarDayInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const day = parsed.data;
  const result = await deps.run(
    { userId: actor.userId, action: CALENDAR_DAY_ACTION },
    async (db): Promise<CalendarCommandResult> => {
      const country = await countryOf(db, day.countryIso);
      if (country === undefined) return { ok: false, reason: "not_found" };
      await db.execute(sql`
        SELECT pg_advisory_xact_lock(hashtext('calendar:' || ${day.countryIso} || ':' || ${day.date}))`);
      if (day.orderCap !== undefined) {
        const held = await heldOn(db, country.id, day.date);
        if (day.orderCap < held)
          return { ok: false, reason: "CAP_BELOW_HELD", held };
      }
      await db.execute(sql`
        UPDATE country_calendar_day SET retired_at = now(), retired_by = ${actor.userId}
         WHERE country_id = ${country.id} AND date = ${day.date}::date AND retired_at IS NULL`);
      const [row] = await db.execute(sql`
        INSERT INTO country_calendar_day (country_id, date, kind, occasion_key, surcharge_minor,
                                          currency_code, order_by_days_before, order_by_local,
                                          order_cap, note, source, created_by)
        VALUES (${country.id}, ${day.date}::date, ${day.kind}, ${day.occasionKey ?? null},
                ${day.surcharge?.amountMinor ?? null},
                ${day.surcharge === undefined ? null : country.currency_code},
                ${day.orderBy?.daysBefore ?? null}, ${day.orderBy?.localTime ?? null}::time,
                ${day.orderCap ?? null}, ${day.note ?? null}, 'real', ${actor.userId})
        RETURNING id`);
      return { ok: true, id: z.object({ id: z.uuid() }).parse(row).id };
    },
  );
  if (result.ok) await deps.invalidate(calendarDayTags(day.countryIso));
  return result;
}

export const CALENDAR_DAY_RETIRE_ACTION = "calendar_day.retire";

const RetireInputSchema = z
  .object({
    countryIso: z.string().regex(/^[A-Z]{2}$/u),
    id: z.uuid(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

/**
 * `retireCalendarDay` (spec 024 §5.2): the active row becomes history and the date a regular
 * day again, in one admin transaction (one audit row); then the destination's delivery dates and
 * listings are invalidated. Orders already placed keep their amounts on their own lines.
 */
export async function retireCalendarDay(
  actor: CalendarActor,
  input: unknown,
  deps: CalendarCommandDeps = defaultDeps(),
): Promise<CalendarCommandResult> {
  if (!can(actor.roles, "calendar.edit"))
    return { ok: false, reason: "forbidden" };
  const parsed = RetireInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: "invalid" };
  const { countryIso, id, reason } = parsed.data;
  const result = await deps.run(
    {
      userId: actor.userId,
      action: CALENDAR_DAY_RETIRE_ACTION,
      ...(reason === undefined ? {} : { reason }),
    },
    async (db): Promise<CalendarCommandResult> => {
      const [row] = await db.execute(sql`
        UPDATE country_calendar_day d SET retired_at = now(), retired_by = ${actor.userId}
          FROM country c
         WHERE d.id = ${id} AND d.retired_at IS NULL
           AND c.id = d.country_id AND c.iso2 = ${countryIso}
        RETURNING d.id`);
      return row === undefined
        ? { ok: false, reason: "not_found" }
        : { ok: true, id };
    },
  );
  if (result.ok) await deps.invalidate(calendarDayTags(countryIso));
  return result;
}

const SuggestionSourceRow = z.object({
  occasion_key: z.string(),
  rule: OccasionRuleSchema,
  observed: z.boolean(),
  peak: z.boolean(),
});

/**
 * `suggestPeakDays`: next year's peak days for one destination, read and computed, nothing
 * written (AC-5). `applyPeakSuggestions` writes the chosen `new` ones.
 */
export async function suggestPeakDays(
  db: DbTransaction,
  iso2: string,
  year: number,
): Promise<readonly PeakSuggestion[]> {
  const occasions = await db.execute(sql`
    SELECT o.key AS occasion_key,
           CASE WHEN oc.rule_type = 'none' THEN '{"kind":"none"}'::jsonb ELSE oc.rule END AS rule,
           oc.observed, oc.peak
      FROM occasion_country oc
      JOIN occasion o ON o.id = oc.occasion_id
      JOIN country c ON c.id = oc.country_id
     WHERE c.iso2 = ${iso2}
     ORDER BY o.key`);
  const dates = await db.execute(sql`
    SELECT to_char(d.date, 'YYYY-MM-DD') AS date, 'calendar' AS source
      FROM country_calendar_day d JOIN country c ON c.id = d.country_id
     WHERE c.iso2 = ${iso2} AND d.retired_at IS NULL
    UNION ALL
    SELECT to_char(h.date, 'YYYY-MM-DD'), 'holiday'
      FROM country_holiday h JOIN country c ON c.id = h.country_id
     WHERE c.iso2 = ${iso2} AND h.closed`);
  const dated = z
    .array(
      z.object({ date: z.string(), source: z.enum(["calendar", "holiday"]) }),
    )
    .parse(dates);
  const of = (source: "calendar" | "holiday") =>
    new Set(
      dated.filter((row) => row.source === source).map((row) => row.date),
    );
  return peakSuggestions({
    year,
    occasions: occasions.map((raw) => {
      const row = SuggestionSourceRow.parse(raw);
      return {
        occasionKey: row.occasion_key,
        rule: row.rule,
        observed: row.observed,
        peak: row.peak,
      };
    }),
    activeDates: of("calendar"),
    closedHolidays: of("holiday"),
  });
}

/** The defaults a chosen suggestion is written with (§5.2 `applyPeakSuggestions`). */
export const PeakDefaultsSchema = z
  .object({
    surcharge: z
      .object({ amountMinor: z.number().int().nonnegative().safe() })
      .strict()
      .optional(),
    orderBy: OrderBySchema.optional(),
    orderCap: z.number().int().nonnegative().optional(),
  })
  .strict();

/**
 * `applyPeakSuggestions`: writes each chosen `new` suggestion through `upsertCalendarDay`; an
 * `exists` or `closedHoliday` date is never written. Returns what each write answered.
 */
export async function applyPeakSuggestions(
  actor: CalendarActor,
  input: {
    readonly iso2: string;
    readonly year: number;
    readonly dates: readonly string[];
    readonly defaults: unknown;
  },
  read: (
    fn: (db: DbTransaction) => Promise<readonly PeakSuggestion[]>,
  ) => Promise<readonly PeakSuggestion[]>,
  deps: CalendarCommandDeps = defaultDeps(),
): Promise<readonly CalendarCommandResult[]> {
  if (!can(actor.roles, "calendar.edit"))
    return [{ ok: false, reason: "forbidden" }];
  const defaults = PeakDefaultsSchema.safeParse(input.defaults);
  if (!defaults.success) return [{ ok: false, reason: "invalid" }];
  const suggestions = await read((db) =>
    suggestPeakDays(db, input.iso2, input.year),
  );
  const results: CalendarCommandResult[] = [];
  for (const suggestion of writableSuggestions(suggestions, input.dates)) {
    results.push(
      await upsertCalendarDay(
        actor,
        {
          countryIso: input.iso2,
          date: suggestion.date,
          kind: "peak",
          occasionKey: suggestion.occasionKey,
          ...defaults.data,
        },
        deps,
      ),
    );
  }
  return results;
}
