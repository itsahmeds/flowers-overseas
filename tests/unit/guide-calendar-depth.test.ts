/**
 * Spec 051 AC-11, gate half (T-11; TASK-659): the occasion calendar a guide renders is deep enough
 * and dated right.
 *
 * Over `seed/data/occasion-country.json`:
 *  - every destination that has rows has exactly 18 (one per seasonal occasion);
 *  - every rule is one of the seven rule types;
 *  - every **guide-only** destination with rows (no pricing record, read from the pricing data,
 *    never a list of codes) has at least 3 observed dated occasions inside every 12-month window
 *    starting on any day of 2027 (spec 051 §2.2: "≥ 3 observed dated occasions in any 12-month
 *    window"); a movable feast can fall outside a window, so each window is counted, not the rows;
 *  - Appendix B's 2027 dates equal `occasionDate()` for every country present.
 *
 * The 21 have no rows until the content tasks write them (TASK-666 to TASK-670), so the committed
 * file meets the depth and date assertions with no guide-only country in it; Hungary's 18 rows, as
 * Appendix B lists them, are the fixture that runs both on real rows now. The 504-row total is
 * TASK-675's.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  type SeedOccasionCountry,
  SeedOccasionCountryRegistrySchema,
  occasionRuleTypes,
} from "../../seed/schema/catalogue.ts";
import { DESTINATION_PRICING } from "../../src/config/catalogue/prices.data.ts";
import { occasionDate } from "../../src/modules/geo/occasions/evaluate.ts";
import {
  APPENDIX_B_2027,
  hungaryRows,
} from "../fixtures/corridor-check/appendix-b-2027.ts";

const repoRoot = resolve(__dirname, "../..");

/** One row per (destination, seasonal occasion): `plan/10` §1.1's eighteen. */
const ROWS_PER_DESTINATION = 18;
/** Spec 051 §2.2: at least three observed dated occasions in any 12-month window. */
const MIN_DATED_IN_WINDOW = 3;
/** The year whose every day starts a window (spec 051 AC-11). */
const WINDOW_YEAR = 2027;

const committedRaw = (
  JSON.parse(
    readFileSync(resolve(repoRoot, "seed/data/occasion-country.json"), "utf8"),
  ) as { rows: unknown[] }
).rows;

const priced = new Set(
  DESTINATION_PRICING.map((destination) => destination.countryIso2),
);

function parseRows(raw: readonly unknown[]): readonly SeedOccasionCountry[] {
  return SeedOccasionCountryRegistrySchema.parse(raw);
}

function byCountry(
  rows: readonly SeedOccasionCountry[],
): ReadonlyMap<string, readonly SeedOccasionCountry[]> {
  const grouped = new Map<string, SeedOccasionCountry[]>();
  for (const row of rows) {
    grouped.set(row.countryIso2, [
      ...(grouped.get(row.countryIso2) ?? []),
      row,
    ]);
  }
  return grouped;
}

/** Destinations whose row count is not 18, as `ISO: n`. */
function rowCountFaults(rows: readonly SeedOccasionCountry[]): string[] {
  return [...byCountry(rows)]
    .filter(([, own]) => own.length !== ROWS_PER_DESTINATION)
    .map(([iso2, own]) => `${iso2}: ${String(own.length)}`);
}

/** Raw rows whose `ruleType` or `rule.kind` is outside the seven, as `ISO/key: type`. */
function ruleTypeFaults(raw: readonly unknown[]): string[] {
  const seven: readonly string[] = occasionRuleTypes;
  return raw.flatMap((row) => {
    const { countryIso2, occasionKey, ruleType, rule } = row as {
      countryIso2: string;
      occasionKey: string;
      ruleType: string;
      rule: { kind: string };
    };
    return seven.includes(ruleType) && seven.includes(rule.kind)
      ? []
      : [`${countryIso2}/${occasionKey}: ${ruleType}`];
  });
}

/** The guide-only destinations among those with rows: no pricing record. */
function guideOnlyWithRows(
  rows: readonly SeedOccasionCountry[],
): readonly string[] {
  return [...byCountry(rows).keys()].filter((iso2) => !priced.has(iso2));
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Every 2027 start day whose 12-month window `[start, same day of 2028)` holds fewer than three of
 * the country's observed dated occasions, as `ISO start: n`.
 */
function windowDepthFaults(
  iso2: string,
  rows: readonly SeedOccasionCountry[],
): string[] {
  const dated = rows.filter((row) => row.observed && row.rule.kind !== "none");
  const faults: string[] = [];
  for (
    let ms = Date.UTC(WINDOW_YEAR, 0, 1);
    ms < Date.UTC(WINDOW_YEAR + 1, 0, 1);
    ms += 86_400_000
  ) {
    const start = isoDay(ms);
    const end = `${String(WINDOW_YEAR + 1)}${start.slice(4)}`;
    const inside = dated.filter((row) =>
      [WINDOW_YEAR, WINDOW_YEAR + 1].some((year) => {
        const date = occasionDate(row.rule, year);
        return date !== null && date >= start && date < end;
      }),
    ).length;
    if (inside < MIN_DATED_IN_WINDOW) {
      faults.push(`${iso2} ${start}: ${String(inside)}`);
    }
  }
  return faults;
}

/**
 * For every country in both the rows and Appendix B: each row with a computable rule must be in
 * the table with `occasionDate(rule, 2027)`, and each table entry must be such a row.
 */
function appendixBFaults(rows: readonly SeedOccasionCountry[]): string[] {
  const faults: string[] = [];
  for (const [iso2, own] of byCountry(rows)) {
    const table = APPENDIX_B_2027[iso2];
    if (table === undefined) continue;
    const computed = new Map<string, string>(
      own.flatMap((row) => {
        const date = occasionDate(row.rule, WINDOW_YEAR);
        return date === null ? [] : [[row.occasionKey, date] as const];
      }),
    );
    for (const [key, date] of computed) {
      if (table[key] !== date) {
        faults.push(
          `${iso2} ${key}: occasionDate gives ${date}, Appendix B says ${table[key] ?? "no date"}`,
        );
      }
    }
    for (const key of Object.keys(table)) {
      if (!computed.has(key)) {
        faults.push(`${iso2} ${key}: Appendix B dates it, the rows do not`);
      }
    }
  }
  return faults;
}

describe("the committed calendar (spec 051 AC-11, T-11)", () => {
  const rows = parseRows(committedRaw);

  it("holds exactly 18 rows for every destination that has rows", () => {
    expect(byCountry(rows).size).toBeGreaterThan(0);
    expect(rowCountFaults(rows)).toStrictEqual([]);
  });

  it("uses only the seven rule types", () => {
    expect(occasionRuleTypes).toHaveLength(7);
    expect(ruleTypeFaults(committedRaw)).toStrictEqual([]);
  });

  it("gives every guide-only destination with rows three observed dated occasions in every 12-month window of 2027", () => {
    const guideOnly = guideOnlyWithRows(rows);
    // Each one is a destination Appendix B dates, so the date assertion below reaches it.
    expect(
      guideOnly.filter((iso2) => APPENDIX_B_2027[iso2] === undefined),
    ).toStrictEqual([]);
    expect(
      guideOnly.flatMap((iso2) =>
        windowDepthFaults(iso2, byCountry(rows).get(iso2) ?? []),
      ),
    ).toStrictEqual([]);
  });

  it("dates every row of a country Appendix B lists exactly as Appendix B does", () => {
    expect(appendixBFaults(rows)).toStrictEqual([]);
  });
});

describe("Hungary's Appendix B rows as a fixture: the assertions run on a guide-only calendar", () => {
  const withHungary = parseRows([...committedRaw, ...hungaryRows()]);
  const hungary = byCountry(withHungary).get("HU") ?? [];

  it("is a guide-only destination with 18 rows", () => {
    expect(guideOnlyWithRows(withHungary)).toStrictEqual(["HU"]);
    expect(hungary).toHaveLength(ROWS_PER_DESTINATION);
    expect(rowCountFaults(withHungary)).toStrictEqual([]);
  });

  it("clears the window depth on every start day of 2027 and matches Appendix B on all nine dated rows", () => {
    expect(windowDepthFaults("HU", hungary)).toStrictEqual([]);
    expect(
      hungary.filter((row) => occasionDate(row.rule, WINDOW_YEAR) !== null),
    ).toHaveLength(9);
    expect(appendixBFaults(withHungary)).toStrictEqual([]);
  });

  it("goes red with Anyák napja on the second Sunday of May", () => {
    expect(
      appendixBFaults(parseRows([...committedRaw, ...hungaryRows(2)])),
    ).toStrictEqual([
      "HU mothers_day: occasionDate gives 2027-05-09, Appendix B says 2027-05-02",
    ]);
  });

  it("goes red on the windows a movable feast leaves with only Valentine's Day and Christmas", () => {
    const thin = hungary.map((row) =>
      ["valentines", "easter", "christmas"].includes(row.occasionKey)
        ? row
        : {
            ...row,
            observed: false,
            ruleType: "none" as const,
            rule: { kind: "none" as const },
          },
    );
    // Easter falls on 28 March 2027 and 16 April 2028, so a window starting 29 March to 16 April
    // 2027 holds neither: nineteen start days with two occasions.
    const faults = windowDepthFaults("HU", thin);
    expect(faults).toHaveLength(19);
    expect(faults[0]).toBe("HU 2027-03-29: 2");
    expect(faults.at(-1)).toBe("HU 2027-04-16: 2");
  });

  it("goes red on a destination with 17 rows and on a rule type outside the seven", () => {
    expect(
      rowCountFaults(parseRows([...committedRaw, ...hungaryRows().slice(1)])),
    ).toStrictEqual(["HU: 17"]);
    expect(
      ruleTypeFaults([
        ...committedRaw,
        {
          countryIso2: "HU",
          occasionKey: "valentines",
          ruleType: "weekly",
          rule: { kind: "weekly" },
        },
      ]),
    ).toStrictEqual(["HU/valentines: weekly"]);
  });
});
