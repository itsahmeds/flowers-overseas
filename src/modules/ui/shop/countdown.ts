/**
 * The delivery countdown after the paint (spec 004 §14 A-founder-2026-10-24a item 10, AC-110;
 * TASK-393): "Order within {duration} for delivery tomorrow", shown only while it is true.
 *
 * Called by the header's motion module (`../motion/MotionIsland.tsx`, the deferred set's
 * `motions` entry), so it adds no island, no chunk and no request on any route: country cards and
 * the product page's price block alike. The server writes the facts and the hidden line
 * (`DeliveryCountdown.tsx`): `data-fo-slots` holds the next two deliverable slots and the
 * country's zone, the same for every visitor. Pages are cached, so "tomorrow" and "3 hrs" are
 * decided here, against the visitor's clock:
 *
 *  - the first slot whose cutoff is still ahead is the one that counts;
 *  - its date must be the country's tomorrow (in its zone) **and** the visitor's tomorrow (in the
 *    browser's zone), with at least a minute left; otherwise the line stays hidden;
 *  - one 60 s timer per page re-judges every line, so a line is hidden in the minute before its
 *    cutoff and never shown after it. Never reset, never a live region.
 *
 * No `"use client"`: plain functions. No network, no storage. The duration is `formatDuration()`
 * and the zoned day `isoDayIn()`, both from `client.ts` (no zod, no registry).
 */
import { formatDuration, isoDayIn } from "@/modules/i18n/client";

/** The element that carries the facts and holds the line (`DeliveryCountdown.tsx`). */
export const SLOTS_ATTRIBUTE = "data-fo-slots";
/** The line itself, `hidden` as served. */
export const COUNTDOWN_LINE_ATTRIBUTE = "data-fo-countdown";
/** The empty slot in the line the duration is written into. */
export const COUNTDOWN_DURATION_ATTRIBUTE = "data-fo-countdown-duration";

/** How often the lines are re-judged: once a minute (item 10, AC-110). */
export const COUNTDOWN_TICK_MS = 60_000;

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** `data-fo-slots`, as `nextDeliverySlots()` writes it. */
export interface CountdownFacts {
  readonly timeZone: string;
  readonly slots: readonly { readonly date: string; readonly cutoff: string }[];
}

/** The calendar day after `day` (`YYYY-MM-DD`), by calendar arithmetic: no DST night moves it. */
function dayAfter(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS)
    .toISOString()
    .slice(0, 10);
}

/**
 * Whole minutes left to order for delivery tomorrow, or `null` when the line must stay hidden:
 * no slot ahead, under a minute left, or a first open slot that is not tomorrow in both the
 * country's zone and the visitor's (`visitorZone`, the browser's own when absent).
 */
export function minutesLeftForTomorrow(
  facts: CountdownFacts,
  now: Date,
  visitorZone?: string,
): number | null {
  const next = facts.slots.find(
    (slot) => Date.parse(slot.cutoff) > now.getTime(),
  );
  if (next === undefined) return null;
  const minutes = Math.floor(
    (Date.parse(next.cutoff) - now.getTime()) / MINUTE_MS,
  );
  const tomorrow = (zone?: string): string => dayAfter(isoDayIn(now, zone));
  return minutes >= 1 &&
    next.date === tomorrow(facts.timeZone) &&
    next.date === tomorrow(visitorZone)
    ? minutes
    : null;
}

/** The facts a box carries, or `null` when its attribute is not what the server writes. */
function factsOf(box: Element): CountdownFacts | null {
  try {
    return JSON.parse(
      box.getAttribute(SLOTS_ATTRIBUTE) ?? "",
    ) as CountdownFacts;
  } catch {
    return null;
  }
}

/**
 * Judge every line under `root` at `now`: write its duration in `locale` and show it, or hide it.
 * A duration is written only when it changed, so a shown line is touched once a minute at most.
 */
export function showCountdowns(
  root: ParentNode,
  now: Date,
  locale: string,
  visitorZone?: string,
): void {
  for (const box of root.querySelectorAll(`[${SLOTS_ATTRIBUTE}]`)) {
    const line = box.querySelector<HTMLElement>(
      `[${COUNTDOWN_LINE_ATTRIBUTE}]`,
    );
    const duration = line?.querySelector(`[${COUNTDOWN_DURATION_ATTRIBUTE}]`);
    if (!line || !duration) continue;
    const facts = factsOf(box);
    const minutes =
      facts === null ? null : minutesLeftForTomorrow(facts, now, visitorZone);
    if (minutes !== null) {
      const text = formatDuration(minutes, locale);
      if (duration.textContent !== text) duration.textContent = text;
    }
    line.hidden = minutes === null;
  }
}

/**
 * The countdown on this page: judged now and then once a minute, by one timer, and only where a
 * box carries facts. The locale is the URL's first segment; one `formatDuration()` does not know
 * (a locale with no formatting tag) leaves every line as served, hidden.
 */
export function startCountdown(d: Document): void {
  if (d.querySelector(`[${SLOTS_ATTRIBUTE}]`) === null) return;
  const locale = location.pathname.split("/")[1] ?? "";
  const judge = (): void => {
    try {
      showCountdowns(d, new Date(), locale);
    } catch {
      // No formatting tag for this locale: the lines stay hidden, as served.
    }
  };
  judge();
  setInterval(judge, COUNTDOWN_TICK_MS);
}
