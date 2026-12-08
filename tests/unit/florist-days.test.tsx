/**
 * The florist "Your days" rows, words and form, and the admin calendar's month and form (spec 024
 * §5.3; AC-29, AC-30, AC-31; TASK-498).
 *
 *  - `floristDayRows`: each date's state, booked, capacity, who set it and whether the florist
 *    may change it, over 60 days that cross the spring DST change without losing or repeating one.
 *  - The rendered list in en, pl and de: the count, the busy-day marker by occasion name, the
 *    change control named by its date, the number field's floor at what is booked; no price, no
 *    currency, no pressure words, no em or en dash in any `florist.days` string.
 *  - `dayFormOf` and `dayOutcomeOf`: what a post may say and what the florist is told.
 *  - `calendarMonthDays`, `lastDayOf` and `calendarDayInputOf`: the admin month and its editor.
 */
import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { pressureMatches } from "../../src/config/honesty.ts";
import {
  calendarMonthDays,
  lastDayOf,
} from "../../src/modules/admin/calendar.ts";
import { calendarDayInputOf } from "../../src/modules/admin/calendar-form.ts";
import {
  CalendarDayInputSchema,
  instantAt,
} from "../../src/modules/geo/index.ts";
import { formatDate, loadMessages } from "../../src/modules/i18n/index.ts";
import { floristTranslator } from "../../src/modules/partners/auth/copy.ts";
import {
  dayFormOf,
  dayOutcomeOf,
} from "../../src/modules/partners/capacity/days-form.ts";
import {
  type FloristDaysFacts,
  floristDayRows,
  rowsByMonth,
} from "../../src/modules/partners/capacity/view.ts";
import { DayList } from "../../src/modules/partners/ui/portal/DayList.tsx";
import { dayRowView } from "../../src/modules/partners/ui/portal/day-rows.tsx";

const ZONE = "Europe/Warsaw";

const FACTS: FloristDaysFacts = {
  today: "2027-02-01",
  timeZone: ZONE,
  usual: 12,
  rule: { deliveryDays: [1, 2, 3, 4, 5, 6], sundayDelivery: "peak" },
  hasCoverage: true,
  overrides: new Map([
    ["2027-02-13", { capacity: 30, setBy: "florist" as const }],
    ["2027-02-14", { capacity: 40, setBy: "florist" as const }],
    ["2027-03-08", { capacity: 35, setBy: "admin" as const }],
  ]),
  daysOff: new Set(["2027-02-15"]),
  committed: new Map([
    ["2027-02-01", 7],
    ["2027-02-14", 12],
    ["2027-03-08", 9],
  ]),
  busy: new Map([
    ["2027-02-14", "valentines"],
    ["2027-03-08", "womens_day"],
    ["2027-03-14", "valentines"],
  ]),
  closedDays: new Set(["2027-03-30"]),
  closedHolidays: new Set(["2027-03-29"]),
};

const rows = floristDayRows(FACTS);
const rowOn = (date: string) => rows.find((row) => row.date === date);

describe("floristDayRows (AC-30)", () => {
  it("lists 60 consecutive days from today, across the spring DST change", () => {
    expect(rows).toHaveLength(60);
    expect(rows[0]?.date).toBe("2027-02-01");
    expect(rows.at(-1)?.date).toBe("2027-04-01");
    expect(new Set(rows.map((row) => row.date)).size).toBe(60);
    expect(rows.map((row) => row.date).slice(54, 57)).toEqual([
      "2027-03-27",
      "2027-03-28",
      "2027-03-29",
    ]);
  });

  it("gives each kind of date its one state, count and capacity", () => {
    expect(rowOn("2027-02-01")).toEqual({
      date: "2027-02-01",
      state: "open",
      booked: 7,
      capacity: 12,
      setBy: null,
      occasionKey: null,
      editable: true,
    });
    expect(rowOn("2027-02-14")).toMatchObject({
      state: "open",
      booked: 12,
      capacity: 40,
      setBy: "florist",
      occasionKey: "valentines",
    });
    expect(rowOn("2027-03-08")).toMatchObject({ capacity: 35, setBy: "admin" });
    expect(rowOn("2027-02-15")).toMatchObject({
      state: "dayOff",
      capacity: 0,
      setBy: null,
      editable: true,
    });
    expect(rowOn("2027-02-07")).toMatchObject({
      state: "noDelivery",
      capacity: 0,
      editable: false,
    });
    expect(rowOn("2027-03-14")).toMatchObject({
      state: "notSet",
      capacity: 0,
      editable: true,
    });
    expect(rowOn("2027-03-29")).toMatchObject({
      state: "holiday",
      editable: false,
    });
    expect(rowOn("2027-03-30")).toMatchObject({
      state: "noDelivery",
      editable: false,
    });
  });

  it("groups the rows by month", () => {
    expect(
      rowsByMonth(rows).map((group) => [group.month, group.rows.length]),
    ).toEqual([
      ["2027-02", 28],
      ["2027-03", 31],
      ["2027-04", 1],
    ]);
  });
});

const LANGUAGES = ["en", "pl", "de"] as const;
const noAction = async () => ({ status: "idle" as const, message: "" });

function render(locale: (typeof LANGUAGES)[number]): string {
  const t = floristTranslator(locale);
  const catalog = createTranslator({
    locale,
    messages: loadMessages(locale, ["catalog"]),
  }) as unknown as (key: string) => string;
  return renderToStaticMarkup(
    <DayList
      title={t("florist.days.title")}
      intro={t("florist.days.intro")}
      range={t("florist.days.range")}
      months={rowsByMonth(rows).map((month) => ({
        heading: month.month,
        rows: month.rows.map((row) =>
          dayRowView(row, {
            action: noAction,
            t,
            catalog,
            locale,
            zone: ZONE,
            usual: 12,
          }),
        ),
      }))}
    />,
  );
}

describe("the Your days list (AC-29, AC-30)", () => {
  it.each([
    ["en", "12 of 40 booked", "Busy day: "],
    ["pl", "Zarezerwowane: 12 z 40", "Ruchliwy dzień: "],
    ["de", "12 von 40 gebucht", "Hochbetrieb: "],
  ] as const)(
    "%s prints the count and the busy day by name",
    (locale, count, busy) => {
      const html = render(locale);
      const valentines = createTranslator({
        locale,
        messages: loadMessages(locale, ["catalog"]),
      })("catalog.facet.occasion.valentines" as never);
      expect(html).toContain(count);
      expect(html).toContain(`${busy}${valentines}`.replaceAll("'", "&#x27;"));
    },
  );

  it("names each change control by its date and floors the number at what is booked", () => {
    const html = render("en");
    const date = formatDate(
      instantAt("2027-02-14", 720, ZONE),
      "en",
      "deliveryDate",
      ZONE,
    );
    expect(html).toContain(`<span class="sr-only">Change, ${date}</span>`);
    expect(html).toMatch(
      /<label for="day-2027-02-14-n"[^>]*>Orders you can take this day<\/label>/u,
    );
    expect(html).toMatch(/id="day-2027-02-14-n"[^>]*min="12"[^>]*max="500"/u);
    // A holiday and a day nobody delivers have no control at all.
    expect(html).not.toContain('id="day-2027-03-29-n"');
    expect(html).not.toContain('id="day-2027-02-07-n"');
  });

  it.each(LANGUAGES)(
    "%s shows no price, currency or pressure word",
    (locale) => {
      // React's form-replay script is markup, not text the florist reads.
      const text = render(locale)
        .replace(/<script[\s\S]*?<\/script>/gu, " ")
        .replace(/<[^>]+>/gu, " ");
      expect(text.match(/.{0,20}(?:zł|PLN|€|EUR|£|GBP|\$).{0,20}/u)).toBeNull();
      expect(pressureMatches(text, locale)).toEqual([]);
    },
  );

  it.each(LANGUAGES)(
    "%s has no em or en dash in any florist.days string",
    (locale) => {
      const strings = JSON.stringify(loadMessages(locale, ["florist"]));
      expect(strings).not.toMatch(/[–—]/u);
    },
  );
});

describe("the Your days form (AC-23, AC-30)", () => {
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    return dayFormOf(data);
  };

  it("reads each intent and refuses anything else", () => {
    expect(form({ intent: "set", date: "2027-02-14", capacity: "40" })).toEqual(
      {
        intent: "set",
        date: "2027-02-14",
        capacity: 40,
      },
    );
    expect(form({ intent: "default", capacity: "15" })).toEqual({
      intent: "default",
      capacity: 15,
    });
    expect(
      form({ intent: "set", date: "2027-02-14", capacity: "4.5" }),
    ).toBeNull();
    expect(form({ intent: "off", date: "14 Feb" })).toBeNull();
    expect(form({ intent: "drop", date: "2027-02-14" })).toBeNull();
  });

  it("turns each refusal into the florist's outcome", () => {
    const set = { intent: "set", date: "2027-02-14", capacity: 10 } as const;
    expect(
      dayOutcomeOf(set, {
        ok: false,
        reason: "CAPACITY_BELOW_COMMITTED",
        committed: 12,
      }),
    ).toEqual({ kind: "belowCommitted", committed: 12 });
    expect(
      dayOutcomeOf(
        { intent: "default", capacity: 1 },
        { ok: false, reason: "CAPACITY_BELOW_COMMITTED", committed: 3 },
      ),
    ).toEqual({ kind: "usualBelowCommitted", committed: 3 });
    expect(
      dayOutcomeOf(
        { intent: "off", date: "2027-02-12" },
        { ok: false, reason: "DAY_OFF_HAS_ORDERS", committed: 12 },
      ),
    ).toEqual({ kind: "dayOffHasOrders" });
    expect(dayOutcomeOf(set, { ok: false, reason: "forbidden" })).toEqual({
      kind: "error",
    });
    expect(dayOutcomeOf(set, { ok: true, affectedAssignmentIds: [] })).toEqual({
      kind: "saved",
    });
  });

  it("says the refusal with the count in each language", () => {
    expect(
      floristTranslator("en")("florist.days.refused.belowCommitted", {
        committed: 12,
      }),
    ).toBe(
      "You already have 12 orders for this day, so the number cannot be lower than 12.",
    );
    expect(
      floristTranslator("pl")("florist.days.refused.belowCommitted", {
        committed: 3,
      }),
    ).toBe(
      "Masz już 3 zamówienia na ten dzień, więc liczba nie może być niższa niż 3.",
    );
  });
});

describe("the admin calendar month (AC-31)", () => {
  const capacity = (date: string, state: "open" | "full" | "noFlorists") => ({
    date,
    floristCapacity: state === "noFlorists" ? 0 : 37,
    orderCap: null,
    effective: state === "noFlorists" ? 0 : 37,
    held: state === "full" ? 37 : 3,
    remaining: state === "full" ? 0 : state === "noFlorists" ? 0 : 34,
    state,
  });
  const peak = {
    id: "0b5f8a52-3d1e-4c7a-9f60-2a1d6e8b4c11",
    kind: "peak" as const,
    occasionKey: "valentines",
    surchargeMinor: 2500,
    orderBy: { daysBefore: 2, localTime: "18:00" },
    orderCap: 120,
    note: null,
  };
  const month = (counted: boolean) =>
    calendarMonthDays({
      month: "2027-02",
      rule: { deliveryDays: [1, 2, 3, 4, 5, 6], sundayDelivery: "peak" },
      rows: new Map([["2027-02-14", peak]]),
      closedHolidays: new Set(),
      capacity: counted
        ? new Map([
            ["2027-02-13", capacity("2027-02-13", "full")],
            ["2027-02-14", capacity("2027-02-14", "open")],
            ["2027-02-15", capacity("2027-02-15", "noFlorists")],
            ["2027-02-07", capacity("2027-02-07", "noFlorists")],
          ])
        : null,
    });

  it("gives each date its one state, the peak Sunday open", () => {
    const days = month(true);
    expect(days).toHaveLength(28);
    const state = (date: string) =>
      days.find((day) => day.date === date)?.state;
    expect(state("2027-02-13")).toBe("full");
    expect(state("2027-02-14")).toBe("open");
    expect(state("2027-02-15")).toBe("noFlorists");
    expect(state("2027-02-07")).toBe("notDeliveryDay");
    expect(days.find((day) => day.date === "2027-02-14")?.kind).toBe("peak");
  });

  it("leaves capacity and state blank where capacity is not counted, the row kept", () => {
    const days = month(false);
    expect(
      days.every((day) => day.capacity === null && day.state === null),
    ).toBe(true);
    expect(days.find((day) => day.date === "2027-02-14")?.row).toEqual(peak);
  });

  it("knows each month's last day", () => {
    expect(lastDayOf("2027-02")).toBe("2027-02-28");
    expect(lastDayOf("2028-02")).toBe("2028-02-29");
    expect(lastDayOf("2027-12")).toBe("2027-12-31");
  });

  const editor = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({
      iso2: "PL",
      date: "2027-02-14",
      currency: "PLN",
      ...fields,
    })) {
      data.set(key, value);
    }
    return calendarDayInputOf(data);
  };

  it("reads the editor into the command's input, amounts in minor units", () => {
    expect(
      editor({
        kind: "peak",
        occasionKey: "valentines",
        surcharge: "25.00",
        orderByDays: "2",
        orderByTime: "18:00",
        orderCap: "120",
      }),
    ).toEqual({
      countryIso: "PL",
      date: "2027-02-14",
      kind: "peak",
      occasionKey: "valentines",
      surcharge: { amountMinor: 2500 },
      orderBy: { daysBefore: 2, localTime: "18:00" },
      orderCap: 120,
    });
  });

  it("drops a closed day's peak fields and refuses a malformed amount", () => {
    expect(
      editor({ kind: "closed", surcharge: "25.00", orderCap: "3" }),
    ).toEqual({ countryIso: "PL", date: "2027-02-14", kind: "closed" });
    const bad = editor({
      kind: "peak",
      surcharge: "25.5.0",
      orderByDays: "15",
    });
    expect(CalendarDayInputSchema.safeParse(bad).success).toBe(false);
    expect(
      Number.isNaN((bad["surcharge"] as { amountMinor: number }).amountMinor),
    ).toBe(true);
  });
});
