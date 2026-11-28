/**
 * Spec 049 AC-5 / T-05 (TASK-481): `planSchedule`, `isStandardDate` and `holidayCoverageUntil`.
 *
 * Every expected date is hand-tabled from the 2026 to 2028 calendars and Poland's committed
 * holidays (`seed/data/holidays.json`): Easter Sunday and Monday 2027 are 28 and 29 March, the
 * last Sunday of March 2027 (summer time starts) is 28 March, the last Sunday of October 2027
 * (summer time ends) is 31 October and All Saints' Day is 1 November. Operations are Poland's:
 * Monday to Saturday, no Sunday delivery.
 */
import { describe, expect, it } from "vitest";

import type { CountryOperations } from "../../src/config/countries.ts";
import {
  holidayCoverageUntil,
  isStandardDate,
  planSchedule,
  type HolidayProvider,
} from "../../src/modules/geo/index.ts";

const POLAND: CountryOperations = {
  ianaZone: "Europe/Warsaw",
  sameDayCutoffLocal: "12:00",
  deliveryDays: [1, 2, 3, 4, 5, 6],
  sundayDelivery: "none",
};

function holidays(dates: readonly string[]): HolidayProvider {
  return {
    holidays: (iso2) =>
      dates.map((date) => ({
        iso2,
        date,
        nameKey: "delivery.holiday.pl.newYear",
        closed: true,
      })),
  };
}

describe("planSchedule (AC-5)", () => {
  const cases: readonly {
    readonly name: string;
    readonly firstDate: string;
    readonly expected: readonly string[];
  }[] = [
    {
      name: "a 31st start clamps to 28 February (a Sunday) and moves to Monday 1 March",
      firstDate: "2026-12-31",
      expected: ["2026-12-31", "2027-02-01", "2027-03-01"],
    },
    {
      name: "a 31st start clamps to 30 April",
      firstDate: "2027-03-31",
      expected: ["2027-03-31", "2027-04-30", "2027-05-31"],
    },
    {
      name: "a 29 February start keeps the 29th in March and April",
      firstDate: "2028-02-29",
      expected: ["2028-02-29", "2028-03-29", "2028-04-29"],
    },
    {
      name: "Easter Monday 2027 moves to Tuesday 30 March",
      firstDate: "2027-01-29",
      expected: ["2027-01-29", "2027-03-01", "2027-03-30"],
    },
    {
      name: "25 and 26 December move to Monday 27 December",
      firstDate: "2027-10-25",
      expected: ["2027-10-25", "2027-11-25", "2027-12-27"],
    },
    {
      name: "the last Sunday of March (DST starts, Easter Sunday) moves past Easter Monday",
      firstDate: "2027-01-28",
      expected: ["2027-01-28", "2027-03-01", "2027-03-30"],
    },
    {
      name: "the last Sunday of October (DST ends) moves past All Saints' Day",
      firstDate: "2027-08-31",
      expected: ["2027-08-31", "2027-09-30", "2027-11-02"],
    },
  ];

  it.each(cases)("$name", ({ firstDate, expected }) => {
    expect(
      planSchedule({
        countryIso: "PL",
        firstDate,
        deliveries: 3,
        operations: POLAND,
      }),
    ).toEqual({ ok: true, dates: expected });
  });

  it("moves a date off a surcharge day to the next standard date", () => {
    expect(
      planSchedule({
        countryIso: "PL",
        firstDate: "2027-01-08",
        deliveries: 3,
        operations: POLAND,
        surchargeDates: new Set(["2027-03-08"]),
      }),
    ).toEqual({ ok: true, dates: ["2027-01-08", "2027-02-08", "2027-03-09"] });
  });

  it("schedules twelve strictly increasing dates at least 14 days apart", () => {
    const result = planSchedule({
      countryIso: "PL",
      firstDate: "2027-01-04",
      deliveries: 12,
      operations: POLAND,
    });
    expect(result).toEqual({
      ok: true,
      dates: [
        "2027-01-04",
        "2027-02-04",
        "2027-03-04",
        "2027-04-05",
        "2027-05-04",
        "2027-06-04",
        "2027-07-05",
        "2027-08-04",
        "2027-09-04",
        "2027-10-04",
        "2027-11-04",
        "2027-12-04",
      ],
    });
  });

  it("refuses a schedule whose move lands within 14 days of the next delivery", () => {
    const closed = Array.from(
      { length: 20 },
      (_, day) => `2027-04-${String(day + 1).padStart(2, "0")}`,
    );
    expect(
      planSchedule({
        countryIso: "PL",
        firstDate: "2027-03-01",
        deliveries: 3,
        operations: POLAND,
        holidayProvider: holidays([...closed, "2028-06-01"]),
      }),
    ).toEqual({ ok: false, reason: "gap" });
  });

  it("refuses a length the holiday data does not cover to its last target plus 14 days", () => {
    const provider = holidays(["2027-06-01"]);
    expect(
      planSchedule({
        countryIso: "PL",
        firstDate: "2027-10-15",
        deliveries: 3,
        operations: POLAND,
        holidayProvider: provider,
      }),
    ).toEqual({ ok: true, dates: ["2027-10-15", "2027-11-15", "2027-12-15"] });
    expect(
      planSchedule({
        countryIso: "PL",
        firstDate: "2027-10-20",
        deliveries: 3,
        operations: POLAND,
        holidayProvider: provider,
      }),
    ).toEqual({ ok: false, reason: "coverage" });
    expect(
      planSchedule({
        countryIso: "PL",
        firstDate: "2027-03-01",
        deliveries: 12,
        operations: POLAND,
        holidayProvider: provider,
      }),
    ).toEqual({ ok: false, reason: "coverage" });
  });
});

describe("isStandardDate and holidayCoverageUntil", () => {
  it("is false on a holiday, a Sunday and a surcharge day, true on a plain weekday", () => {
    const sources = { operations: POLAND };
    expect(isStandardDate("PL", "2027-03-29", sources)).toBe(false);
    expect(isStandardDate("PL", "2027-03-28", sources)).toBe(false);
    expect(
      isStandardDate("PL", "2027-02-12", {
        ...sources,
        surchargeDates: new Set(["2027-02-12"]),
      }),
    ).toBe(false);
    expect(isStandardDate("PL", "2027-02-12", sources)).toBe(true);
  });

  it("reads the coverage end as 31 December of the latest holiday year", () => {
    expect(holidayCoverageUntil("PL")).toBe("2028-12-31");
    expect(holidayCoverageUntil("PL", holidays([]))).toBeNull();
  });
});
