/**
 * The florist "Your days" screen's rows (spec 024 §5.3, AC-30; TASK-498; artboards
 * `florist-days-*`). Pure: `read.ts` reads the facts in the florist's own context and this turns
 * them into one row per date.
 *
 * Each of the next 60 days in the destination's zone is one of: a closed public holiday ("Public
 * holiday, no deliveries", no change), a closed day in the country calendar or a weekday the
 * country does not deliver ("No deliveries", no change), a day off, a day with a number of its
 * own, a usual delivery day, or a busy day outside the usual week with no number yet ("No number
 * set", which a florist may set). Booked is what the florist has committed on the date (accepted
 * orders plus open offers), the number the commands protect, so it is also the lowest number a
 * row may take. No buyer price, no surcharge and no other florist is part of a row.
 */
import { addDays } from "@/modules/geo";

import {
  type WeekdayRule,
  floristCapacityOn,
  regularDeliveryDay,
} from "./capacity.ts";

/** How many days the screen lists (spec 024 §2). */
export const FLORIST_DAYS_WINDOW = 60;

export const floristDayStates = [
  "open",
  "dayOff",
  "notSet",
  "noDelivery",
  "holiday",
] as const;
export type FloristDayState = (typeof floristDayStates)[number];

/** Who set a date's own number. */
export type CapacitySetBy = "florist" | "admin";

/** What the screen reads for one florist, all keyed by `YYYY-MM-DD`. */
export interface FloristDaysFacts {
  /** Today in the destination's zone. */
  readonly today: string;
  readonly timeZone: string;
  readonly usual: number;
  readonly rule: WeekdayRule;
  readonly hasCoverage: boolean;
  readonly overrides: ReadonlyMap<
    string,
    { readonly capacity: number; readonly setBy: CapacitySetBy }
  >;
  readonly daysOff: ReadonlySet<string>;
  readonly committed: ReadonlyMap<string, number>;
  /** The occasion key of the date's active peak row, when it names one. */
  readonly busy: ReadonlyMap<string, string>;
  /** Dates the country calendar closes (`closed` rows). */
  readonly closedDays: ReadonlySet<string>;
  /** Closed public holidays. */
  readonly closedHolidays: ReadonlySet<string>;
  /** Who set each day off, where the reader knows it (the admin read, from the audit log). */
  readonly daysOffBy?: ReadonlyMap<string, CapacitySetBy>;
}

export interface FloristDayRow {
  readonly date: string;
  readonly state: FloristDayState;
  /** Committed orders on the date. */
  readonly booked: number;
  /** The florist's effective capacity (`floristCapacityOn`). */
  readonly capacity: number;
  readonly setBy: CapacitySetBy | null;
  readonly occasionKey: string | null;
  /** May the florist change the date? Not on a holiday or a day nobody delivers. */
  readonly editable: boolean;
}

function stateOf(
  facts: FloristDaysFacts,
  date: string,
  regularDay: boolean,
): FloristDayState {
  if (facts.closedHolidays.has(date)) return "holiday";
  if (facts.closedDays.has(date)) return "noDelivery";
  if (facts.daysOff.has(date)) return "dayOff";
  if (facts.overrides.has(date) || regularDay) return "open";
  return facts.busy.has(date) ? "notSet" : "noDelivery";
}

/** Who set the date's own number, or its day off; `null` on a day that follows the usual rule. */
function setByOf(
  facts: FloristDaysFacts,
  date: string,
  state: FloristDayState,
): CapacitySetBy | null {
  if (state === "open") return facts.overrides.get(date)?.setBy ?? null;
  if (state === "dayOff") return facts.daysOffBy?.get(date) ?? null;
  return null;
}

/** One row per date from `facts.today`, `days` long. */
export function floristDayRows(
  facts: FloristDaysFacts,
  days: number = FLORIST_DAYS_WINDOW,
): readonly FloristDayRow[] {
  return Array.from({ length: days }, (_, offset) => {
    const date = addDays(facts.today, offset);
    const regularDay = regularDeliveryDay(facts.rule, date);
    const override = facts.overrides.get(date);
    const state = stateOf(facts, date, regularDay);
    return {
      date,
      state,
      booked: facts.committed.get(date) ?? 0,
      capacity: floristCapacityOn({
        defaultCapacity: facts.usual,
        override: override?.capacity ?? null,
        dayOff: facts.daysOff.has(date),
        regularDay,
      }),
      setBy: setByOf(facts, date, state),
      occasionKey: facts.busy.get(date) ?? null,
      editable: state === "open" || state === "dayOff" || state === "notSet",
    };
  });
}

/** The rows grouped by month (`YYYY-MM`), in date order, for the month headings. */
export function rowsByMonth(rows: readonly FloristDayRow[]): readonly {
  readonly month: string;
  readonly rows: readonly FloristDayRow[];
}[] {
  const groups: { month: string; rows: FloristDayRow[] }[] = [];
  for (const row of rows) {
    const month = row.date.slice(0, 7);
    const last = groups.at(-1);
    if (last?.month === month) last.rows.push(row);
    else groups.push({ month, rows: [row] });
  }
  return groups;
}
