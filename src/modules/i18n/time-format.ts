/**
 * @purpose The countdown's two clock helpers, import-free: a duration in hours and minutes, and the calendar day in a zone (TASK-393)
 * @spec 004
 *
 * The delivery countdown (spec 004 §14 A-founder-2026-10-24a item 10) is judged in the browser,
 * against the visitor's clock, by the deferred motion module. That module may not ship zod or the
 * locale registry, so, like `money-format.ts`, this file has **no import**: `format.ts` re-exports
 * `formatDuration` for the server and `client.ts` for the browser, and both reach this one
 * implementation. `fo/no-adhoc-intl` allows `Intl` here as in `format.ts`.
 */

/** Minutes in an hour; the countdown speaks in hours and minutes only. */
const MINUTES_PER_HOUR = 60;

/** `Intl.DurationFormat`, which TypeScript's `lib` does not declare yet: the one call made here. */
type DurationFormatConstructor = new (
  tag: string,
  options: { readonly style: "short" },
) => { format(duration: { hours: number; minutes: number }): string };

/**
 * `minutes` as a short duration in the BCP 47 `tag`'s words: hours and minutes ("3 hrs, 20 mins"
 * in `en-150`), the hours alone on the hour ("4 hrs"), and minutes alone under an hour. Through
 * `Intl.DurationFormat` (`style: "short"`) where the engine has it; else each unit through
 * `Intl.NumberFormat` (`style: "unit"`, short) joined by `Intl.ListFormat` (`type: "unit"`,
 * short), which renders the same text in the launch locales (`tests/unit/time-format.test.ts`).
 */
export function formatDuration(minutes: number, tag: string): string {
  if (!Number.isInteger(minutes) || minutes < 1) {
    throw new RangeError(
      `formatDuration: a whole number of minutes from 1, received ${String(minutes)}`,
    );
  }
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  const rest = minutes % MINUTES_PER_HOUR;
  // Read at each call: the engine's own, or `undefined` where it has none (and in the test that
  // takes it away to run the fallback).
  const { DurationFormat } = Intl as {
    DurationFormat?: DurationFormatConstructor;
  };
  if (DurationFormat !== undefined) {
    return new DurationFormat(tag, { style: "short" }).format({
      hours,
      minutes: rest,
    });
  }
  const unit = (name: "hour" | "minute", value: number): string =>
    new Intl.NumberFormat(tag, {
      style: "unit",
      unit: name,
      unitDisplay: "short",
    }).format(value);
  return new Intl.ListFormat(tag, { type: "unit", style: "short" }).format([
    ...(hours > 0 ? [unit("hour", hours)] : []),
    ...(rest > 0 ? [unit("minute", rest)] : []),
  ]);
}

/**
 * The calendar day at `instant` in the IANA `timeZone`, or in the engine's own zone (the
 * visitor's, in a browser) when it is absent, as `YYYY-MM-DD`.
 */
export function isoDayIn(instant: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(timeZone === undefined ? {} : { timeZone }),
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
