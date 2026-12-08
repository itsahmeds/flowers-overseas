/**
 * The reason each Sunday on a Poland product page's date row must give (spec 009 AC-7, T-07;
 * TASK-432), worked out from the row the page rendered, never from the test's clock.
 *
 * The grid starts at today in Warsaw (`deliveryGrid`), so its first date **is** the page's today,
 * whenever the ISR copy was rendered. `reasonFor` puts the clock's reasons first: today can be
 * "past the cutoff" because `earliestDate` is today or tomorrow, and a later date only when it is
 * a peak day whose order-by (`seed/data/calendar-days.json`) has come: such a Sunday is left out,
 * since on its order-by day the answer turns with the hour. Every other Sunday after the first
 * date says exactly one of two things: "Public holiday in Poland" when it is a closing row of
 * `seed/data/holidays.json`, else the Sunday rule. A 14-day row holds one or two Sundays after its
 * first date and no two peak Sundays sit a week apart, so the map is never empty: on the Sunday
 * afternoons whose next Sunday is a holiday (2027-03-21, the brief's list) the case asserts the
 * holiday instead of going red.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Page, expect } from "@playwright/test";
import { z } from "zod";

export const SUNDAY_RULE = "We do not deliver on Sundays in Poland";
export const HOLIDAY_RULE = "Public holiday in Poland";

const HolidayFile = z.object({
  rows: z.array(
    z.object({ iso2: z.string(), date: z.string(), closed: z.boolean() }),
  ),
});

const CalendarDaysFile = z.object({
  rows: z.array(
    z.object({
      countryIso2: z.string(),
      date: z.string(),
      kind: z.string(),
      orderBy: z.object({ daysBefore: z.number().int() }).nullable(),
    }),
  ),
});

/** What Poland's seed says about its dates: closing holidays, and each peak day's order-by date. */
export interface PolandCalendar {
  readonly closedHolidays: ReadonlySet<string>;
  readonly orderByDates: ReadonlyMap<string, string>;
}

function seedFile(name: string): unknown {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), "seed/data", name), "utf8"),
  );
}

/** Poland's calendar as the app's holiday provider and seeded calendar days give it. */
export function polandCalendar(): PolandCalendar {
  const holidays = HolidayFile.parse(seedFile("holidays.json"));
  const days = CalendarDaysFile.parse(seedFile("calendar-days.json"));
  return {
    closedHolidays: new Set(
      holidays.rows
        .filter((row) => row.iso2 === "PL" && row.closed)
        .map((row) => row.date),
    ),
    orderByDates: new Map(
      days.rows.flatMap((row) =>
        row.countryIso2 === "PL" && row.kind === "peak" && row.orderBy !== null
          ? [[row.date, addDays(row.date, -row.orderBy.daysBefore)] as const]
          : [],
      ),
    ),
  };
}

function addDays(date: string, days: number): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

/** Whether an ISO calendar date is a Sunday. */
function isSunday(date: string): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
}

/** Whether a peak day's order-by has come by `today`, so its chip may say the cutoff passed. */
function orderByCome(
  calendar: PolandCalendar,
  date: string,
  today: string,
): boolean {
  const orderBy = calendar.orderByDates.get(date);
  return orderBy !== undefined && orderBy <= today;
}

/** Every Sunday after the row's first date, with the one sentence its chip must carry. */
export function sundayReasons(
  rowDates: readonly string[],
  calendar: PolandCalendar,
): ReadonlyMap<string, string> {
  const [today = "", ...later] = rowDates;
  return new Map(
    later
      .filter(isSunday)
      .filter((date) => !orderByCome(calendar, date, today))
      .map((date) => [
        date,
        calendar.closedHolidays.has(date) ? HOLIDAY_RULE : SUNDAY_RULE,
      ]),
  );
}

/** The date row's dates, in the order the page rendered them. */
async function rowDates(page: Page): Promise<string[]> {
  return page
    .locator("[data-fo-date-grid] label[data-fo-date]")
    .evaluateAll((labels) =>
      labels.map((label) => label.getAttribute("data-fo-date") ?? ""),
    );
}

/** The dates of the chips whose radio's accessible name carries `reason`. */
async function chipDates(page: Page, reason: string): Promise<string[]> {
  return page
    .getByRole("radio", { name: new RegExp(reason, "u") })
    .evaluateAll((radios) =>
      radios.map(
        (radio) =>
          radio.closest("[data-fo-date]")?.getAttribute("data-fo-date") ?? "",
      ),
    );
}

/**
 * Each Sunday after today is a disabled radio whose accessible name carries its one sentence, and
 * that sentence is visible words on the page; the Sunday rule names nothing but Sundays.
 */
export async function expectSundaysSayWhy(page: Page): Promise<void> {
  const dates = await rowDates(page);
  const expected = sundayReasons(dates, polandCalendar());
  expect(expected.size).toBeGreaterThan(0);
  for (const [date, reason] of expected) {
    const radio = page.locator(
      `[data-fo-date-grid] label[data-fo-date="${date}"] input[type="radio"]`,
    );
    await expect(radio, date).toBeDisabled();
    await expect(radio, date).toHaveAccessibleName(new RegExp(reason, "u"));
    await expect(
      page.locator("[data-fo-date-why]", { hasText: reason }).first(),
    ).toBeVisible();
  }
  const named = await chipDates(page, SUNDAY_RULE);
  expect(named.filter((date) => !isSunday(date))).toEqual([]);
}
