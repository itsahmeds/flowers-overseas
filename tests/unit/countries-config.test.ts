/**
 * `src/config/countries.ts` (spec 004 §2 "Everything data-gated is config", §5.1, §13 Q12;
 * TASK-047).
 *
 * Three things are pinned here because a later spec reads them rather than restating them:
 *
 *  1. **the destination set** — the seven of spec 004 §13 Q12, in the order the founder-approved
 *     destinations grid draws them, with PL as the one `live` row;
 *  2. **the projection's column list against spec 002 §5.1 itself** — the test parses the
 *     `country(...)` definition out of `specs/002-schema-v1.md` and requires every column
 *     `toCountryRow()` emits to exist there, so TASK-015's migration and TASK-026's seed cannot
 *     drift from this config in either direction (spec 004 §5.1's contract);
 *  3. **the refusals** — a corridor page published for a country that is neither live nor
 *     guide-published, a city list on a country we do not deliver to, a mismatched name key, a
 *     duplicate slug inside one locale. Each is a way the layout could claim something untrue or
 *     link to a non-200 URL (spec 004 AC-14, `plan/10` §3).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  COUNTRIES,
  COUNTRY_CODES,
  COUNTRY_ROW_COLUMNS,
  CountryConfigSchema,
  CountryRegistrySchema,
  countryConfig,
  countrySlug,
  countryRegions,
  countryStatuses,
  anyDeliveryDatesOpen,
  countriesInRegion,
  deliveryDatesOpen,
  hasCompleteOperations,
  regionHeadingKey,
  isCorridorPagePublished,
  isCountryIso2,
  isGuidePublished,
  toCountryRow,
} from "../../src/config/countries.ts";
import { launchLocales } from "../../src/config/locales.ts";
import { destinationStateKey } from "../../src/modules/geo/destination-state.ts";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";

/** Spec 004 §13 Q12 / `plan/13` A7, in the canvas's grid order. */
const CANVAS_DESTINATIONS = ["PL", "DE", "FR", "ES", "IT", "RO", "NL"] as const;

/** Spec 051 AC-1: the 21 new destinations, in the spec's order. */
const SPEC_051_DESTINATIONS = [
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "GR",
  "HU",
  "IE",
  "LV",
  "LT",
  "LU",
  "MT",
  "PT",
  "SK",
  "SI",
  "SE",
  "GB",
] as const;

/** Spec 051 Appendix C's slugs, transcribed: binding data (AC-1). */
const APPENDIX_C_SLUGS: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  AT: { en: "austria", "en-gb": "austria", de: "oesterreich", pl: "austria" },
  BE: { en: "belgium", "en-gb": "belgium", de: "belgien", pl: "belgia" },
  BG: { en: "bulgaria", "en-gb": "bulgaria", de: "bulgarien", pl: "bulgaria" },
  HR: { en: "croatia", "en-gb": "croatia", de: "kroatien", pl: "chorwacja" },
  CY: { en: "cyprus", "en-gb": "cyprus", de: "zypern", pl: "cypr" },
  CZ: {
    en: "czech-republic",
    "en-gb": "czech-republic",
    de: "tschechien",
    pl: "czechy",
  },
  DK: { en: "denmark", "en-gb": "denmark", de: "daenemark", pl: "dania" },
  EE: { en: "estonia", "en-gb": "estonia", de: "estland", pl: "estonia" },
  FI: { en: "finland", "en-gb": "finland", de: "finnland", pl: "finlandia" },
  GR: { en: "greece", "en-gb": "greece", de: "griechenland", pl: "grecja" },
  HU: { en: "hungary", "en-gb": "hungary", de: "ungarn", pl: "wegry" },
  IE: { en: "ireland", "en-gb": "ireland", de: "irland", pl: "irlandia" },
  LV: { en: "latvia", "en-gb": "latvia", de: "lettland", pl: "lotwa" },
  LT: { en: "lithuania", "en-gb": "lithuania", de: "litauen", pl: "litwa" },
  LU: {
    en: "luxembourg",
    "en-gb": "luxembourg",
    de: "luxemburg",
    pl: "luksemburg",
  },
  MT: { en: "malta", "en-gb": "malta", de: "malta", pl: "malta" },
  PT: { en: "portugal", "en-gb": "portugal", de: "portugal", pl: "portugalia" },
  SK: { en: "slovakia", "en-gb": "slovakia", de: "slowakei", pl: "slowacja" },
  SI: { en: "slovenia", "en-gb": "slovenia", de: "slowenien", pl: "slowenia" },
  SE: { en: "sweden", "en-gb": "sweden", de: "schweden", pl: "szwecja" },
  GB: {
    en: "united-kingdom",
    "en-gb": "united-kingdom",
    de: "grossbritannien",
    pl: "wielka-brytania",
  },
};

/** Spec 051 §2.6, transcribed (AC-1). */
const SECTION_2_6_REGIONS: Readonly<Record<string, readonly string[]>> = {
  westernEurope: ["AT", "BE", "FR", "DE", "LU", "NL"],
  northernEurope: ["DK", "EE", "FI", "IE", "LV", "LT", "SE", "GB"],
  southernEurope: ["CY", "HR", "GR", "IT", "MT", "PT", "SI", "ES"],
  centralEasternEurope: ["BG", "CZ", "HU", "PL", "RO", "SK"],
};

const valid = {
  iso2: "PT",
  status: "demo",
  region: "southernEurope",
  nameKey: "destinations.pt.name",
  inKey: "destinations.pt.in",
  slugs: Object.fromEntries(launchLocales.map((code) => [code, "portugal"])),
  sortWeight: 0,
  corridorPagePublished: false,
  guidePublished: false,
};

describe("src/config/countries.ts", () => {
  it("holds the seven Phase 0 destinations and spec 051's 21, 28 in all (AC-1)", () => {
    expect([...COUNTRY_CODES]).toEqual([
      ...CANVAS_DESTINATIONS,
      ...SPEC_051_DESTINATIONS,
    ]);
    expect(COUNTRIES).toHaveLength(28);
    // The committed registry is the one the schema parses (refinements included).
    expect(CountryRegistrySchema.safeParse(COUNTRIES).success).toBe(true);
  });

  it("delivers to Poland and treats the other six as guide + not-delivering", () => {
    expect(countryConfig("PL").status).toBe("live");
    for (const iso2 of CANVAS_DESTINATIONS.filter((code) => code !== "PL")) {
      expect(countryConfig(iso2).status, iso2).toBe("demo");
    }
  });

  it("adds each of the 21 as a demo destination with no cities, no operations and an unpublished guide (AC-1)", () => {
    for (const iso2 of SPEC_051_DESTINATIONS) {
      const country = countryConfig(iso2);
      expect(country.status, iso2).toBe("demo");
      expect(country.citiesKey, iso2).toBeUndefined();
      expect(country.operations, iso2).toBeUndefined();
      expect(country.guidePublished, iso2).toBe(false);
      expect(country.corridorPagePublished, iso2).toBe(false);
      expect(country.sortWeight, iso2).toBe(0);
      expect(country.nameKey, iso2).toBe(
        `destinations.${iso2.toLowerCase()}.name`,
      );
      expect(country.inKey, iso2).toBe(`destinations.${iso2.toLowerCase()}.in`);
    }
  });

  it("gives each of the 21 exactly Appendix C's four slugs (AC-1)", () => {
    for (const iso2 of SPEC_051_DESTINATIONS) {
      expect(countryConfig(iso2).slugs, iso2).toStrictEqual(
        APPENDIX_C_SLUGS[iso2],
      );
    }
  });

  it("refuses a registry where two destinations share a Polish slug (AC-1)", () => {
    const twins = COUNTRIES.map((country) =>
      country.iso2 === "SK"
        ? { ...country, slugs: { ...country.slugs, pl: "slowenia" } }
        : country,
    );
    const result = CountryRegistrySchema.safeParse(twins);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toStrictEqual([
        "slug `slowenia` is already used by `SK` in locale `pl`",
      ]);
    }
  });

  it("restates spec 002 §5.1's `country.status` enum verbatim", () => {
    expect([...countryStatuses]).toEqual(["demo", "live", "disabled"]);
  });

  it("publishes every guide and every corridor page of the seven (spec 007 AC-7, AC-20)", () => {
    for (const country of COUNTRIES.filter((c) =>
      (CANVAS_DESTINATIONS as readonly string[]).includes(c.iso2),
    )) {
      // TASK-091 flipped `guidePublished` on all seven: the `en` and `en-gb` guides are authored
      // and parsed, and this flag *is* `plan/02` §5.1's existence rule, so the corridor URLs
      // exist because of it (spec 007 AC-5, AC-7).
      expect(isGuidePublished(country.iso2), country.iso2).toBe(true);
      // TASK-092 flipped `corridorPagePublished`: the registry half of "this destination may be
      // linked". A link is still rendered only where the `site-links.ts` corridor id is published
      // **and** the page exists in that locale, which is why `/de` and `/pl` stay text.
      expect(isCorridorPagePublished(country.iso2), country.iso2).toBe(true);
    }
  });

  it("groups every destination into spec 051 §2.6's four regions, in that order (AC-1)", () => {
    expect([...countryRegions]).toEqual([
      "westernEurope",
      "northernEurope",
      "southernEurope",
      "centralEasternEurope",
    ]);
    for (const region of countryRegions) {
      expect(
        countriesInRegion(region)
          .map((c) => c.iso2)
          .sort(),
        region,
      ).toEqual([...(SECTION_2_6_REGIONS[region] ?? [])].sort());
    }
    // Every destination is in exactly one group: the hub can neither drop nor double-count one.
    expect(
      countryRegions.flatMap((region) => countriesInRegion(region)).length,
    ).toBe(COUNTRIES.length);
    // The heading is a message key, never a literal (§7).
    expect(countryRegions.map(regionHeadingKey)).toEqual([
      "destinationsHub.region.westernEurope",
      "destinationsHub.region.northernEurope",
      "destinationsHub.region.southernEurope",
      "destinationsHub.region.centralEasternEurope",
    ]);
  });

  it("refuses a destination with no region, or with a region the hub does not draw", () => {
    const noRegion = Object.fromEntries(
      Object.entries(valid).filter(([field]) => field !== "region"),
    );
    expect(CountryConfigSchema.safeParse(noRegion).success).toBe(false);
    expect(
      CountryConfigSchema.safeParse({ ...valid, region: "oceania" }).success,
    ).toBe(false);
  });

  it("carries one slug per launch locale, unique inside each locale", () => {
    for (const country of COUNTRIES) {
      expect(Object.keys(country.slugs).sort(), country.iso2).toEqual(
        [...launchLocales].sort(),
      );
    }
    for (const locale of launchLocales) {
      const slugs = COUNTRIES.map((country) =>
        countrySlug(country.iso2, locale),
      );
      expect(new Set(slugs).size, locale).toBe(slugs.length);
    }
    // `plan/02` §4.2's worked examples, verbatim.
    expect(countrySlug("PL", "en")).toBe("poland");
    expect(countrySlug("PL", "de")).toBe("polen");
    expect(countrySlug("PL", "pl")).toBe("polska");
  });

  it("names every country through a `destinations.*` message key, never a literal", () => {
    for (const country of COUNTRIES) {
      expect(country.nameKey, country.iso2).toBe(
        `destinations.${country.iso2.toLowerCase()}.name`,
      );
    }
    expect(countryConfig("PL").citiesKey).toBe("destinations.pl.cities");
  });

  it("claims delivery in the state word only where delivery dates are open, not on status (PR 174 item 6)", async () => {
    // Today: Poland is `live` in the registry, but no florist is signed, so nobody can order.
    expect(countryConfig("PL").status).toBe("live");
    expect(deliveryDatesOpen("PL")).toBe(false);
    for (const country of COUNTRIES) {
      // Spec 051 A-orchestrator-2026-12-11a item 1: a destination with no pricing record says
      // "Waiting list open"; the priced seven keep "Ordering opens soon".
      expect(destinationStateKey(country), country.iso2).toBe(
        (SPEC_051_DESTINATIONS as readonly string[]).includes(country.iso2)
          ? "destinations.state.waitingList"
          : "destinations.state.guideNotDelivering",
      );
    }
    // The day a florist is signed, the same predicate opens Poland's dates and its claim.
    await withActivePartnersProvider({ hasActivePartners: () => true }, () => {
      expect(destinationStateKey(countryConfig("PL"))).toBe(
        "destinations.state.deliveringNow",
      );
      expect(destinationStateKey(countryConfig("DE"))).toBe(
        "destinations.state.guideNotDelivering",
      );
    });
  });

  it("looks a destination up by code and rejects an unknown one", () => {
    expect(isCountryIso2("PL")).toBe(true);
    expect(isCountryIso2("XX")).toBe(false);
    // @ts-expect-error — an unknown code is a type error as well as a runtime throw.
    expect(() => countryConfig("XX")).toThrow(/XX/);
  });

  it("rejects a malformed row: code shape, unknown status, missing slug, stray field", () => {
    for (const [field, patch] of [
      ["iso2", { iso2: "pl" }],
      ["iso2", { iso2: "POL" }],
      ["status", { status: "coming-soon" }],
      ["nameKey", { nameKey: "countries.pt.name" }],
      ["slugs", { slugs: { en: "portugal" } }],
      ["slugs", { slugs: { ...valid.slugs, en: "Portugal" } }],
    ] as const) {
      const result = CountryConfigSchema.safeParse({ ...valid, ...patch });
      expect(result.success, JSON.stringify(patch)).toBe(false);
      if (!result.success) {
        expect(
          result.error.issues.map((issue) => issue.path.join(".")).join(" "),
          JSON.stringify(patch),
        ).toContain(field);
      }
    }
    expect(
      CountryConfigSchema.safeParse({ ...valid, sundayDelivery: "none" })
        .success,
    ).toBe(false);
  });

  it("refuses a nameKey that belongs to another country", () => {
    const result = CountryConfigSchema.safeParse({
      ...valid,
      nameKey: "destinations.de.name",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/destinations\.pt\.name/);
    }
  });

  it("refuses an inKey that belongs to another country (spec 003 AC-56)", () => {
    const result = CountryConfigSchema.safeParse({
      ...valid,
      inKey: "destinations.de.in",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toStrictEqual([
        "inKey of `PT` must be `destinations.pt.in`, found `destinations.de.in`",
      ]);
    }
  });

  it("refuses a corridor page for a country that is neither live nor guide-published", () => {
    const result = CountryConfigSchema.safeParse({
      ...valid,
      corridorPagePublished: true,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(/thin content/);
    }
    // Publishing the guide makes it legitimate.
    expect(
      CountryConfigSchema.safeParse({
        ...valid,
        corridorPagePublished: true,
        guidePublished: true,
      }).success,
    ).toBe(true);
  });

  it("refuses a city list on a destination we do not deliver to (plan/10 §3)", () => {
    const result = CountryConfigSchema.safeParse({
      ...valid,
      citiesKey: "destinations.pt.cities",
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toMatch(
        /only a live destination/,
      );
    }
  });

  it("refuses a duplicate code and a slug two destinations share in one locale", () => {
    const duplicateCode = CountryRegistrySchema.safeParse([valid, valid]);
    expect(duplicateCode.success).toBe(false);

    const sharedSlug = CountryRegistrySchema.safeParse([
      valid,
      {
        ...valid,
        iso2: "IE",
        nameKey: "destinations.ie.name",
        inKey: "destinations.ie.in",
      },
    ]);
    expect(sharedSlug.success).toBe(false);
    if (!sharedSlug.success) {
      expect(
        sharedSlug.error.issues.map((issue) => issue.message).join(" "),
      ).toMatch(/already used by/);
    }
  });
});

describe("toCountryRow() against spec 002 §5.1", () => {
  /** The `country(...)` column list, read out of the spec so the pin cannot be faked here. */
  const specColumns = (() => {
    const spec = readFileSync(
      resolve(__dirname, "../../specs/002-schema-v1.md"),
      "utf8",
    );
    const match = /`country\(([^`]*)\)`/.exec(spec);
    if (match?.[1] === undefined)
      throw new Error("no `country(...)` in spec 002 §5.1");
    return match[1]
      .split(",")
      .map((part) => part.trim().split(/[\s(]/)[0] ?? "")
      .filter((name) => /^[a-z_][a-z0-9_]*$/.test(name));
  })();

  it("projects only Phase 0 columns, and every one of them exists in spec 002 §5.1", () => {
    expect([...COUNTRY_ROW_COLUMNS]).toEqual([
      "iso2",
      "status",
      "guide_published",
    ]);
    for (const column of COUNTRY_ROW_COLUMNS) {
      expect(specColumns, column).toContain(column);
    }
  });

  it("leaves the operational columns to the spec that owns their data", () => {
    // These exist on spec 002's table and are deliberately **not** projected: a fabricated
    // cutoff or VAT rate in a seed is worse than a missing one (spec 004 §5.1).
    for (const column of [
      "currency_code",
      "vat_rate_bp",
      "iana_zone",
      "same_day_cutoff_local",
    ]) {
      expect(specColumns, column).toContain(column);
      expect([...COUNTRY_ROW_COLUMNS], column).not.toContain(column);
    }
  });

  it("emits exactly the pinned keys for every destination", () => {
    for (const country of COUNTRIES) {
      const row = toCountryRow(country);
      expect(Object.keys(row), country.iso2).toEqual([...COUNTRY_ROW_COLUMNS]);
      expect(row).toEqual({
        iso2: country.iso2,
        status: country.status,
        guide_published: country.guidePublished,
      });
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Spec 009 §13 Q3 and spec 004 §14 A19 (TASK-124).                           */
/* -------------------------------------------------------------------------- */

describe("Poland's operations block, and the chrome predicate that reads the picker", () => {
  it("authors §13 Q3's values for Poland and no block for any other destination", () => {
    expect(countryConfig("PL").operations).toEqual({
      ianaZone: "Europe/Warsaw",
      sameDayCutoffLocal: "14:00",
      deliveryDays: [1, 2, 3, 4, 5, 6],
      sundayDelivery: "none",
    });
    expect(
      COUNTRIES.filter((country) => hasCompleteOperations(country.iso2)).map(
        (country) => country.iso2,
      ),
    ).toEqual(["PL"]);
  });

  it("`deliveryDatesOpen` is false for Poland while no florist is signed, block or no block", () => {
    // The body TASK-120 shipped (`status === "live"` and a block) is true here; the picker is not.
    expect(countryConfig("PL").status).toBe("live");
    expect(hasCompleteOperations("PL")).toBe(true);
    expect(deliveryDatesOpen("PL")).toBe(false);
    expect(anyDeliveryDatesOpen()).toBe(false);
  });

  it("opens for Poland alone the moment a partner is active, and a partner without a block opens nothing", async () => {
    await withActivePartnersProvider({ hasActivePartners: () => true }, () => {
      expect(
        COUNTRIES.filter((country) => deliveryDatesOpen(country.iso2)).map(
          (country) => country.iso2,
        ),
      ).toEqual(["PL"]);
      expect(anyDeliveryDatesOpen()).toBe(true);
    });
    expect(deliveryDatesOpen("PL")).toBe(false);
  });
});
