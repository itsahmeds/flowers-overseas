/**
 * What the delivery calendar reads besides its committed data (spec 024 §5.2, §5.4; TASK-497):
 * the destination's active calendar rows, and each date's capacity state.
 *
 * Capacity is **unmodelled** (`null`, never `0`) unless all three hold: the caller names an order
 * mode (`demo` has none), the deployment serves the catalogue from the database, and the
 * destination's `delivery.capacity` flag is on. A `null` closes no date. A failed capacity read
 * on a page is unmodelled too, and logged: placement is the authority (`assertDateHasCapacity`),
 * so a stale "open" chip can never become a charge for a full date (§5.4).
 *
 * The database half is imported lazily, so the module barrel never pulls the florist module in.
 * Nothing here reads a buyer, an IP or a header (ADR-0006): the destination and the clock only.
 */
import { type CountryIso2, countryConfig } from "../../../config/countries.ts";
import { logger } from "@/lib/logger";

import { calendarDayProvider } from "../calendar-days/provider.ts";
import type { CapacityExecutor } from "../db/capacity.ts";
import type { PeakReadinessFacts } from "../db/capacity-jobs.ts";
import type { IsoDate } from "../occasions/index.ts";
import type { DayCapacity } from "./capacity.ts";
import type { DeliveryCalendarDay, DeliveryCapacityDay } from "./types.ts";
import { addDays, zonedDate } from "./zone.ts";

/** The flag that lets capacity close dates for a destination (spec 024 §12). */
export const CAPACITY_FLAG_KEY = "delivery.capacity";

/** `order.mode` values that hold capacity: a `demo` order models none. */
export type CapacityMode = "live" | "test";

/** One aggregate capacity read (spec 024 §5.2 `dayCapacity`). */
export interface CapacityQuery {
  readonly countryIso: string;
  readonly from: IsoDate;
  readonly to: IsoDate;
  readonly mode: CapacityMode;
}

export type { CapacityExecutor };

/** `dayCapacity` over `executor`'s transaction, its module loaded on first use. */
export async function dayCapacityIn(
  executor: CapacityExecutor,
  query: CapacityQuery,
): Promise<readonly DayCapacity[]> {
  const { dayCapacity } = await import("../db/capacity.ts");
  return dayCapacity(executor, query);
}

/** One peak date's readiness digest facts (spec 024 AC-26), its module loaded on first use. */
export async function peakReadinessFactsIn(
  executor: CapacityExecutor,
  iso2: string,
  date: string,
): Promise<PeakReadinessFacts> {
  const { peakReadinessFacts } = await import("../db/capacity-jobs.ts");
  return peakReadinessFacts(executor, iso2, date);
}

/** Is `delivery.capacity` on for the destination? A flag row missing reads as off. */
export async function capacityFlagOn(countryIso: string): Promise<boolean> {
  try {
    const { isEnabled } = await import("@/lib/flags");
    return await isEnabled(CAPACITY_FLAG_KEY, {
      kind: "country",
      ref: countryIso,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "FlagNotSeededError") {
      return false;
    }
    throw error;
  }
}

/** The calendar's facts for one destination over one range. */
export interface CalendarFacts {
  readonly calendarDays: readonly DeliveryCalendarDay[];
  readonly capacity: readonly DeliveryCapacityDay[] | null;
}

/** The two reads, injectable for tests. */
export interface CalendarFactsDeps {
  readonly calendarDays: (
    countryIso: string,
  ) => Promise<readonly DeliveryCalendarDay[]>;
  readonly capacity: (
    query: CapacityQuery,
  ) => Promise<readonly DeliveryCapacityDay[] | null>;
}

/** The capacity read of a running deployment (`../db/delivery-facts.ts`), loaded on first use. */
async function databaseCapacity(
  query: CapacityQuery,
): Promise<readonly DeliveryCapacityDay[] | null> {
  const { runningCapacity } = await import("../db/delivery-facts.ts");
  return runningCapacity(query);
}

const defaultDeps: CalendarFactsDeps = {
  calendarDays: async (countryIso) =>
    (await calendarDayProvider().activeDays())
      .filter((day) => day.countryIso2 === countryIso)
      .map((day) => ({ date: day.date, kind: day.kind, orderBy: day.orderBy })),
  capacity: databaseCapacity,
};

/**
 * The calendar rows and capacity of `countryIso` for the `days` days starting today in the
 * destination at `at`. `mode` is the order mode capacity is counted in; `null` reads none.
 */
export async function deliveryFacts(
  input: {
    readonly countryIso: CountryIso2;
    readonly at: Date;
    readonly days: number;
    readonly mode: CapacityMode | null;
  },
  deps: CalendarFactsDeps = defaultDeps,
): Promise<CalendarFacts> {
  const operations = countryConfig(input.countryIso).operations;
  if (operations === undefined) return { calendarDays: [], capacity: null };
  const calendarDays = await deps.calendarDays(input.countryIso);
  if (input.mode === null) return { calendarDays, capacity: null };
  const from = zonedDate(input.at, operations.ianaZone);
  try {
    const capacity = await deps.capacity({
      countryIso: input.countryIso,
      from,
      to: addDays(from, input.days - 1),
      mode: input.mode,
    });
    return { calendarDays, capacity };
  } catch (error) {
    logger.warn(
      {
        iso2: input.countryIso,
        error_class: error instanceof Error ? error.name : "unknown",
      },
      "delivery.capacity_unread",
    );
    return { calendarDays, capacity: null };
  }
}
