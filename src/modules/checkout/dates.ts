/**
 * A line's delivery date, re-checked (spec 010 §2 "The date"; §14 A-founder-2026-10-22 D8, item
 * 6; AC-60 server half; TASK-348).
 *
 * A basket waits up to 30 days, so a line's date can pass, or pass its cutoff, while it waits.
 * Every render and every action re-reads it against the destination's calendar **at `now`, in
 * the destination's zone**: `geo`'s `checkoutDeliveryWindow()`, the grid as if the country's
 * florists were active (the demo calendar in `demo` and `test`, the product page's own grid in
 * `live`). A date that is no longer a selectable chip is `gone`, with the first one that is as
 * `next` for the "Use {next}" submit; the clock is always injected, so a test crosses a cutoff
 * (the Warsaw DST night included) without waiting for one.
 */
import type { CountryIso2 } from "@/config/countries";
import {
  DELIVERY_WINDOW_DAYS,
  type CalendarFacts,
  checkoutDeliveryWindow,
  deliveryFacts,
} from "@/modules/geo";

/**
 * The destination's calendar rows and, for a `test` or `live` basket, each date's capacity state
 * (spec 024 §5.3: step 1 computes the chips fresh, `no-store`). A `demo` basket models none.
 */
export async function checkoutFacts(
  countryIso: CountryIso2,
  mode: "demo" | "test" | "live",
  now: Date,
): Promise<CalendarFacts> {
  return deliveryFacts({
    countryIso,
    at: now,
    days: DELIVERY_WINDOW_DAYS,
    mode: mode === "demo" ? null : mode,
  });
}

/**
 * The destination's calendar rows alone, no capacity, for a purchase already placed (TASK-581):
 * its orders hold their place on their dates (placement is the capacity authority, spec 024
 * §5.4), so their own count must never close a date to them.
 */
export async function placedOrderFacts(
  countryIso: CountryIso2,
  now: Date,
): Promise<CalendarFacts> {
  return deliveryFacts({
    countryIso,
    at: now,
    days: DELIVERY_WINDOW_DAYS,
    mode: null,
  });
}

/** The checkout calendar at `now`, with the facts when the caller read them. */
function windowAt(
  countryIso: CountryIso2,
  now: Date,
  facts: CalendarFacts | undefined,
): ReturnType<typeof checkoutDeliveryWindow> {
  return checkoutDeliveryWindow({
    countryIso,
    from: now,
    ...(facts === undefined
      ? {}
      : { calendarDays: facts.calendarDays, capacity: facts.capacity }),
  });
}

/** What a line's date is at `now`. */
export type LineDateStatus =
  | { readonly status: "none" }
  | { readonly status: "ok" }
  | {
      readonly status: "gone";
      readonly next: string | null;
      /** A plan's first date (spec 049 AC-6): why it no longer starts a plan. */
      readonly reasonKey?: string;
    };

/** One chip of a checkout calendar, as far as the date scan reads it. */
interface Chip {
  readonly date: string;
  readonly selectable: boolean;
}

/** The first selectable chip of a calendar: the next-date scan every reader here shares. */
function firstSelectable(chips: readonly Chip[]): string | null {
  return chips.find((chip) => chip.selectable)?.date ?? null;
}

/** The first selectable date of the destination's checkout calendar at `now`, or `null`. */
export function nextDeliveryDate(
  countryIso: CountryIso2,
  now: Date,
  facts?: CalendarFacts,
): string | null {
  return firstSelectable(windowAt(countryIso, now, facts).dates);
}

/**
 * The date step 1 opens with (spec 004 AC-108, spec 010 AC-19; founder 2026-12-08; TASK-552):
 * the line's own date while it is a selectable chip; with no date carried from the product page,
 * the first selectable chip, so the buyer may continue without a press and change it; a carried
 * date that is gone selects nothing (spec 024 AC-20: the next date is named, never chosen for the
 * buyer).
 */
export function stepOneDate(
  calendar: readonly Chip[],
  carried: string | null,
): string | null {
  if (carried === null) return firstSelectable(calendar);
  return calendar.some((chip) => chip.selectable && chip.date === carried)
    ? carried
    : null;
}

/**
 * `none` when the line has no date yet (a demo line before its step 1); `ok` when the date is a
 * selectable chip of the destination's checkout calendar at `now`; otherwise `gone`, with the
 * next selectable date.
 */
export function lineDateStatus(
  countryIso: CountryIso2,
  deliveryDate: string | null,
  now: Date,
  facts?: CalendarFacts,
): LineDateStatus {
  if (deliveryDate === null) return { status: "none" };
  const window = windowAt(countryIso, now, facts);
  const chip = window.dates.find((date) => date.date === deliveryDate);
  if (chip?.selectable === true) return { status: "ok" };
  return { status: "gone", next: firstSelectable(window.dates) };
}

/**
 * Why a posted date cannot be delivered at `now` (TASK-504), or `null` when it can: the chip's own
 * `delivery.reason.*` key (a past cutoff, a closed weekday, a holiday), or `outside_window` for a
 * date the calendar does not list at all (a day already past, or beyond the horizon). The start
 * route refuses such a date rather than carrying it into a line, and logs this code, never the
 * date (spec 010 §8 `checkout.date_refused {reason_key}`).
 */
export function dateRefusalReason(
  countryIso: CountryIso2,
  date: string,
  now: Date,
  facts?: CalendarFacts,
): string | null {
  const window = windowAt(countryIso, now, facts);
  const chip = window.dates.find((candidate) => candidate.date === date);
  if (chip === undefined) return "outside_window";
  if (chip.selectable) return null;
  return chip.reasonKey ?? "outside_window";
}

/**
 * Why a placed purchase can no longer be paid at `now`, as the calendar's reason code, or `null`
 * (spec 010 AC-19, AC-60; TASK-581, TASK-607). Step 1's own rule (`dateRefusalReason`) over each
 * order's date: a day already past or today after its cutoff in the destination's zone is gone,
 * and neither "Pay" again nor the wallet sheet may charge for it. Capacity is not re-read
 * (`placedOrderFacts`).
 */
export async function placedDateRefusal(
  lines: readonly {
    readonly countryIso: CountryIso2;
    readonly deliveryDate: string | null;
  }[],
  now: Date,
): Promise<string | null> {
  for (const line of lines) {
    if (line.deliveryDate === null) continue;
    const reason = dateRefusalReason(
      line.countryIso,
      line.deliveryDate,
      now,
      await placedOrderFacts(line.countryIso, now),
    );
    if (reason !== null) return reason;
  }
  return null;
}
