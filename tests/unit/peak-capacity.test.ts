/**
 * Spec 024's pure rules (§10 T-06, T-07, T-12, T-16, T-17's arithmetic, T-22's filter, T-32;
 * AC-6, AC-7, AC-12, AC-16, AC-17, AC-22, AC-32; TASK-496).
 *
 * The one surcharge of a date, a florist's capacity on a date, a destination's capacity from its
 * florists, the routing filter on per-date capacity, the surcharge's VAT at the product line's
 * rate, and the two source scans: no country, date or money literal and no buyer-keyed parameter
 * in the modules this spec adds.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import calendarDaysFile from "../../seed/data/calendar-days.json" with { type: "json" };
import holidaysFile from "../../seed/data/holidays.json" with { type: "json" };
import occasionCountryFile from "../../seed/data/occasion-country.json" with { type: "json" };
import { SeedOccasionCountrySchema } from "../../seed/schema/catalogue.ts";
import { cacheTagsFor } from "../../src/modules/catalog/cache.ts";
import { vatBreakdown } from "../../src/modules/catalog/index.ts";
import {
  calendarDayOn,
  dateSurchargeOn,
} from "../../src/modules/catalog/pricing/date-surcharge.ts";
import { toMinor } from "../../src/modules/catalog/pricing/money.ts";
import { resolvePrice } from "../../src/modules/catalog/pricing/resolve.ts";
import { SurchargeSchema } from "../../src/modules/catalog/schemas.ts";
import type { Surcharge } from "../../src/modules/catalog/types.ts";
import {
  type CountryCalendarDay,
  dayCapacityFrom,
} from "../../src/modules/geo/index.ts";
import { withCalendarDayProvider } from "../../src/modules/geo/calendar-days/provider.ts";
import {
  peakSuggestions,
  writableSuggestions,
} from "../../src/modules/geo/calendar-days/suggest.ts";
import { calendarDayTags } from "../../src/modules/geo/db/calendar-commands.ts";
import {
  type RoutingOrder,
  type RoutingPartner,
  eligibleCandidates,
} from "../../src/modules/orders/routing/candidates.ts";
import {
  floristCapacityOn,
  regularDeliveryDay,
} from "../../src/modules/partners/index.ts";

const SUNDAY = "2027-02-14";
const MONDAY = "2027-03-08";

const sunday1800: Surcharge = SurchargeSchema.parse({
  kind: "sunday",
  amountMinor: 1800,
  currency: "PLN",
  appliesFrom: SUNDAY,
  appliesTo: SUNDAY,
  labelKey: "catalog.surcharge.sunday",
});

function peakDay(
  date: string,
  surchargeMinor: number | null,
): CountryCalendarDay {
  return {
    id: `fixture:${date}`,
    countryIso2: "PL",
    date,
    kind: "peak",
    occasionKey: "valentines",
    surchargeMinor,
    currency: surchargeMinor === null ? null : "PLN",
    orderBy: null,
    orderCap: null,
  };
}

/* -------------------------------------------------------------------------- */
/* AC-7, T-07: one date surcharge per date.                                    */
/* -------------------------------------------------------------------------- */

describe("dateSurchargeOn: one surcharge per date (AC-7, §13 Q3)", () => {
  it.each([
    [
      "a peak row with 2500 on a Sunday with an 1800 Sunday row",
      sunday1800,
      peakDay(SUNDAY, 2500),
      ["peak_day", 2500],
    ],
    ["a non-peak Sunday", sunday1800, undefined, ["sunday", 1800]],
    ["a peak weekday", undefined, peakDay(MONDAY, 2500), ["peak_day", 2500]],
    [
      "a peak row without a surcharge on a Sunday",
      sunday1800,
      peakDay(SUNDAY, null),
      ["sunday", 1800],
    ],
  ] as const)("%s", (_name, sunday, calendarDay, [kind, amount]) => {
    const surcharge = dateSurchargeOn({ sunday, calendarDay });
    expect([surcharge?.kind, surcharge?.amountMinor]).toEqual([kind, amount]);
  });

  it("is nothing on a plain weekday", () => {
    expect(
      dateSurchargeOn({ sunday: undefined, calendarDay: undefined }),
    ).toBeUndefined();
  });

  it("finds the calendar day of the country and date only", () => {
    const days = [peakDay(SUNDAY, 2500)];
    expect(calendarDayOn(days, "PL", SUNDAY)?.id).toBe(`fixture:${SUNDAY}`);
    expect(calendarDayOn(days, "DE", SUNDAY)).toBeUndefined();
    expect(calendarDayOn(days, "PL", MONDAY)).toBeUndefined();
  });

  it("puts a peak row's surcharge on a product that has no row of its own, whatever its age", async () => {
    // FO-BQ-002 stands for "a product created after the row": the calendar row names no product,
    // so the amount reaches every product of the country with nothing added for it.
    const day = { ...peakDay("2027-05-26", 2500), occasionKey: null };
    const [plain, peak] = await withCalendarDayProvider(
      { activeDays: () => Promise.resolve([day]) },
      () =>
        Promise.all(
          ["2027-05-25", "2027-05-26"].map((deliveryDate) =>
            resolvePrice({
              productId: "FO-BQ-002",
              tierKey: "stems_15",
              countryIso: "PL",
              deliveryDate,
            }),
          ),
        ),
    );
    expect((peak?.amountMinor ?? 0) - (plain?.amountMinor ?? 0)).toBe(2500);
    expect(peak?.surcharges.map((surcharge) => surcharge.kind)).toEqual([
      "peak_day",
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* AC-12, T-12: the surcharge is taxed at the product line's rate.             */
/* -------------------------------------------------------------------------- */

describe("the peak surcharge's VAT (AC-12)", () => {
  it.each([
    ["PL", "2027-03-08", 800],
    ["DE", "2027-02-14", 700],
  ] as const)(
    "%s: the price on a peak day carries the product line's rate and splits exactly",
    async (countryIso, deliveryDate, rateBp) => {
      const price = await resolvePrice({
        productId: "FO-BQ-001",
        tierKey: "stems_11",
        countryIso,
        deliveryDate,
      });
      const [split, ...others] = vatBreakdown([
        {
          rateBp: price.vatRateBp,
          grossMinor: price.amountMinor,
          currency: price.currency,
        },
      ]);
      expect(price.vatRateBp).toBe(rateBp);
      expect(others).toEqual([]);
      expect(split?.rateBp).toBe(rateBp);
      expect((split?.netMinor ?? 0) + (split?.vatMinor ?? 0)).toBe(
        price.amountMinor,
      );
    },
  );

  it("splits a tier line and a surcharge line at one rate to exactly their sum, over many integers", () => {
    // A deterministic walk over integer pairs (no float anywhere: `fo/no-float-money`).
    let seed = 7;
    const next = (bound: number): number => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % bound;
    };
    for (const rateBp of [800, 700]) {
      for (let run = 0; run < 500; run += 1) {
        const tier = 1 + next(500_000);
        const surcharge = next(10_000);
        const splits = vatBreakdown([
          { rateBp, grossMinor: toMinor(tier), currency: "PLN" },
          { rateBp, grossMinor: toMinor(surcharge), currency: "PLN" },
        ]);
        expect(splits).toHaveLength(1);
        const [split] = splits;
        expect((split?.netMinor ?? 0) + (split?.vatMinor ?? 0)).toBe(
          tier + surcharge,
        );
      }
    }
  });
});

/* -------------------------------------------------------------------------- */
/* AC-16, T-16: a florist's capacity on a date.                                 */
/* -------------------------------------------------------------------------- */

describe("floristCapacityOn (AC-16)", () => {
  const poland = {
    deliveryDays: [1, 2, 3, 4, 5, 6],
    sundayDelivery: "peak",
  } as const;

  it.each([
    ["a day off", { override: null, dayOff: true, date: MONDAY }, 0],
    ["an override of 40", { override: 40, dayOff: false, date: SUNDAY }, 40],
    ["an override of 0", { override: 0, dayOff: false, date: MONDAY }, 0],
    ["a regular weekday", { override: null, dayOff: false, date: MONDAY }, 15],
    [
      "a Sunday opened only by a peak row",
      { override: null, dayOff: false, date: SUNDAY },
      0,
    ],
  ] as const)("%s", (_name, { override, dayOff, date }, expected) => {
    expect(
      floristCapacityOn({
        defaultCapacity: 15,
        override,
        dayOff,
        regularDay: regularDeliveryDay(poland, date),
      }),
    ).toBe(expected);
  });

  it("treats a Sunday as regular only where Sunday delivery is always", () => {
    const always = {
      deliveryDays: [1, 2, 3, 4, 5, 6, 7],
      sundayDelivery: "always",
    } as const;
    expect(regularDeliveryDay(always, SUNDAY)).toBe(true);
    expect(
      regularDeliveryDay({ ...always, sundayDelivery: "peak" }, SUNDAY),
    ).toBe(false);
  });
});

/* -------------------------------------------------------------------------- */
/* AC-17's arithmetic (the query is T-17's, in tests/integration).             */
/* -------------------------------------------------------------------------- */

describe("dayCapacityFrom (AC-17)", () => {
  it("caps the florists' sum at the order cap and counts what is left", () => {
    expect(
      dayCapacityFrom({
        date: SUNDAY,
        floristCapacities: [40, 0, 0],
        orderCap: 35,
        held: 34,
      }),
    ).toEqual({
      date: SUNDAY,
      floristCapacity: 40,
      orderCap: 35,
      effective: 35,
      held: 34,
      remaining: 1,
      state: "open",
    });
  });

  it("is full at remaining 0, and noFlorists when nobody works the date", () => {
    expect(
      dayCapacityFrom({
        date: SUNDAY,
        floristCapacities: [40],
        orderCap: 35,
        held: 36,
      }).state,
    ).toBe("full");
    expect(
      dayCapacityFrom({
        date: SUNDAY,
        floristCapacities: [0, 0],
        orderCap: null,
        held: 0,
      }).state,
    ).toBe("noFlorists");
  });
});

/* -------------------------------------------------------------------------- */
/* AC-22's filter: routing on per-date capacity.                               */
/* -------------------------------------------------------------------------- */

describe("eligibleCandidates on the florist's capacity for the date (AC-22)", () => {
  const order: RoutingOrder = {
    mode: "live",
    postcodeZoneId: null,
    cityId: "city-1",
    deliveryDate: SUNDAY,
    lines: [{ kind: "product", productId: "p-1", tierKey: null, qty: 1 }],
    offeredPartnerIds: [],
  };
  const florist = (overrides: Partial<RoutingPartner>): RoutingPartner => ({
    partnerId: "florist",
    status: "active",
    capacityOnDate: 15,
    coverage: [
      { cityId: "city-1", postcodeZoneId: null, capacityPerDay: null },
    ],
    catalog: [
      { productId: "p-1", tierKey: null, canFulfil: true, payoutMinor: 9000 },
    ],
    payoutCurrency: "PLN",
    blackoutDates: [],
    loadOnDate: 0,
    memberCount: 1,
    ratingBp: null,
    acceptanceRateBp: null,
    offers90d: 0,
    lastOfferedAt: null,
    ...overrides,
  });
  const signIn = { signInStatuses: ["active"] } as const;
  const capacityOf = (override: number | null): number =>
    floristCapacityOn({
      defaultCapacity: 15,
      override,
      dayOff: false,
      regularDay: true,
    });

  it("offers the 16th order of the day to a florist with default 15 and an override of 40", () => {
    const result = eligibleCandidates(
      order,
      [florist({ capacityOnDate: capacityOf(40), loadOnDate: 15 })],
      signIn,
    );
    expect(result.candidates.map((c) => c.partnerId)).toEqual(["florist"]);
  });

  it("excludes the florist once its capacity for the date is reached", () => {
    const result = eligibleCandidates(
      order,
      [florist({ capacityOnDate: capacityOf(40), loadOnDate: 40 })],
      signIn,
    );
    expect(result.excluded).toEqual([
      { partnerId: "florist", rule: "capacity" },
    ]);
  });

  it("still caps by the area's own capacity", () => {
    const result = eligibleCandidates(
      order,
      [
        florist({
          capacityOnDate: capacityOf(40),
          loadOnDate: 20,
          coverage: [
            { cityId: "city-1", postcodeZoneId: null, capacityPerDay: 20 },
          ],
        }),
      ],
      signIn,
    );
    expect(result.excluded).toEqual([
      { partnerId: "florist", rule: "capacity" },
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* AC-5, T-05: peak suggestions over the seed.                                  */
/* -------------------------------------------------------------------------- */

describe("peakSuggestions over the seed (AC-5)", () => {
  // The seed's PL calendar, with All Saints (on a closed holiday) and name day (the `none` rule)
  // also marked as peaks, so both edges are in the fixture.
  const occasions = occasionCountryFile.rows
    .map((raw) => SeedOccasionCountrySchema.parse(raw))
    .filter((row) => row.countryIso2 === "PL")
    .map((row) => ({
      occasionKey: row.occasionKey,
      rule: row.rule,
      observed: row.observed,
      peak:
        row.peak ||
        row.occasionKey === "all_saints" ||
        row.occasionKey === "name_day",
    }));
  const closedHolidays = new Set(
    holidaysFile.rows
      .filter((row) => row.iso2 === "PL" && row.closed)
      .map((row) => row.date),
  );
  const activeDates = new Set(
    calendarDaysFile.rows
      .filter((row) => row.countryIso2 === "PL")
      .map((row) => row.date),
  );

  it("suggests one date per peak, observed occasion for 2027, with its status", () => {
    expect(
      peakSuggestions({ year: 2027, occasions, activeDates, closedHolidays }),
    ).toEqual([
      { occasionKey: "valentines", date: "2027-02-14", status: "exists" },
      { occasionKey: "womens_day", date: "2027-03-08", status: "exists" },
      { occasionKey: "mothers_day", date: "2027-05-26", status: "exists" },
      {
        occasionKey: "all_saints",
        date: "2027-11-01",
        status: "closedHoliday",
      },
    ]);
  });

  it("never offers a closed holiday or an existing date for writing", () => {
    const suggestions = peakSuggestions({
      year: 2028,
      occasions,
      activeDates,
      closedHolidays,
    });
    expect(
      writableSuggestions(
        suggestions,
        suggestions.map((s) => s.date),
      ).map((s) => s.date),
    ).toEqual(["2028-02-14", "2028-03-08", "2028-05-26"]);
  });
});

describe("the cache tags of a calendar edit", () => {
  it("are the destination's delivery tag and spec 005's catalog tag, spelled as cacheTagsFor spells it", () => {
    expect(calendarDayTags("PL")).toEqual([
      "delivery:PL",
      ...cacheTagsFor({ kind: "catalog", countryIso: "PL" }),
    ]);
  });
});

/* -------------------------------------------------------------------------- */
/* AC-6, AC-32, T-06, T-32: source scans.                                      */
/* -------------------------------------------------------------------------- */

const SCANNED = [
  "src/modules/geo/calendar-days",
  "src/modules/geo/delivery/capacity.ts",
  "src/modules/geo/db/calendar-days.ts",
  "src/modules/geo/db/capacity.ts",
  "src/modules/geo/db/calendar-commands.ts",
  "src/modules/partners/capacity",
  "src/modules/catalog/pricing/date-surcharge.ts",
];

function files(path: string): string[] {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((entry) => files(join(path, entry)));
}

/** The source with comments removed: a rule about code, not prose. */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .replace(/^\s*\/\/.*$/gmu, "");
}

describe("no code per country (AC-6, T-06)", () => {
  const sources = SCANNED.flatMap(files);

  it("scans the modules spec 024 adds", () => {
    // TASK-498 added `partners/capacity/{days-form,read,view}.ts`.
    expect(sources).toHaveLength(13);
  });

  it.each(sources)(
    "%s has no ISO country, calendar date or money literal",
    (path) => {
      const text = code(path);
      expect(text).not.toMatch(/["'`](?:PL|DE|GB|UK|FR|IT|ES|NL|RO)["'`]/u);
      expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/u);
      expect(text).not.toMatch(/["'`](?:PLN|EUR|GBP|RON)["'`]/u);
      expect(text).not.toMatch(/\b(?:surcharge|amount|price)\w*\s*[:=]\s*\d/iu);
    },
  );
});

describe("no buyer-keyed parameter (AC-32, T-32)", () => {
  it.each(SCANNED.flatMap(files))(
    "%s takes no buyer, ip, geo or visitor input",
    (path) => {
      const signatures = [
        ...code(path).matchAll(
          /export (?:async )?function \w+\s*\(([\s\S]*?)\)\s*:/gu,
        ),
      ].map((match) => match[1] ?? "");
      for (const signature of signatures) {
        expect(signature).not.toMatch(/buyer|\bip\b|geo|visitor/iu);
      }
    },
  );
});
