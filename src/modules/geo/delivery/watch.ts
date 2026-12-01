/**
 * The capacity jobs' rules (spec 024 §5.2 "Jobs", AC-21, AC-25, AC-26; TASK-499). Pure: the jobs
 * in `geo/db/capacity-jobs.ts` read the facts and hand them here.
 *
 *  - `watchVerdict`: what `capacity.watch` does for one date, from what it last recorded and the
 *    date's capacity now. A state change between `open`, `full` and `noFlorists` purges
 *    `delivery:{iso2}`; each threshold held reaches for the first time is alerted once.
 *  - `readinessLead`: whether a peak row is exactly 14 or 3 destination days away.
 *  - `cutoffPurgeInstants`: the destination's midnights, regular cutoffs and peak order-by
 *    instants in the next hours, each the **first** instant the wall clock reads it, so a DST
 *    night neither skips nor repeats a purge.
 */
import {
  CAPACITY_ALERT_THRESHOLDS,
  type CapacityAlertThreshold,
  PEAK_READINESS_LEAD_DAYS,
  type PeakReadinessLead,
} from "@/config/peak-capacity";

import type { IsoDate } from "../occasions/index.ts";

import { firstOccurrence } from "./calendar.ts";
import type { DayCapacity } from "./capacity.ts";
import { addDays, minuteOfDay, zonedDate } from "./zone.ts";

export type WatchState = DayCapacity["state"];

/** What `capacity.watch` recorded for a date: its state and the thresholds already alerted. */
export interface WatchMemory {
  readonly state: WatchState;
  readonly alerted: readonly CapacityAlertThreshold[];
}

/** A date the watch has never recorded: open, nothing alerted. */
export const UNWATCHED: WatchMemory = { state: "open", alerted: [] };

/**
 * The thresholds held has reached: held at least `threshold` % of effective capacity, compared in
 * integers (8 of 10 is 80 % exactly). A date with no effective capacity has no percentage.
 */
export function thresholdsReached(
  day: Pick<DayCapacity, "held" | "effective">,
): CapacityAlertThreshold[] {
  if (day.effective === 0) return [];
  return CAPACITY_ALERT_THRESHOLDS.filter(
    (threshold) => day.held * 100 >= day.effective * threshold,
  );
}

export interface WatchVerdict {
  readonly date: IsoDate;
  readonly state: WatchState;
  /** The state differs from the recorded one: purge `delivery:{iso2}`, record the new state. */
  readonly stateChanged: boolean;
  /** Thresholds reached now and never alerted for this date: one alert each. */
  readonly newThresholds: readonly CapacityAlertThreshold[];
}

/** One date's verdict from its recorded memory and its capacity now. */
export function watchVerdict(
  memory: WatchMemory,
  day: DayCapacity,
): WatchVerdict {
  return {
    date: day.date,
    state: day.state,
    stateChanged: memory.state !== day.state,
    newThresholds: thresholdsReached(day).filter(
      (threshold) => !memory.alerted.includes(threshold),
    ),
  };
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD` (no zone: a day has none). */
function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The lead (14 or 3) when `peakDate` is exactly that many days after `today`, else null. */
export function readinessLead(
  today: IsoDate,
  peakDate: IsoDate,
): PeakReadinessLead | null {
  const days = daysBetween(today, peakDate);
  return PEAK_READINESS_LEAD_DAYS.find((lead) => lead === days) ?? null;
}

/** A destination's purge schedule: its zone, its regular cutoff and its peak order-by lines. */
export interface CutoffPurgeSchedule {
  readonly ianaZone: string;
  /** `HH:mm`, or null when the destination has no same-day cutoff. */
  readonly sameDayCutoffLocal: string | null;
  /** Each active peak row's order-by: the calendar day it falls on and its local time. */
  readonly orderBys: readonly {
    readonly date: IsoDate;
    readonly localTime: string;
  }[];
}

/**
 * The instants after `now` and within `horizonHours` at which the destination's dates change for
 * a buyer: each local midnight, the regular cutoff minute of each day, each peak order-by. Sorted,
 * each once.
 */
export function cutoffPurgeInstants(
  schedule: CutoffPurgeSchedule,
  now: Date,
  horizonHours: number,
): Date[] {
  const zone = schedule.ianaZone;
  const today = zonedDate(now, zone);
  const days = Array.from(
    { length: Math.ceil(horizonHours / 24) + 2 },
    (_, i) => addDays(today, i),
  );
  const cutoff = schedule.sameDayCutoffLocal;
  const candidates = [
    ...days.map((day) => firstOccurrence(day, 0, zone)),
    ...(cutoff === null
      ? []
      : days.map((day) => firstOccurrence(day, minuteOfDay(cutoff), zone))),
    ...schedule.orderBys.map((line) =>
      firstOccurrence(line.date, minuteOfDay(line.localTime), zone),
    ),
  ];
  const until = now.getTime() + horizonHours * 3_600_000;
  return [...new Set(candidates)]
    .filter((at) => at > now.getTime() && at <= until)
    .sort((a, b) => a - b)
    .map((at) => new Date(at));
}
