/**
 * A monthly-flowers plan's dates (spec 049 §2 "Dates and cutoffs", §5.2; requested amendment to
 * spec 009, §12; AC-5; TASK-481).
 *
 *  - `isStandardDate`: the destination delivers that day (no closing holiday, a delivery weekday,
 *    a Sunday only where Sundays deliver) and no date surcharge applies. Every scheduled plan date
 *    is one, so no surcharge can ever reach a plan.
 *  - `holidayCoverageUntil`: the last day the holiday data speaks for, 31 December of the latest
 *    year holding a row for the destination; a plan length is offered only when this reaches its
 *    last target date plus `PLAN_COVERAGE_MARGIN_DAYS`.
 *  - `planSchedule`: delivery *k* targets the first date's day of month in month *k - 1* after
 *    it, clamped to the month's last day, then moved **forward** to the first standard date on or
 *    after the target. Dates are strictly increasing and at least `PLAN_MIN_GAP_DAYS` apart, or the
 *    schedule is refused.
 *
 * Pure and synchronous: dates are calendar dates, never instants, so a DST change cannot move one.
 * Surcharge dates are **injected** (spec 005's `dateSurcharges()` is async and lives in the
 * catalogue), as the delivery grid injects its amounts.
 */
import {
  type CountryIso2,
  type CountryOperations,
  countryConfig,
} from "../../../config/countries.ts";
import {
  PLAN_COVERAGE_MARGIN_DAYS,
  PLAN_MIN_GAP_DAYS,
  type PlanLength,
} from "../../../config/plans.ts";
import type { IsoDate } from "../occasions/index.ts";

import { closedReasonFor } from "./calendar.ts";
import {
  type HolidayProvider,
  closedHolidaysBetween,
  getHolidayProvider,
} from "./holidays.ts";
import { addDays, isoDateOf, parseIsoDate } from "./zone.ts";

/** How far forward a date may be moved to reach a standard date before the move is refused. */
const MOVE_HORIZON_DAYS = 31;

/** What decides a standard date besides the destination's own operations. */
export interface StandardDateSources {
  /** Dates a date surcharge applies on (spec 005's `dateSurcharges()`), injected. */
  readonly surchargeDates?: ReadonlySet<IsoDate>;
  /** The holiday rows; the committed provider unless a test supplies one. */
  readonly holidayProvider?: HolidayProvider;
  /** The destination's operations; the registry's unless a test supplies them. */
  readonly operations?: CountryOperations;
}

function operationsOf(
  countryIso: CountryIso2,
  sources: StandardDateSources,
): CountryOperations | undefined {
  return sources.operations ?? countryConfig(countryIso).operations;
}

/** True when `date` is a selectable, surcharge-free delivery day in `countryIso`. */
export function isStandardDate(
  countryIso: CountryIso2,
  date: IsoDate,
  sources: StandardDateSources = {},
): boolean {
  const operations = operationsOf(countryIso, sources);
  if (operations === undefined) return false;
  if (sources.surchargeDates?.has(date) === true) return false;
  const closedHolidays = new Set(
    closedHolidaysBetween(
      countryIso,
      date,
      date,
      sources.holidayProvider ?? getHolidayProvider(),
    ).keys(),
  );
  return (
    closedReasonFor(
      { operations, closedHolidays, peakDates: new Set() },
      date,
    ) === undefined
  );
}

/** True when `date` is a public holiday the destination closes on (S2's reason line, TASK-483). */
export function isClosedHoliday(
  countryIso: CountryIso2,
  date: IsoDate,
  provider: HolidayProvider = getHolidayProvider(),
): boolean {
  return closedHolidaysBetween(countryIso, date, date, provider).has(date);
}

/**
 * The first standard date on or after `from`, or `null` when none lies within the move horizon
 * (or past `until`, when given).
 */
export function nextStandardDate(
  countryIso: CountryIso2,
  from: IsoDate,
  sources: StandardDateSources = {},
  until?: IsoDate,
): IsoDate | null {
  for (let step = 0; step <= MOVE_HORIZON_DAYS; step += 1) {
    const date = addDays(from, step);
    if (until !== undefined && date > until) return null;
    if (isStandardDate(countryIso, date, sources)) return date;
  }
  return null;
}

/** 31 December of the latest year holding a holiday row for `countryIso`, or `null`. */
export function holidayCoverageUntil(
  countryIso: CountryIso2,
  provider: HolidayProvider = getHolidayProvider(),
): IsoDate | null {
  const latest = provider
    .holidays(countryIso)
    .reduce<IsoDate | null>(
      (max, holiday) =>
        max === null || holiday.date > max ? holiday.date : max,
      null,
    );
  return latest === null ? null : `${latest.slice(0, 4)}-12-31`;
}

/** The first date's day of month in the month `months` after it, clamped to that month's end. */
export function monthlyTarget(firstDate: IsoDate, months: number): IsoDate {
  const first = parseIsoDate(firstDate);
  const monthIndex = first.month - 1 + months;
  const year = first.year + Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return isoDateOf({ year, month, day: Math.min(first.day, lastDay) });
}

/** Whole days from `from` to `to` (calendar dates, no zone). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  const a = parseIsoDate(from);
  const b = parseIsoDate(to);
  return Math.round(
    (Date.UTC(b.year, b.month - 1, b.day) -
      Date.UTC(a.year, a.month - 1, a.day)) /
      86_400_000,
  );
}

export interface PlanScheduleInput extends StandardDateSources {
  readonly countryIso: CountryIso2;
  readonly firstDate: IsoDate;
  readonly deliveries: PlanLength;
}

export type PlanScheduleResult =
  | { readonly ok: true; readonly dates: readonly IsoDate[] }
  | { readonly ok: false; readonly reason: "coverage" | "gap" };

/** Every delivery date of a plan, or why there is none (spec 049 §5.2's signature). */
export function planSchedule(input: PlanScheduleInput): PlanScheduleResult {
  const lastTarget = monthlyTarget(input.firstDate, input.deliveries - 1);
  const coverage = holidayCoverageUntil(
    input.countryIso,
    input.holidayProvider,
  );
  if (
    coverage === null ||
    addDays(lastTarget, PLAN_COVERAGE_MARGIN_DAYS) > coverage
  ) {
    return { ok: false, reason: "coverage" };
  }
  const dates: IsoDate[] = [];
  for (let k = 0; k < input.deliveries; k += 1) {
    const date = nextStandardDate(
      input.countryIso,
      monthlyTarget(input.firstDate, k),
      input,
      coverage,
    );
    if (date === null) return { ok: false, reason: "coverage" };
    const previous = dates.at(-1);
    if (
      previous !== undefined &&
      daysBetween(previous, date) < PLAN_MIN_GAP_DAYS
    ) {
      return { ok: false, reason: "gap" };
    }
    dates.push(date);
  }
  return { ok: true, dates };
}
