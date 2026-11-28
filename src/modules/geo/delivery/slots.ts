/**
 * The delivery countdown's facts (spec 004 §14 A-founder-2026-10-24a item 10, AC-109; TASK-393):
 * the next two deliverable slots of a `deliveryWindow()`, each a delivery date in the
 * destination's zone and the instant its cutoff passes, written at render as `data-fo-slots` and
 * judged after paint against the visitor's clock (`src/modules/ui/shop/countdown.ts`).
 *
 * Pure, and no second calendar: the dates are the window's own selectable dates, and a date's
 * cutoff is the instant the calendar stops offering it, which is that day's authored
 * `sameDayCutoffLocal` on the destination's wall clock (`cutoffAt()`'s strict comparison:
 * at that minute the date has closed). `instantAt()` resolves the wall clock in the zone, so a
 * DST Sunday's cutoff is still the authored minute.
 *
 * `null` unless the window is `live`: no slot, and so no countdown, while the country takes no
 * orders or has no cutoff data (spec 004 A19, AC-34).
 */
import type { IsoDate } from "../occasions/index.ts";
import type { DeliveryWindow } from "./types.ts";
import { instantAt, minuteOfDay } from "./zone.ts";

/** How many slots the page carries: the second stands in once a cached page outlives the first. */
export const DELIVERY_SLOT_COUNT = 2;

export interface DeliverySlot {
  /** The delivery date, in the destination's zone. */
  readonly date: IsoDate;
  /** The instant ordering for `date` closes, as an ISO 8601 UTC timestamp. */
  readonly cutoff: string;
}

export interface DeliverySlots {
  /** The destination's IANA zone, which the browser asks for "the country's tomorrow". */
  readonly timeZone: string;
  readonly slots: DeliverySlot[];
}

/** The window's next `DELIVERY_SLOT_COUNT` deliverable slots, or `null` when none may be shown. */
export function nextDeliverySlots(
  window: DeliveryWindow,
): DeliverySlots | null {
  const { state, timeZone, cutoffLocal } = window;
  if (state !== "live" || timeZone === undefined || cutoffLocal === undefined) {
    return null;
  }
  const minute = minuteOfDay(cutoffLocal);
  const slots = window.dates
    .filter((date) => date.selectable)
    .slice(0, DELIVERY_SLOT_COUNT)
    .map(({ date }) => ({
      date,
      cutoff: instantAt(date, minute, timeZone).toISOString(),
    }));
  return slots.length === 0 ? null : { timeZone, slots };
}
