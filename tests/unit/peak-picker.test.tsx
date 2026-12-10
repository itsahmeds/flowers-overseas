/**
 * Spec 024 TASK-497, unit layer: the date grid with calendar rows and capacity (T-13, T-14, T-18,
 * T-19), the chip's order-by and fully booked text (AC-13, AC-18), the all-booked notice and its
 * next date (AC-11), `unavoidableSurcharge` and `fromPrice`'s headline rule (T-10), the pressure
 * patterns over every buyer message and the rendered picker in four locales (T-27 message and
 * render halves; TASK-497 carry-forward) and no capacity number in any grid value
 * (AC-28). Each assertion names the one value it expects.
 */
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { CountryOperations } from "../../src/config/countries.ts";
import {
  PRESSURE_PATTERNS,
  pressureMatches,
} from "../../src/config/honesty.ts";
import {
  deliveryGrid,
  type DeliveryGridInput,
  orderByHasPassed,
} from "../../src/modules/geo/delivery/calendar.ts";
import { unavoidableSurcharge } from "../../src/modules/geo/delivery/capacity.ts";
import type { HolidayProvider } from "../../src/modules/geo/delivery/holidays.ts";
import { DeliveryWindowSchema } from "../../src/modules/geo/delivery/schemas.ts";
import type {
  DeliveryCalendarDay,
  DeliveryCapacityDay,
} from "../../src/modules/geo/delivery/types.ts";
import { addDays } from "../../src/modules/geo/delivery/zone.ts";
import type { ProductView } from "../../src/modules/catalog";
import { loadMessages } from "../../src/modules/i18n";
import { DeliveryDatePicker } from "../../src/modules/ui/product/DeliveryDatePicker.tsx";

const NO_HOLIDAYS: HolidayProvider = { holidays: () => [] };

/** Poland's shape with Sunday opened only on peak days (AC-13's fixture). */
const PEAK_WARSAW: CountryOperations = {
  ianaZone: "Europe/Warsaw",
  sameDayCutoffLocal: "14:00",
  deliveryDays: [1, 2, 3, 4, 5, 6, 7],
  sundayDelivery: "peak",
};

const VALENTINES: DeliveryCalendarDay = {
  date: "2027-02-14",
  kind: "peak",
  orderBy: { daysBefore: 2, localTime: "18:00" },
};

function grid(
  at: string,
  overrides: Partial<DeliveryGridInput> = {},
): ReturnType<typeof deliveryGrid> {
  return deliveryGrid({
    countryIso: "PL",
    operations: PEAK_WARSAW,
    state: "live",
    at: new Date(at),
    holidayProvider: NO_HOLIDAYS,
    occasionCalendar: [],
    calendarDays: [VALENTINES],
    capacity: null,
    ...overrides,
  });
}

function dayOf(window: ReturnType<typeof deliveryGrid>, date: string) {
  const found = window.dates.find((entry) => entry.date === date);
  if (found === undefined) throw new Error(`${date} is not in the grid`);
  return found;
}

const savedZone = process.env.TZ;
afterEach(() => {
  if (savedZone === undefined) delete process.env.TZ;
  else process.env.TZ = savedZone;
});

describe("AC-13: a peak order-by at the destination's wall clock", () => {
  // 17:59 and 18:00 on Fri 12 Feb 2027 in Warsaw (CET, +01:00).
  const before = "2027-02-12T16:59:00Z";
  const at = "2027-02-12T17:00:00Z";

  for (const zone of ["UTC", "America/New_York", "Pacific/Auckland"]) {
    it(`is open at 17:59 and past at 18:00 under TZ=${zone}`, () => {
      process.env.TZ = zone;
      const open = dayOf(grid(before), "2027-02-14");
      expect(open.selectable).toBe(true);
      expect(open.orderBy).toStrictEqual({
        date: "2027-02-12",
        localTime: "18:00",
      });
      const closed = dayOf(grid(at), "2027-02-14");
      expect(closed.selectable).toBe(false);
      expect(closed.reasonKey).toBe("delivery.reason.pastCutoff");
    });
  }

  it("a peak row with no order-by keeps the regular cutoff", () => {
    const plain: DeliveryCalendarDay = { ...VALENTINES, orderBy: null };
    // 14:00 on Sun 14 Feb in Warsaw: the regular same-day cutoff has passed.
    const day = dayOf(
      grid("2027-02-14T13:00:00Z", { calendarDays: [plain] }),
      "2027-02-14",
    );
    expect(day.reasonKey).toBe("delivery.reason.pastCutoff");
    const morning = dayOf(
      grid("2027-02-14T08:00:00Z", { calendarDays: [plain] }),
      "2027-02-14",
    );
    expect(morning.selectable).toBe(true);
    expect(morning.orderBy).toBeUndefined();
  });

  it("without the peak row the Sunday is closed (the row opens it)", () => {
    expect(
      dayOf(grid(before, { calendarDays: [] }), "2027-02-14").reasonKey,
    ).toBe("delivery.reason.sundayClosed");
  });

  it("the chip names the order-by and the line under the row says it", () => {
    const window = grid(before);
    const html = renderToStaticMarkup(
      <NextIntlClientProvider
        locale="en"
        messages={loadMessages("en", ["catalog", "delivery", "product"])}
        timeZone="UTC"
      >
        <DeliveryDatePicker
          country="Poland"
          inCountry="in Poland"
          // No date carries a fee here, so the calendar's value is the view's shape as it is.
          delivery={window as ProductView["delivery"]}
          locale="en"
          look="buy"
          selectedDate={window.dates.find((d) => d.selectable)?.date ?? ""}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Order by Fri, 12 Feb, 18:00 Warsaw time");
    expect(html).toContain("data-fo-date-order-by-line");
  });
});

describe("AC-14: order-by across both DST changes", () => {
  const zone = "Europe/Warsaw";
  it("spring: 2027-03-28 13:59 open, 14:00 closed", () => {
    // CEST from 01:00Z that day: 13:59 local is 11:59Z.
    expect(
      orderByHasPassed(
        new Date("2027-03-28T11:59:00Z"),
        "2027-03-28",
        "14:00",
        zone,
      ),
    ).toBe(false);
    expect(
      orderByHasPassed(
        new Date("2027-03-28T12:00:00Z"),
        "2027-03-28",
        "14:00",
        zone,
      ),
    ).toBe(true);
  });
  it("autumn: 2027-11-01 13:59 open, 14:00 closed", () => {
    expect(
      orderByHasPassed(
        new Date("2027-11-01T12:59:00Z"),
        "2027-11-01",
        "14:00",
        zone,
      ),
    ).toBe(false);
    expect(
      orderByHasPassed(
        new Date("2027-11-01T13:00:00Z"),
        "2027-11-01",
        "14:00",
        zone,
      ),
    ).toBe(true);
  });
  it("autumn night: 02:29 open, the first 02:30 closes it, and it stays closed", () => {
    // 2027-10-31: CEST until 01:00Z. First 02:30 is 00:30Z, second 01:30Z.
    expect(
      orderByHasPassed(
        new Date("2027-10-31T00:29:00Z"),
        "2027-10-31",
        "02:30",
        zone,
      ),
    ).toBe(false);
    expect(
      orderByHasPassed(
        new Date("2027-10-31T00:30:00Z"),
        "2027-10-31",
        "02:30",
        zone,
      ),
    ).toBe(true);
    // 02:00 CET again (01:00Z): the wall clock reads before 02:30, the date stays closed.
    expect(
      orderByHasPassed(
        new Date("2027-10-31T01:00:00Z"),
        "2027-10-31",
        "02:30",
        zone,
      ),
    ).toBe(true);
    expect(
      orderByHasPassed(
        new Date("2027-10-31T01:30:00Z"),
        "2027-10-31",
        "02:30",
        zone,
      ),
    ).toBe(true);
  });
  it("the grid applies it: 2027-03-29 ordering 1 day before at 14:00", () => {
    const row: DeliveryCalendarDay = {
      date: "2027-03-29",
      kind: "peak",
      orderBy: { daysBefore: 1, localTime: "14:00" },
    };
    expect(
      dayOf(grid("2027-03-28T11:59:00Z", { calendarDays: [row] }), "2027-03-29")
        .selectable,
    ).toBe(true);
    expect(
      dayOf(grid("2027-03-28T12:00:00Z", { calendarDays: [row] }), "2027-03-29")
        .reasonKey,
    ).toBe("delivery.reason.pastCutoff");
  });
});

describe("AC-18, AC-19: capacity states and reason precedence", () => {
  const at = "2027-02-08T08:00:00Z"; // Monday 09:00 in Warsaw
  const capacity = (
    states: Record<string, DeliveryCapacityDay["state"]>,
  ): DeliveryCapacityDay[] =>
    Array.from({ length: 14 }, (_, offset) => {
      const date = addDays("2027-02-08", offset);
      return { date, state: states[date] ?? "open" };
    });

  it("in live a full date is fully booked and a noFlorists date is not a delivery day", () => {
    const window = grid(at, {
      capacity: capacity({ "2027-02-10": "full", "2027-02-11": "noFlorists" }),
    });
    expect(dayOf(window, "2027-02-10").reasonKey).toBe(
      "delivery.reason.fullyBooked",
    );
    expect(dayOf(window, "2027-02-11").reasonKey).toBe(
      "delivery.reason.notDeliveryDay",
    );
    expect(dayOf(window, "2027-02-09").selectable).toBe(true);
    expect(DeliveryWindowSchema.safeParse(window).success).toBe(true);
  });

  it("in preview no capacity is read: a full date keeps spec 009's reason", () => {
    const window = grid(at, {
      state: "preview",
      capacity: capacity({ "2027-02-10": "full" }),
    });
    expect(dayOf(window, "2027-02-10").reasonKey).toBe(
      "delivery.reason.notOrderable",
    );
  });

  it("unmodelled capacity (null, the flag off) never makes a date fully booked", () => {
    const window = grid(at, { capacity: null });
    expect(
      window.dates.some((d) => d.reasonKey === "delivery.reason.fullyBooked"),
    ).toBe(false);
  });

  it("precedence: holiday, past cutoff and closed row outrank fully booked; one reason each", () => {
    const holidays: HolidayProvider = {
      holidays: () => [
        {
          iso2: "PL",
          date: "2027-02-12",
          nameKey: "delivery.holiday.pl.test",
          closed: true,
        },
      ],
    };
    const window = grid("2027-02-08T13:00:00Z", {
      holidayProvider: holidays,
      calendarDays: [{ date: "2027-02-13", kind: "closed", orderBy: null }],
      capacity: capacity({
        "2027-02-08": "full",
        "2027-02-12": "full",
        "2027-02-13": "full",
        "2027-02-09": "full",
      }),
    });
    expect(dayOf(window, "2027-02-08").reasonKey).toBe(
      "delivery.reason.pastCutoff",
    );
    expect(dayOf(window, "2027-02-12").reasonKey).toBe(
      "delivery.reason.publicHoliday",
    );
    expect(dayOf(window, "2027-02-13").reasonKey).toBe(
      "delivery.reason.notDeliveryDay",
    );
    expect(dayOf(window, "2027-02-09").reasonKey).toBe(
      "delivery.reason.fullyBooked",
    );
  });
});

describe("AC-11: the all-booked notice and its next date", () => {
  const at = "2027-02-08T08:00:00Z";
  const allFull = (days: number, open?: string): DeliveryCapacityDay[] =>
    Array.from({ length: days }, (_, offset) => {
      const date = addDays("2027-02-08", offset);
      return { date, state: date === open ? "open" : "full" };
    });

  it("names the first open date past the grid as far as capacity was read", () => {
    const window = grid(at, { capacity: allFull(30, "2027-02-25") });
    expect(window.noticeKey).toBe("delivery.picker.allBooked");
    expect(window.nextDate).toBe("2027-02-25");
  });

  it("names none when capacity ends before an open date", () => {
    const window = grid(at, { capacity: allFull(14) });
    expect(window.noticeKey).toBe("delivery.picker.allBooked");
    expect(window.nextDate).toBeUndefined();
  });

  it("is the live sentence while one date is open", () => {
    const window = grid(at, { capacity: allFull(14, "2027-02-12") });
    expect(window.noticeKey).toBe("delivery.picker.live");
  });
});

describe("AC-10: unavoidable surcharge", () => {
  const fee = (amountMinor: number) => ({ amountMinor, currency: "PLN" });
  it("is null when any selectable date carries no surcharge", () => {
    expect(
      unavoidableSurcharge([
        { date: "2027-02-13", selectable: true, surcharge: fee(2500) },
        { date: "2027-02-15", selectable: true },
      ]),
    ).toBeNull();
  });
  it("is the smallest surcharge when every selectable date has one", () => {
    expect(
      unavoidableSurcharge([
        { date: "2027-02-12", selectable: false },
        { date: "2027-02-13", selectable: true, surcharge: fee(2500) },
        { date: "2027-02-14", selectable: true, surcharge: fee(1800) },
      ]),
    ).toStrictEqual({ date: "2027-02-14", amount: fee(1800) });
  });
  it("is null when no date is selectable", () => {
    expect(
      unavoidableSurcharge([
        { date: "2027-02-14", selectable: false, surcharge: fee(1800) },
      ]),
    ).toBeNull();
  });
  it("a zero surcharge is no surcharge", () => {
    expect(
      unavoidableSurcharge([
        { date: "2027-02-14", selectable: true, surcharge: fee(0) },
      ]),
    ).toBeNull();
  });
});

describe("AC-27: pressure patterns", () => {
  for (const [locale, list] of Object.entries(PRESSURE_PATTERNS)) {
    for (const pattern of list) {
      it(`${locale} ${pattern.id} catches its sentence and leaves the other`, () => {
        expect(pattern.pattern.test(pattern.mustMatch)).toBe(true);
        expect(pattern.pattern.test(pattern.mustNotMatch)).toBe(false);
      });
    }
  }

  it("no buyer message in en, en-gb, de or pl matches a pressure pattern", () => {
    const BUYER_EXCLUDED = new Set(["admin", "florist", "ops", "partner"]);
    const found: string[] = [];
    const walk = (value: unknown, path: string, locale: string): void => {
      if (typeof value === "string") {
        for (const hit of pressureMatches(value, locale)) {
          found.push(`${locale} ${path}: ${hit.id}`);
        }
      } else if (value !== null && typeof value === "object") {
        for (const [key, child] of Object.entries(value)) {
          if (path === "" && BUYER_EXCLUDED.has(key)) continue;
          walk(child, path === "" ? key : `${path}.${key}`, locale);
        }
      }
    };
    for (const locale of ["en", "en-gb", "de", "pl"]) {
      const file = resolve(__dirname, `../../messages/${locale}.json`);
      walk(JSON.parse(readFileSync(file, "utf8")), "", locale);
    }
    expect(found).toStrictEqual([]);
  });
});

describe("AC-27: the rendered picker with peak, order-by, full and all-booked states", () => {
  /** The text a buyer reads: tags dropped, attributes kept apart from it. */
  const textOf = (html: string): string =>
    html.replace(/<[^>]+>/gu, " ").replace(/&#x27;|&#39;/gu, "'");

  const picker = (
    locale: "en" | "en-gb" | "de" | "pl",
    delivery: ProductView["delivery"],
  ): string =>
    renderToStaticMarkup(
      <NextIntlClientProvider
        locale={locale}
        messages={loadMessages(locale, ["catalog", "delivery", "product"])}
        timeZone="UTC"
      >
        <DeliveryDatePicker
          country="Poland"
          inCountry="in Poland"
          delivery={delivery}
          locale={locale}
          look="buy"
          selectedDate={delivery.dates.find((d) => d.selectable)?.date ?? ""}
        />
      </NextIntlClientProvider>,
    );

  // Wednesday 10 February 2027, 09:00 Warsaw: Valentine's is open with its order-by and a fee,
  // the 11th is full.
  const at = "2027-02-10T08:00:00Z";
  const open = grid(at, {
    capacity: [{ date: "2027-02-11", state: "full" }],
  });
  const withFee = {
    ...open,
    dates: open.dates.map((day) =>
      day.date === "2027-02-14"
        ? { ...day, surcharge: { amountMinor: 2500, currency: "PLN" } }
        : day,
    ),
  } as ProductView["delivery"];
  const allFull = grid(at, {
    capacity: Array.from({ length: 14 }, (_, offset) => ({
      date: addDays("2027-02-10", offset),
      state: "full" as const,
    })),
  }) as ProductView["delivery"];

  for (const locale of ["en", "en-gb", "de", "pl"] as const) {
    it(`${locale}: no pressure pattern in the chips, the order-by line or the notice`, () => {
      const chips = picker(locale, withFee);
      const booked = picker(locale, allFull);
      // The fixture renders the states it is about: the fee, the order-by line, a full chip.
      expect(chips).toContain('data-fo-date-fee="surcharge"');
      expect(chips).toContain("data-fo-date-order-by-line");
      expect(
        withFee.dates.find((d) => d.date === "2027-02-11")?.reasonKey,
      ).toBe("delivery.reason.fullyBooked");
      expect(booked).toContain("data-fo-all-booked");
      expect(pressureMatches(textOf(chips), locale)).toStrictEqual([]);
      expect(pressureMatches(textOf(booked), locale)).toStrictEqual([]);
    });
  }

  it("the same read catches a planted remaining count", () => {
    const planted = `${picker("en", withFee)}<p>Only 3 left for this date</p>`;
    expect(pressureMatches(textOf(planted), "en")).not.toStrictEqual([]);
  });
});

describe("AC-28: no capacity number reaches the grid", () => {
  it("a date carries a state's reason, never a count", () => {
    const window = grid("2027-02-08T08:00:00Z", {
      capacity: [{ date: "2027-02-09", state: "full" }],
    });
    const keys = new Set(window.dates.flatMap((date) => Object.keys(date)));
    for (const forbidden of ["held", "remaining", "effective", "capacity"]) {
      expect(keys.has(forbidden)).toBe(false);
    }
  });
});
