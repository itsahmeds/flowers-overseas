/**
 * Spec 051 §2.5 at featured size (AC-20 unit half, AC-21; T-20, T-21; TASK-661).
 *
 * `featuredDestinations(locale)` is the one "featured" predicate: the destinations whose shop root
 * exists in the locale, in the one country order. With the committed registry of 28 that is the
 * seven priced destinations; a fixture that gives one guide-only destination a shop root adds it,
 * in its collated place, with no code change; an empty existence rule features nothing.
 *
 * The header's Destinations panel (`megaMenuModel()`'s `destinations` panel) lists exactly the
 * featured destinations whose guide exists in the locale, then "All destinations". The fixtures
 * change one input through `MegaMenuData` (the model's only seam), so the real builder runs:
 * committed, 28 featured with 28 guides, 28 featured with the committed guides, and none featured.
 */
import { describe, expect, it } from "vitest";

import { activeCountries, countryConfig } from "../../src/config/countries.ts";
import {
  type MegaCorridor,
  type MegaMenuData,
  featuredDestinations,
  megaMenuModel,
} from "../../src/modules/catalog/index.ts";
// The committed inputs are not on the barrel (AC-2's rule); the test reads them where they live.
import { committedMegaMenuData } from "../../src/modules/catalog/mega-menu.ts";
import { committedShopData } from "../../src/modules/catalog/shop.ts";
import type { ShopData } from "../../src/modules/catalog/index.ts";
import { localePath } from "../../src/modules/i18n/index.ts";
import {
  type MegaMenuModel,
  type MegaPanel,
  panelEntries,
} from "../../src/modules/ui/index.ts";

const NOW = new Date("2026-10-25T09:00:00Z");

/** The seven priced destinations, in the `en` collation (France … Spain). */
const SEVEN_EN = ["FR", "DE", "IT", "NL", "PL", "RO", "ES"];

function destinations(model: MegaMenuModel): MegaPanel {
  const found = model.panels.find((panel) => panel.id === "destinations");
  if (found === undefined) throw new Error("no destinations panel");
  return found;
}

/** The panel's country entries, in drawing order, as ISO codes. */
function listed(model: MegaMenuModel): string[] {
  return destinations(model)
    .columns.flatMap((column) => column.entries)
    .map((entry) => entry.id.replace("destination:", ""));
}

/** A guide page in every locale for every registry destination (the 28-guide fixture). */
function everyGuide(locale: string): readonly MegaCorridor[] {
  return activeCountries().map((country) => ({
    iso2: country.iso2,
    path: localePath(locale, "destinations", country.iso2.toLowerCase()),
    nameKey: countryConfig(country.iso2).nameKey,
    open: false,
    sortWeight: country.sortWeight,
  }));
}

describe("featuredDestinations(locale) (AC-20, T-20)", () => {
  it("is the seven priced destinations, in the one country order, with the committed registry of 28", async () => {
    expect(activeCountries()).toHaveLength(28);
    expect(await featuredDestinations("en")).toEqual(SEVEN_EN);
    expect(await featuredDestinations("en-gb")).toEqual(SEVEN_EN);
  });

  it("orders by the reader's collation: Deutschland leads in de, Francja in pl", async () => {
    expect(await featuredDestinations("de")).toEqual([
      "DE",
      "FR",
      "IT",
      "NL",
      "PL",
      "RO",
      "ES",
    ]);
    expect(await featuredDestinations("pl")).toEqual([
      "FR",
      "ES",
      "NL",
      "DE",
      "PL",
      "RO",
      "IT",
    ]);
  });

  it("adds a guide-only destination the day its shop root exists, in its collated place (data, not code)", async () => {
    const data: ShopData = {
      ...committedShopData,
      shopRootExists: async (iso2, locale) =>
        iso2 === "AT" || (await committedShopData.shopRootExists(iso2, locale)),
    };
    expect(await featuredDestinations("en", data)).toEqual(["AT", ...SEVEN_EN]);
  });

  it("features nothing where no shop root exists", async () => {
    const data: ShopData = {
      ...committedShopData,
      shopRootExists: async () => false,
    };
    expect(await featuredDestinations("en", data)).toEqual([]);
  });

  it("puts a heavier sortWeight after a lighter one whatever the names (the one country order)", async () => {
    const data: ShopData = {
      ...committedShopData,
      countries: () =>
        committedShopData
          .countries()
          .map((country) =>
            country.iso2 === "FR" ? { ...country, sortWeight: 1 } : country,
          ),
    };
    expect(await featuredDestinations("en", data)).toEqual([
      "DE",
      "IT",
      "NL",
      "PL",
      "RO",
      "ES",
      "FR",
    ]);
  });
});

describe("the header's Destinations panel at featured size (AC-21, T-21)", () => {
  it("lists the seven featured destinations with a guide, then All destinations (committed)", async () => {
    for (const locale of ["en", "en-gb"]) {
      const model = await megaMenuModel(locale, null, { now: NOW });
      expect(listed(model), locale).toEqual(SEVEN_EN);
      expect(destinations(model).all?.id).toBe("all-destinations");
      expect(destinations(model).all).toMatchObject({
        href: localePath(locale, "destinations"),
      });
    }
  });

  it("never lists a destination whose guide exists but which is not featured", async () => {
    // Every one of the 28 has a guide here; only the seven have a shop root.
    const data: MegaMenuData = {
      ...committedMegaMenuData,
      corridors: (locale) => everyGuide(locale),
    };
    const model = await megaMenuModel("en", null, { now: NOW, data });
    expect(listed(model)).toEqual(SEVEN_EN);
  });

  it("with all 28 featured and 28 guides it lists exactly those 28, in one country order", async () => {
    const data: MegaMenuData = {
      ...committedMegaMenuData,
      corridors: (locale) => everyGuide(locale),
      featured: async () => activeCountries().map((country) => country.iso2),
    };
    const model = await megaMenuModel("en-gb", null, { now: NOW, data });
    const codes = listed(model);
    expect(codes).toHaveLength(28);
    expect(codes.slice(0, 3)).toEqual(["AT", "BE", "BG"]);
    expect(codes.at(-1)).toBe("GB");
    // One "Opening soon" column, drawn wide (the panel component lays it out four across).
    expect(destinations(model).columns.map((column) => column.id)).toEqual([
      "soon",
    ]);
    expect(destinations(model).columns[0]?.wide).toBe(true);
  });

  it("with 28 featured but the committed guides it lists only the featured destinations with a guide", async () => {
    const data: MegaMenuData = {
      ...committedMegaMenuData,
      featured: async () => activeCountries().map((country) => country.iso2),
    };
    const model = await megaMenuModel("en", null, { now: NOW, data });
    expect(listed(model)).toEqual(SEVEN_EN);
  });

  it("with none featured it is All destinations alone: no heading, no column", async () => {
    const data: MegaMenuData = {
      ...committedMegaMenuData,
      featured: async () => [],
    };
    const model = await megaMenuModel("en", null, { now: NOW, data });
    expect(destinations(model).columns).toEqual([]);
    expect(panelEntries(destinations(model)).map((entry) => entry.id)).toEqual([
      "all-destinations",
    ]);
  });

  it("de and pl have no guide, so their panel is All destinations alone", async () => {
    for (const locale of ["de", "pl"]) {
      const model = await megaMenuModel(locale, null, { now: NOW });
      expect(destinations(model).columns, locale).toEqual([]);
      expect(destinations(model).all?.id, locale).toBe("all-destinations");
    }
  });
});
