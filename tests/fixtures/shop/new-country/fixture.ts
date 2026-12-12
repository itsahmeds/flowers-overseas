/**
 * The new-country fixture (spec 004 AC-73, T-79's build half; TASK-398): one more destination,
 * Monaco, added the way a country is added, as data and content only. (It was Austria until spec
 * 051 made Austria a registry destination; Monaco is a euro country outside the registry.)
 *
 *  - the registry row, appended to `src/config/countries.ts`'s `countries` (registry data);
 *  - the price record, appended to `src/config/catalogue/prices.data.ts`'s `destinationPricing`
 *    (registry data): the EUR base list, VAT 13% on cut flowers and 20% standard;
 *  - the country's name in each catalogue under `destinations.mc.name` (and inside its preposition
 *    under `destinations.mc.in`), and in the admin's
 *    catalogue under `admin.flags.countries.MC` (`messages/`).
 *
 * Status `demo` with a published guide, exactly as the six guide countries: the Phase 0 demo shop
 * stands in for it (spec 004 item 1: no special case). Its guide is content, not code:
 * `guideFrom()` writes `content/corridors/{en,en-gb}/mc-guide.md` from the Netherlands guide with
 * the names swapped (a fixture, never shipped), and `pnpm corridor:index` regenerates the generated
 * corpus. Its florists are database rows (`partner`, `partner_coverage`), which a static build does
 * not read; prices are the demo stand-in's
 * saleability. `run.ts` applies these rows, and checks the build and the `src/` diff.
 */

export const NEW_COUNTRY = {
  iso2: "MC",
  slugs: {
    en: "monaco",
    "en-gb": "monaco",
    de: "monaco",
    pl: "monako",
  },
  names: { en: "Monaco", de: "Monaco", pl: "Monako" },
  /** The country inside its preposition, `destinations.mc.in` (spec 003 AC-56). */
  inNames: { en: "in Monaco", de: "in Monaco", pl: "w Monako" },
} as const;

/** The registry row, as authored data in `countries.ts`'s shape. */
export const COUNTRY_ROW = `  {
    iso2: "${NEW_COUNTRY.iso2}",
    region: "westernEurope",
    status: "demo",
    nameKey: "destinations.mc.name",
    inKey: "destinations.mc.in",
    slugs: {
      en: "${NEW_COUNTRY.slugs.en}",
      "en-gb": "${NEW_COUNTRY.slugs["en-gb"]}",
      de: "${NEW_COUNTRY.slugs.de}",
      pl: "${NEW_COUNTRY.slugs.pl}",
    },
    sortWeight: 0,
    corridorPagePublished: true,
    guidePublished: true,
  },
`;

/** The price record, in `prices.data.ts`'s shape (the EUR base list). */
export const PRICING_ROW = `  {
    countryIso2: "${NEW_COUNTRY.iso2}",
    currency: "EUR",
    flowersVatRateBp: 1300,
    standardVatRateBp: 2000,
    bands: EUR_BASE_BANDS,
    ladders: EUR_BASE_LADDERS,
    ladderOverrides: [],
    sundaySurchargeMinor: 400,
    peakDaySurchargeMinor: 600,
    addonsMinor: EUR_ADDONS,
  },
`;

/** The fixture guide: the Netherlands guide with its country words swapped. */
export function guideFrom(netherlandsGuide: string): string {
  return netherlandsGuide
    .replaceAll("the Netherlands", NEW_COUNTRY.names.en)
    .replaceAll("Netherlands", NEW_COUNTRY.names.en)
    .replaceAll("Dutch", "Monegasque");
}
