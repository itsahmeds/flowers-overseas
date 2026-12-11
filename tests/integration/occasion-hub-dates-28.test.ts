/**
 * Spec 051 AC-23, T-23 (TASK-664): the Mother's Day hub with all 28 destinations published.
 *
 * The fixture installs the committed registry with every guide published (the served-registry seam
 * of spec 012b, `installCountryRegistry()`) and hands `listingView()` the committed calendar plus
 * Appendix B's Mother's Day rows for the 21 (the `occasionCalendar` seam), because the 21's rows
 * arrive with the guide batches (TASK-666 to TASK-670). Then:
 *
 *  - the view's date table holds one observed row per destination that keeps the day (27: Bulgaria
 *    does not, Appendix B), each date equal to `occasionDate()` for that country's rule in the next
 *    12 months, and Appendix B's 2027 date;
 *  - no row of a guide-only destination carries a link (it has no country occasion page);
 *  - the rendered table groups the rows by date, one `<tbody>` per date with the date as its
 *    `<th scope="rowgroup">` printed once, sorted by date then by name in the locale's collation,
 *    and no row of the table is a link: six groups, as the `d051` board draws them.
 */
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { NextIntlClientProvider } from "next-intl";

import {
  COUNTRIES,
  installCountryRegistry,
  uninstallCountryRegistry,
} from "../../src/config/countries.ts";
import {
  type ListingView,
  listingView,
} from "../../src/modules/catalog/index.ts";
import { OccasionHubPage } from "../../src/modules/catalog/ui/OccasionHubPage.tsx";
import {
  type OccasionCalendarRow,
  committedOccasionCalendar,
  occasionDate,
} from "../../src/modules/geo/index.ts";
import { formatDate, loadMessages } from "../../src/modules/i18n/index.ts";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

const FROM = "2027-01-01";
const NOW = new Date("2027-01-01T09:00:00Z");

/** The seven priced destinations: a shop each, and a country occasion page for Mother's Day. */
const PRICED = new Set(["DE", "ES", "FR", "IT", "NL", "PL", "RO"]);

type Rule = OccasionCalendarRow["rule"];
const SECOND_SUNDAY_OF_MAY: Rule = {
  kind: "nth_weekday",
  month: 5,
  weekday: 7,
  n: 2,
};
const FIRST_SUNDAY_OF_MAY: Rule = {
  kind: "nth_weekday",
  month: 5,
  weekday: 7,
  n: 1,
};
const MOTHERING_SUNDAY: Rule = { kind: "lent_sunday", n: 4 };

/** Appendix B's Mother's Day column for the 21, as calendar rules (`null`: not observed). */
const APPENDIX_B: Readonly<Record<string, Rule | null>> = {
  AT: SECOND_SUNDAY_OF_MAY,
  BE: SECOND_SUNDAY_OF_MAY,
  BG: null,
  HR: SECOND_SUNDAY_OF_MAY,
  CY: SECOND_SUNDAY_OF_MAY,
  CZ: SECOND_SUNDAY_OF_MAY,
  DK: SECOND_SUNDAY_OF_MAY,
  EE: SECOND_SUNDAY_OF_MAY,
  FI: SECOND_SUNDAY_OF_MAY,
  GR: SECOND_SUNDAY_OF_MAY,
  HU: FIRST_SUNDAY_OF_MAY,
  IE: MOTHERING_SUNDAY,
  LV: SECOND_SUNDAY_OF_MAY,
  LT: FIRST_SUNDAY_OF_MAY,
  LU: SECOND_SUNDAY_OF_MAY,
  MT: SECOND_SUNDAY_OF_MAY,
  PT: FIRST_SUNDAY_OF_MAY,
  SK: SECOND_SUNDAY_OF_MAY,
  SI: { kind: "fixed", month: 3, day: 25 },
  SE: { kind: "last_weekday", month: 5, weekday: 7 },
  GB: MOTHERING_SUNDAY,
};

/** Appendix B's 2027 dates (the test fixture), with the seven's committed rows. */
const EXPECTED_2027: Readonly<Record<string, string>> = {
  IE: "2027-03-07",
  GB: "2027-03-07",
  SI: "2027-03-25",
  HU: "2027-05-02",
  LT: "2027-05-02",
  PT: "2027-05-02",
  RO: "2027-05-02",
  ES: "2027-05-02",
  AT: "2027-05-09",
  BE: "2027-05-09",
  HR: "2027-05-09",
  CY: "2027-05-09",
  CZ: "2027-05-09",
  DK: "2027-05-09",
  EE: "2027-05-09",
  FI: "2027-05-09",
  DE: "2027-05-09",
  GR: "2027-05-09",
  IT: "2027-05-09",
  LV: "2027-05-09",
  LU: "2027-05-09",
  MT: "2027-05-09",
  NL: "2027-05-09",
  SK: "2027-05-09",
  PL: "2027-05-26",
  FR: "2027-05-30",
  SE: "2027-05-30",
};

const CALENDAR: readonly OccasionCalendarRow[] = [
  ...committedOccasionCalendar,
  ...Object.entries(APPENDIX_B).map(([iso2, rule]): OccasionCalendarRow => ({
    occasionKey: "mothers_day",
    countryIso2: iso2,
    ruleType: rule?.kind ?? "none",
    rule: rule ?? { kind: "none" },
    observed: rule !== null,
    indexableOverride: null,
    promoStartOffsetDays: 14,
  })),
];

/** A date as the table prints it: `formatDate`'s `calendarDate` in `en`. */
function calendarDate(iso: string): string {
  return formatDate(new Date(`${iso}T12:00:00Z`), "en", "calendarDate", "UTC");
}

let view: ListingView;

beforeAll(async () => {
  installCountryRegistry(
    COUNTRIES.map((country) => ({ ...country, guidePublished: true })),
  );
  const built = await listingView(
    { locale: "en", pageType: "occasionHub", entity: "mothers-day" },
    { from: FROM, now: NOW, occasionCalendar: CALENDAR },
  );
  if (built === undefined) throw new Error("no Mother's Day hub");
  view = built;
});

afterAll(() => {
  uninstallCountryRegistry();
});

function render(page: ListingView): string {
  // The integration project compiles `.ts` only, so the tree is built with `createElement`.
  const provider = {
    locale: "en",
    messages: loadMessages("en", MESSAGE_NAMESPACES),
    timeZone: "UTC",
  } as ComponentProps<typeof NextIntlClientProvider>;
  return renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      provider,
      createElement(OccasionHubPage, { view: page }),
    ),
  );
}

describe("the Mother's Day hub with all 28 published (AC-23, T-23)", () => {
  it("holds one observed row per destination that keeps the day: 27, Bulgaria not among them", () => {
    const observed = (view.occasionDates ?? []).filter((row) => row.observed);
    expect(observed.map((row) => row.iso2).sort()).toEqual(
      Object.keys(EXPECTED_2027).sort(),
    );
    expect(observed).toHaveLength(27);
    expect(
      (view.occasionDates ?? []).find((row) => row.iso2 === "BG")?.observed,
    ).toBe(false);
  });

  it("dates each row with occasionDate() for that country's rule, Appendix B's 2027 date", () => {
    for (const row of (view.occasionDates ?? []).filter(
      (candidate) => candidate.observed,
    )) {
      const rule = CALENDAR.find(
        (candidate) =>
          candidate.occasionKey === "mothers_day" &&
          candidate.countryIso2 === row.iso2,
      )?.rule;
      expect(rule, row.iso2).toBeDefined();
      if (rule === undefined) continue;
      expect(row.date, row.iso2).toBe(occasionDate(rule, 2027));
      expect(row.date, row.iso2).toBe(EXPECTED_2027[row.iso2]);
    }
  });

  it("links no row of a guide-only destination", () => {
    const guideOnly = (view.occasionDates ?? []).filter(
      (row) => !PRICED.has(row.iso2),
    );
    expect(guideOnly).toHaveLength(21);
    for (const row of guideOnly) expect(row.href, row.iso2).toBeUndefined();
  });

  it("renders six date groups, sorted by date then name, each date printed once, no row a link", () => {
    const html = render(view);
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    const groups = [...table.matchAll(/<tbody[^>]*>(.*?)<\/tbody>/gsu)].map(
      (match) => match[1] ?? "",
    );
    const countries = (group: string): string[] =>
      [...group.matchAll(/data-fo-hub-date="([A-Z]{2})"/gu)].map(
        (match) => match[1] ?? "",
      );
    expect(groups.map(countries)).toEqual([
      ["IE", "GB"],
      ["SI"],
      ["HU", "LT", "PT", "RO", "ES"],
      [
        "AT",
        "BE",
        "HR",
        "CY",
        "CZ",
        "DK",
        "EE",
        "FI",
        "DE",
        "GR",
        "IT",
        "LV",
        "LU",
        "MT",
        "NL",
        "SK",
      ],
      ["PL"],
      ["FR", "SE"],
    ]);
    // The date is each group's one row-group header, printed once, spanning its rows.
    for (const [index, group] of groups.entries()) {
      expect(group.match(/scope="rowgroup"/gu), `group ${index}`).toHaveLength(
        1,
      );
      expect(group, `group ${index}`).toContain(
        `rowSpan="${countries(group).length}"`,
      );
    }
    expect(groups[0]).toContain('dateTime="2027-03-07"');
    expect(groups[0]).toContain(calendarDate("2027-03-07"));
    expect(groups[3]).toContain(calendarDate("2027-05-09"));
    expect(table.split(calendarDate("2027-05-09"))).toHaveLength(2);
    // Every row is text: the country pages are linked from "Where we have a page for it".
    expect(table).not.toContain("<a ");
    // The date leads: the column headers read Date, then Country.
    expect(
      [...table.matchAll(/<th[^>]*scope="col"[^>]*>([^<]*)</gu)].map(
        (match) => match[1],
      ),
    ).toEqual(["Date", "Country"]);
  });

  it("says the new heading and caption, claiming no coverage (A-orchestrator-2026-12-11a item 4)", () => {
    const html = render(view);
    expect(html).toContain("The date in each country");
    expect(html).toContain(
      "Mother&#x27;s Day in each of our destinations, computed from that country&#x27;s own rule",
    );
    expect(html).not.toContain("where we deliver");
    expect(html).not.toContain("every destination we cover");
  });
});
