/**
 * T-04: every builder that walks the registry is safe for a guide-only destination (spec 051 §2.1
 * bullet 4, AC-4; TASK-658).
 *
 * With the committed registry (28 destinations, the 21 of spec 051 `demo` with no pricing
 * record), for each of the 21 in every launch locale: the shop root, a country category, a country
 * occasion and a product URL are no page; and the shop set, the listing and product existence
 * sets, the merchant feed's keys, every sitemap, the search index, the mega menu, the home's
 * destinations, the hub, the chooser, the occasion hubs, the seed plan and the price document
 * `/api/prices/{locale}/{iso2}` (404) complete without an exception and hold no price, product or
 * shop link for any of them. No database: the static providers this environment serves.
 */
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { GET as pricesDocument } from "../../src/app/api/prices/[locale]/[iso2]/route.ts";
import { readSeedTree } from "../../seed/check.ts";
import { buildSeedPlan } from "../../seed/plan.ts";
import {
  COUNTRIES,
  type CountryIso2,
  countryConfig,
} from "../../src/config/countries.ts";
import { launchLocales, type LocaleCode } from "../../src/config/locales.ts";
import {
  chooserPicker,
  eligibleFeedKeys,
  listingPages,
  listingView,
  localeProductParams,
  megaMenuModel,
  pricesDocuments,
  productPageExists,
  shopCountries,
} from "../../src/modules/catalog/index.ts";
import { hubView } from "../../src/modules/geo/index.ts";
import { localePath } from "../../src/modules/i18n/index.ts";
import { buildIndex } from "../../src/modules/search/build.ts";
import { catalogSearchSource } from "../../src/modules/search/source.ts";
import {
  SITEMAP_CHILDREN,
  SITEMAP_LOCALE_INDEX,
  sitemapDocumentFor,
} from "../../src/modules/seo/index.ts";
import { staticDestinationStatusProvider } from "../../src/modules/ui/home/destination-status-provider.ts";

const SPEC_051 = [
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
] as const satisfies readonly CountryIso2[];
const NEW: ReadonlySet<string> = new Set(SPEC_051);
const LOCALES = launchLocales as readonly LocaleCode[];
const INDEXING = {
  environment: "production",
  siteUrl: "https://flowersoverseas.com",
} as const;

/** Every slug of the 21 in `locale`: a URL holding one as a segment names a new destination. */
function newSlugs(locale: string): readonly string[] {
  return SPEC_051.map(
    (iso2) =>
      (countryConfig(iso2).slugs as Record<string, string>)[locale] ?? "",
  );
}

/** True when `url` has a path segment that is one of the 21's slugs in `locale`. */
function namesNewDestination(url: string, locale: string): boolean {
  const segments = url.replace(/^https?:\/\/[^/]+/u, "").split(/[/?#]/u);
  return newSlugs(locale).some((slug) => segments.includes(slug));
}

describe("spec 051 AC-4: no builder throws for, or links, a guide-only destination", () => {
  it("the registry holds the 21 as demo destinations with no pricing record", () => {
    expect(COUNTRIES).toHaveLength(28);
    for (const iso2 of SPEC_051) {
      expect(countryConfig(iso2).status, iso2).toBe("demo");
    }
  });

  it("the shop set leaves the 21 out in every locale", async () => {
    for (const locale of LOCALES) {
      const shop = await shopCountries(locale);
      expect(shop.length, locale).toBeGreaterThan(0);
      expect(
        shop.filter((iso2) => NEW.has(iso2)),
        locale,
      ).toStrictEqual([]);
    }
  });

  it("the shop root, a country category, a country occasion and a product URL of each is no page", async () => {
    for (const locale of LOCALES) {
      const pages = await listingPages(locale);
      expect(
        pages.filter((page) => NEW.has(page.countryIso ?? "")),
        locale,
      ).toStrictEqual([]);
      // Real category and occasion slugs of this locale, borrowed from a priced destination.
      const category = pages.find(
        (page) => page.pageType === "countryCategory",
      );
      const occasion = pages.find(
        (page) => page.pageType === "countryOccasion",
      );
      for (const iso2 of SPEC_051) {
        const country = (countryConfig(iso2).slugs as Record<string, string>)[
          locale
        ];
        expect(
          await listingView({ locale, pageType: "countryShopRoot", country }),
          `${locale} ${iso2} shop root`,
        ).toBeUndefined();
        if (category?.slug !== undefined) {
          expect(
            await listingView({
              locale,
              pageType: "countryCategory",
              country,
              entity: category.slug,
            }),
            `${locale} ${iso2} category`,
          ).toBeUndefined();
        }
        if (occasion?.slug !== undefined) {
          expect(
            await listingView({
              locale,
              pageType: "countryOccasion",
              country,
              entity: occasion.slug,
            }),
            `${locale} ${iso2} occasion`,
          ).toBeUndefined();
        }
        expect(
          await productPageExists({
            locale,
            countryIso: iso2,
            sku: "FO-BQ-001",
          }),
          `${locale} ${iso2} product`,
        ).toBe(false);
      }
    }
    const productParams = await localeProductParams();
    expect(productParams.length).toBeGreaterThan(0);
    expect(
      productParams.filter((params) =>
        newSlugs(params.locale).includes(params.segment),
      ),
    ).toStrictEqual([]);
  }, 300_000);

  it("the price document answers 404 for each, and lists none of them", async () => {
    const documents = await pricesDocuments();
    expect(documents.length).toBeGreaterThan(0);
    expect(
      documents.filter((document) => NEW.has(document.iso2)),
    ).toStrictEqual([]);
    for (const locale of LOCALES) {
      for (const iso2 of SPEC_051) {
        const response = await pricesDocument(new Request("http://localhost"), {
          params: Promise.resolve({ locale, iso2: iso2.toLowerCase() }),
        });
        expect(response.status, `${locale} ${iso2}`).toBe(404);
      }
    }
  }, 300_000);

  it("the merchant feed's keys name none of them", async () => {
    const keys = await eligibleFeedKeys();
    expect(
      keys.filter((key) => SPEC_051.some((iso2) => key.includes(iso2))),
    ).toStrictEqual([]);
  });

  it("every sitemap builds and holds no URL of theirs", async () => {
    for (const locale of LOCALES) {
      for (const child of [SITEMAP_LOCALE_INDEX, ...SITEMAP_CHILDREN]) {
        const document = await sitemapDocumentFor(locale, child, INDEXING);
        const locs = [
          ...(document ?? "").matchAll(/<loc>([^<]+)<\/loc>/gu),
        ].map(([, loc]) => loc ?? "");
        expect(
          locs.filter((loc) => namesNewDestination(loc, locale)),
          `${locale} ${child}`,
        ).toStrictEqual([]);
      }
    }
  }, 300_000);

  it("the search index names them as destinations, with no shop and no documents", async () => {
    const index = await buildIndex(catalogSearchSource());
    for (const locale of LOCALES) {
      const entry = index.locales.get(locale);
      expect(entry, locale).toBeDefined();
      for (const iso2 of SPEC_051) {
        expect(
          entry?.destinations.get(iso2)?.shopHref,
          `${locale} ${iso2}`,
        ).toBe(undefined);
        expect(entry?.shops.has(iso2), `${locale} ${iso2}`).toBe(false);
      }
    }
  }, 300_000);

  it("the mega menu builds with no context and no link for any of them", async () => {
    for (const locale of LOCALES) {
      const shared = await megaMenuModel(locale, null);
      expect(
        JSON.stringify(shared)
          .match(/"href":"[^"]+"/gu)
          ?.filter((href) => namesNewDestination(href.slice(8, -1), locale)) ??
          [],
        locale,
      ).toStrictEqual([]);
      for (const iso2 of SPEC_051) {
        const model = await megaMenuModel(locale, iso2);
        expect(model.context, `${locale} ${iso2}`).toBeNull();
      }
    }
  }, 300_000);

  it("the home's destinations, the hub and the chooser list them as text, never linked", async () => {
    for (const locale of LOCALES) {
      const home = staticDestinationStatusProvider.list(locale, (key) => key);
      expect(
        home.filter((row) => NEW.has(row.iso2)),
        locale,
      ).toHaveLength(21);
      for (const row of home.filter((entry) => NEW.has(entry.iso2))) {
        expect(row.href, `${locale} ${row.iso2}`).toBeUndefined();
        expect(row.stateKey, `${locale} ${row.iso2}`).toBe(
          "destinations.state.waitingList",
        );
      }

      const hub = hubView(locale);
      expect(hub.destinations, locale).toHaveLength(28);
      expect(
        hub.destinations.filter(
          (row) => NEW.has(row.iso2) && row.href !== undefined,
        ),
        locale,
      ).toStrictEqual([]);

      const picker = await chooserPicker(locale, { locale, kind: "home" });
      expect(picker.datalist, locale).toHaveLength(28);
      expect(
        picker.chips.filter((chip) => NEW.has(chip.code.toUpperCase())),
        locale,
      ).toStrictEqual([]);
    }
  }, 300_000);

  it("the occasion hubs build, with no link of theirs", async () => {
    for (const locale of LOCALES) {
      const hubs = (await listingPages(locale)).filter(
        (page) => page.pageType === "occasionHub",
      );
      expect(hubs.length, locale).toBeGreaterThan(0);
      for (const hub of hubs) {
        const view = await listingView({
          locale,
          pageType: "occasionHub",
          entity: hub.slug,
        });
        expect(view, `${locale} ${hub.slug ?? ""}`).toBeDefined();
        const hrefs = JSON.stringify(view).match(/"href":"[^"]+"/gu) ?? [];
        expect(
          hrefs.filter((href) =>
            namesNewDestination(href.slice(8, -1), locale),
          ),
          `${locale} ${hub.slug ?? ""}`,
        ).toStrictEqual([]);
      }
    }
  }, 300_000);

  it("the seed plan writes their country rows with no VAT rate and nothing priced, sold or staffed", async () => {
    const plan = buildSeedPlan(
      await readSeedTree(resolve(import.meta.dirname, "../..")),
    );
    const table = (name: string) =>
      plan.find((entry) => entry.table === name)?.rows ?? [];
    const rows = table("country").filter((row) => NEW.has(String(row["iso2"])));
    expect(rows).toHaveLength(21);
    for (const row of rows) {
      expect(row["vat_rate_bp"], String(row["iso2"])).toBeNull();
    }
    const references = (name: string) =>
      table(name).filter((row) =>
        Object.values(row).some(
          (cell) =>
            typeof cell === "object" &&
            cell !== null &&
            "ref" in cell &&
            (cell as { ref: string; key: string }).ref === "country" &&
            NEW.has((cell as { key: string }).key),
        ),
      );
    for (const name of [
      "city",
      "fulfillment_partner",
      "country_price",
      "addon_country_price",
      "country_calendar_day",
      "country_holiday",
    ]) {
      expect(references(name), name).toStrictEqual([]);
    }
  }, 300_000);
});
