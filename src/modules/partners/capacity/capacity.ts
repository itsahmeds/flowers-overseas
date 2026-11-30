/**
 * A florist's capacity on one date (spec 024 §2 "Capacity", §5.2 `floristCapacityOn`, AC-16;
 * TASK-496). Pure: the inputs are read by the caller, in one query.
 *
 * A day off is 0. Else the florist's override for the date, when it set one (0 included). Else
 * its default `capacity_per_day` on one of the country's regular delivery weekdays. Else 0: a
 * Sunday opened only because it is a peak day needs an explicit override.
 */

/** The country's weekday rule, as spec 002 §5.1's `delivery_days` and `sunday_delivery` hold it. */
export interface WeekdayRule {
  /** ISO weekdays, Monday 1 to Sunday 7. */
  readonly deliveryDays: readonly number[];
  readonly sundayDelivery: "none" | "peak" | "always";
}

const SUNDAY = 7;

/** The ISO weekday (Monday 1 to Sunday 7) of a `YYYY-MM-DD` calendar day. No zone: a day has none. */
export function isoWeekdayOf(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = new Date(
    Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1),
  ).getUTCDay();
  return weekday === 0 ? SUNDAY : weekday;
}

/** Is `date` one of the country's regular delivery days? A peak-only Sunday is not. */
export function regularDeliveryDay(rule: WeekdayRule, date: string): boolean {
  const weekday = isoWeekdayOf(date);
  if (!rule.deliveryDays.includes(weekday)) return false;
  return weekday !== SUNDAY || rule.sundayDelivery === "always";
}

/** The florist's effective capacity on one date. */
export function floristCapacityOn(input: {
  readonly defaultCapacity: number;
  readonly override: number | null;
  readonly dayOff: boolean;
  readonly regularDay: boolean;
}): number {
  if (input.dayOff) return 0;
  if (input.override !== null) return input.override;
  return input.regularDay ? input.defaultCapacity : 0;
}
