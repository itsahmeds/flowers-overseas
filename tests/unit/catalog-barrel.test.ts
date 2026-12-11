/**
 * The `catalog` module's public surface and its three structural guarantees (spec 005 AC-1, AC-2,
 * AC-3, T-01; TASK-060), in the shape `tests/unit/i18n-barrel.test.ts` and
 * `tests/unit/ui-barrel.test.ts` established.
 *
 * Four things are pinned, and each of them is a claim spec 005 makes about the *whole* module
 * rather than about one function:
 *
 *  1. **Registration** (AC-1): the module is in the `MODULES` manifest `pnpm check-layout` and the
 *     boundary lint read, and `docs/architecture.md` §3 repeats the barrel's owning-spec comment
 *     (that half lives in `tests/unit/architecture-doc.test.ts`).
 *  2. **No provider, no dataset path, no database symbol reachable from the barrel** (AC-2), so
 *     the static → Postgres swap of TASK-070 cannot leak into a caller. Asserted three ways: the
 *     runtime export list, the barrel's transitive import graph, and the source scan
 *     `pnpm check:no-db` runs.
 *  3. **Zero client JavaScript** (AC-3): no file in the module carries `"use client"`, and no
 *     client entry point in the repository can reach the module. That is a claim about a graph,
 *     which is why it is a walker here and not a browser assertion — the same technique
 *     `tests/unit/i18n-hints-zod-free.test.ts` uses, for the same reason.
 *  4. **The money schemas refuse the prices spec 005 forbids**: `deliveryIncluded: false` and
 *     `netAmountMinor + vatAmountMinor !== amountMinor` are parse errors, so a price without VAT
 *     or without delivery cannot be constructed (`plan/07` §4).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { COUNTRY_PRICES } from "../../src/config/catalogue/prices.data.ts";
import { COUNTRIES } from "../../src/config/countries.ts";
import { CURRENCIES } from "../../src/config/currencies.ts";
import { MODULES } from "../../scripts/check-layout.ts";
import { findDatabaseImports } from "../../scripts/check-no-db-imports.ts";
import { isServerActionModule } from "./support/import-closure.ts";
import * as catalog from "../../src/modules/catalog/index.ts";
import {
  catalogProviders,
  withCatalogProviders,
  type CatalogProviders,
} from "../../src/modules/catalog/providers.ts";

const repoRoot = resolve(__dirname, "../..");
const moduleDir = "src/modules/catalog";

/* -------------------------------------------------------------------------- */
/* A small import-graph walker, shared by the AC-2 and AC-3 assertions.        */
/* -------------------------------------------------------------------------- */

const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']|\brequire\s*\(\s*["']([^"']+)["']\s*\)/g;

const EXTENSIONS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"] as const;

function sourceOf(file: string): string {
  return readFileSync(resolve(repoRoot, file), "utf8");
}

/** Every module specifier of a file, comments stripped so a documented name is not an import. */
function specifiersOf(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
  const found: string[] = [];
  for (const match of code.matchAll(SPECIFIER)) {
    const specifier = match[1] ?? match[2];
    if (specifier !== undefined) found.push(specifier);
  }
  return found;
}

/** Whole-statement type imports and re-exports: erased by the compiler, they ship no bytes. */
const TYPE_ONLY_STATEMENT =
  /\b(?:import|export)\s+type\s+[^;]*?\bfrom\s*["'][^"']+["']\s*;?/g;

/** The specifiers of `source` that survive compilation (TASK-479's form state imports types). */
function runtimeSpecifiersOf(source: string): string[] {
  return specifiersOf(source.replace(TYPE_ONLY_STATEMENT, ""));
}

/** Resolve a relative or `@/`-aliased specifier to a repository-relative file, or `null`. */
function resolveLocal(fromFile: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? resolve(repoRoot, "src", specifier.slice(2))
    : specifier.startsWith(".")
      ? resolve(repoRoot, dirname(fromFile), specifier)
      : null;
  if (base === null) return null;
  for (const extension of EXTENSIONS) {
    const candidate = `${base}${extension}`;
    if (statSync(candidate, { throwIfNoEntry: false })?.isFile() === true) {
      return relative(repoRoot, candidate);
    }
  }
  throw new Error(`unresolvable import ${specifier} in ${fromFile}`);
}

interface Reached {
  readonly files: readonly string[];
  /** `package -> the import chain that reaches it`, entry point first. */
  readonly packages: ReadonlyMap<string, readonly string[]>;
}

function reachableFrom(entry: string): Reached {
  const files: string[] = [];
  const packages = new Map<string, string[]>();
  const walk = (file: string, chain: readonly string[]): void => {
    if (files.includes(file)) return;
    files.push(file);
    // A `"use server"` module reaches a client as action references only (TASK-522).
    if (file !== entry && isServerActionModule(sourceOf(file))) return;
    for (const specifier of runtimeSpecifiersOf(sourceOf(file))) {
      const local = resolveLocal(file, specifier);
      if (local === null) {
        if (!packages.has(specifier)) packages.set(specifier, [...chain, file]);
        continue;
      }
      if (local.endsWith(".json")) continue;
      walk(local, [...chain, file]);
    }
  };
  walk(entry, []);
  return { files, packages };
}

const SOURCE_EXTENSIONS = [".ts", ".tsx"] as const;

function walkDir(dir: string): string[] {
  const found: string[] = [];
  if (
    statSync(resolve(repoRoot, dir), {
      throwIfNoEntry: false,
    })?.isDirectory() !== true
  ) {
    return found;
  }
  for (const entry of readdirSync(resolve(repoRoot, dir), {
    withFileTypes: true,
  })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...walkDir(path));
      continue;
    }
    if (SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) {
      found.push(path);
    }
  }
  return found;
}

const moduleFiles = walkDir(moduleDir);

/* -------------------------------------------------------------------------- */

describe("src/modules/catalog barrel (AC-1)", () => {
  it("is registered in the module manifest, so the boundary lint covers it", () => {
    expect(MODULES).toContain("catalog");
  });

  it("carries the owning-spec comment docs/architecture.md §3 repeats", () => {
    expect(sourceOf(`${moduleDir}/index.ts`)).toContain("Owned by: spec 005.");
  });

  it("exports exactly the documented surface", () => {
    expect(Object.keys(catalog).sort()).toEqual(
      [
        // money schemas
        "BasisPointsSchema",
        "IsoDateSchema",
        "MessageKeySchema",
        "MinorUnitsSchema",
        "PricePointSchema",
        "SurchargeSchema",
        // the surcharge-kind value set (the types themselves are erased)
        "surchargeKinds",
        // the read API's boundary schemas (TASK-063)
        "FacetSelectionSchema",
        "ListProductsQuerySchema",
        // the tier and add-on read API (TASK-064)
        "AddonSchema",
        "FORBIDDEN_ADDON_FIELDS",
        "ProductTierSchema",
        "defaultTier",
        "listAddons",
        "listTiers",
        // What a basket line shows about its bouquet (spec 010 item 6; TASK-349).
        "lineDisplay",
        // the pricing core (TASK-065): whole prices, dated surcharges, integer money, VAT
        "FromPriceQuerySchema",
        "GrossAtRateSchema",
        "IntegerMoneySchema",
        "ResolvePriceQuerySchema",
        "SurchargeDateRangeSchema",
        "TierPricesQuerySchema",
        "VatLineSchema",
        "VatSplitSchema",
        "addMoney",
        "assertSameCurrency",
        // a placed line's date fee label, read by checkout's confirmation and the buyer
        // emails (TASK-540; listed by TASK-577)
        "dateSurchargeLabelKey",
        "dateSurcharges",
        "fromPrice",
        "netFromGross",
        "resolvePrice",
        "sumMoney",
        "tierPrices",
        "vatBreakdown",
        // the taxonomy read API (TASK-063)
        "countProductsFor",
        "countProductsIn",
        "getCategory",
        "getOccasion",
        "getProduct",
        "hasIndexableProducts",
        "isAuthoredFacetPath",
        "listProducts",
        "resolveFacets",
        "topProductsForPrebuild",
        // projections and the price identity (TASK-067): one view model, one offer, one table
        "FromPriceProjectionQuerySchema",
        "OfferProjectionSchema",
        "PriceProjectionQuerySchema",
        "PriceProjectionSchema",
        "PriceTableQuerySchema",
        "PriceTableSchema",
        "currencyFlagKey",
        "fromPriceProjection",
        "offerProjection",
        "priceProjection",
        "priceTable",
        // an add-on's display price by the bouquet's FX rule (spec 010 §5.2's amendment to spec
        // 005; TASK-200): one function and its two schemas
        "AddonPriceProjectionQuerySchema",
        "AddonPriceProjectionSchema",
        "addonPriceProjection",
        // approximate equivalents under a charged price (spec 004 §14 A21 clause 6; TASK-178)
        "EQUIVALENT_CURRENCIES",
        "priceEquivalents",
        // which FX snapshot this deployment serves, for `/api/health` (spec 005 §14 A7; TASK-181)
        "fxSnapshotStatus",
        // availability, indexability, the Omnibus figure and signed quotes (TASK-068)
        "AvailabilityQuerySchema",
        "AvailabilitySchema",
        "QuoteLineSchema",
        "QuoteSchema",
        "TierKeySchema",
        "availability",
        // spec 012b §2.3 (TASK-295): existence now, and a publish's diff.
        "existenceDiff",
        "existsNow",
        "isProductIndexable",
        // spec 012b §5.2 (AC-39; TASK-294): the saleability term, for spec 010's placement.
        "isSaleable",
        // spec 012b §2.3 (TASK-295): the publish diff's family test.
        "isStructuralPath",
        "lowestPriceInLast30Days",
        "quote",
        "verifyQuote",
        // cache tags (TASK-069): the one builder of `plan/01` §3's names
        "CacheEntitySchema",
        "cacheTagsFor",
        // slugs and the listing boundary (TASK-105, spec 008 §5.1 amendment 1 / §5.2, AC-4):
        // schemas, three value sets and the three pure functions of the slug map. No slug *data*
        // and no locale→slug record is exported — the map is read through `slugFor` / `resolveSlug`
        // / `hasSlug` only, so an unauthored `de`/`pl` category cannot be papered over by a caller
        // reaching into the table (spec 008 §13 Q10).
        "CatalogueSlugSchema",
        "EntityKeySchema",
        "ListingPageTypeSchema",
        "ListingParamsSchema",
        "ListingSearchParamsSchema",
        "ListingSortSchema",
        "SlugKindSchema",
        "hasSlug",
        "listingPageTypes",
        "listingSorts",
        "resolveSlug",
        "slugFor",
        "slugKinds",
        // the listing view model, the existence set and the six page descriptors (TASK-107, spec
        // 008 §2 / §5.2 / §6 / §11, AC-3, AC-14). Schemas, functions and nothing else: the
        // product-count floor and the page size stay internal, because a caller that could read
        // the floor would be one line from applying it instead of asking `listingExists()`.
        "HubCardViewSchema",
        "ListingCrumbSchema",
        "ListingHeadingSchema",
        "ListingIdentitySchema",
        "ListingLinksSchema",
        "ListingOccasionDateSchema",
        "ListingOccasionEntrySchema",
        "ListingViewSchema",
        "categoryTileView",
        "existenceCounts",
        "existenceSummaryMarkdown",
        "hubCardView",
        "isPublishedCountry",
        "listingDescriptor",
        "listingExists",
        "listingIndexability",
        "listingLocales",
        "listingPages",
        "listingView",
        // the sitemap row's two reads (TASK-116, spec 008 §6 / AC-19): the verdict
        // `listingView()` carries, and the dated sources of the row's `<lastmod>`.
        "listingDatedSources",
        "listingPageIndexability",
        "productCardView",
        // spec 012b AC-5 (TASK-296): a grid's half of "the database AND the running manifest".
        "productPageAdmitted",
        // spec 012b §2.8: the go-live preflight's "n of 6" (TASK-300).
        "productCountFloor",
        // spec 043 §5.2 (TASK-290): photographed products first, re-exported from the design system.
        "photoFirst",
        "publishedCountries",
        "writeExistenceSummary",
        // the listing parameter policy (TASK-114, spec 008 AC-9/AC-10/AC-15): one pure function,
        // so no route can decide for itself what `?page=` or `?sort=` means.
        "listingRequest",
        // the shared per-depth route resolver and the country shop root's page component
        // (TASK-109, spec 008 §14 A5 / spec 007 §14 A8). Two React components appear here for the
        // `CorridorPage` reason: a page component belongs to the module that owns its view model,
        // so `app/` holds one resolve and one mount. They are Server Components — no file in this
        // module carries `"use client"` — so the barrel still adds zero client bytes (AC-3).
        "CountryCategoryPage",
        "CountryShopRootPage",
        "ListingBreadcrumb",
        // the two destination-less hubs' page components (TASK-112), for the same reason.
        "CategoryHubPage",
        "OccasionHubPage",
        "listingAlternatePaths",
        "localeChildParams",
        "localeGrandchildParams",
        "localeSegmentParams",
        "resolveLocalePath",
        // this page in every launch locale, for the language links (TASK-233).
        "pageAlternatePaths",
        "PageLocaleSwitcher",
        // the country occasion's page component (TASK-111): the same rule one level down, and the
        // third React component the module owns. Its URLs share `localeGrandchildParams()` with
        // the country category, because they share the route file.
        "CountryOccasionPage",
        // spec 009's product page: its existence set, its prebuild list and the two schemas its
        // route parses (TASK-121). `productPageExists()` is the single existence answer, on the
        // same footing as `listingExists()`; `PRODUCT_PREBUILD_COUNT` stays internal for
        // `PRODUCT_COUNT_FLOOR`'s reason.
        "ProductPageIdentitySchema",
        "ProductParamsSchema",
        "ProductSearchParamsSchema",
        "listProductPages",
        "localeProductParams",
        "productExistenceCounts",
        "productExistenceSummaryMarkdown",
        "productPageExists",
        "productPrebuildPages",
        "productSearchParams",
        // The language popup's per-locale paths of one product page (TASK-197).
        "productAlternatePaths",
        // The no-JavaScript "Use this date" post's 303 to the product page (TASK-627).
        "productSelectLocation",
        "productSelectResponse",
        "writeProductExistenceSummary",
        // The product sitemap row's three reads (TASK-131): the bare URL's verdict, its
        // hreflang cluster (also the PDP head's, TASK-132) and the dated data behind its
        // `<lastmod>`.
        "bareProductPageIndexability",
        "productHreflang",
        "productDatedSources",
        // spec 009's product view model (TASK-125): the single input to the page, its JSON-LD
        // and its sitemap row, the tier ladder and the totals table it is built from, and the
        // PDP descriptor for spec 007's engine. `trustClaims` and `fxStates` are value sets; the
        // price grid, the chip-fee arithmetic and the numeric bounds stay internal.
        "AddonLineSchema",
        "DateTotalsSchema",
        "ProductGallerySchema",
        "ProductViewSchema",
        "TierOptionSchema",
        "dateTotals",
        "fxStates",
        "productDescriptor",
        "productPageIndexability",
        "productView",
        "tierOptions",
        "trustClaims",
        // spec 009's structured data (TASK-130): the PDP's JSON-LD nodes from one `ProductView`,
        // the gate that decides whether the `Product` + `Offer` emits, and that node alone.
        "productJsonLd",
        "productOfferGateOpen",
        "productOfferNode",
        // spec 046's Google Merchant feed (TASK-453): a projection of the same view and node.
        "buildGoogleFeed",
        "eligibleFeedKeys",
        "googleFeedDocument",
        "longestNonDeliveryRun",
        "previewGoogleFeed",
        // spec 008's listing structured data (TASK-115): the listings' JSON-LD nodes from one
        // `ListingView`, the cards the `ItemList` lists, and the occasions index's grouping that
        // the page and its `ItemList` share so the list's order is the order shown.
        "listingItemListEntries",
        "listingJsonLd",
        "occasionsIndexGroups",
        // the corridor's shop entry (TASK-113): the one function that composes "may the site
        // link into the shop" with "does this destination have a shop root in this locale", so
        // `src/modules/geo` never reads the catalogue (spec 008 AC-20).
        "corridorShopEntry",
        // the header in a destination's context (spec 043 §5.3 A; TASK-288): which destination a
        // route is in, read by the `@header` slot to build the mega menu there (TASK-383).
        "pageDestination",
        // the occasions index's page component (TASK-113): the page that puts every occasion hub
        // two clicks from any document, which is how AC-21's depth bound closes for the hubs.
        "OccasionsIndexPage",
        // and its href, for the colophon (TASK-113): published **and** existing in this locale,
        // answered once so the footer never has to ask the catalogue itself.
        "occasionsIndexHref",
        // the commerce structure's foundation (spec 004 §14 A-founder-2026-10-24a items 1, 3, 13;
        // TASK-381): the shop set and the core range over a data seam, the one country order, and
        // the chooser's paths that TASK-383 and TASK-385 build on.
        "coreRange",
        "isCore",
        "isCoreRangeSize",
        "shopCountries",
        "shopSet",
        "countryDisplayName",
        "orderCountries",
        "orderedCountryCodes",
        // The one "featured" predicate (spec 051 §2.5; TASK-661).
        "featuredDestinations",
        "chooseSegment",
        "chooserNextPath",
        "chooserPath",
        "countryVersionOf",
        "parseChooserNext",
        "parseChooserPath",
        // the remembered country's prices document (spec 004 item 3, AC-80; TASK-391).
        "pricesDocuments",
        "rememberedPricesView",
        // site search's catalogue reads (spec 045 §5.2; TASK-401): an entity's copy in a locale,
        // the card's photograph test, and the margin band per product (all 0 until TASK-405).
        "entityCopy",
        "hasCardPhoto",
        "listingHref",
        "rankBandsFor",
        // spec 045 §2.5 (TASK-405): the margin share and band, pure integers.
        "marginBand",
        "marginPreferenceOn",
        "marginShareBp",
        // spec 004 §14 A-founder-2026-10-24a item 3 (TASK-385): the chooser's one decision, its
        // `303` with the `fo_dest` cookie, its boundary schemas and its page.
        "ChooserPage",
        "ChooserQuerySchema",
        "ChooserSearchParamsSchema",
        "ChooserToSchema",
        "choiceRoutePath",
        "chooserChoiceResponse",
        "chooserPageState",
        "chooserPageView",
        "chosenInput",
        "closestCountries",
        "decideChooser",
        "destCookieHeader",
        "isShopCountry",
        "normaliseCountryInput",
        "resolveCountryInput",
        // TASK-392/394: the `from` hint the chooser carries (its query key, its boundary schema
        // and its parser), the product page's chooser link, and the not-available page's closest
        // matches (the pure ranking and its catalogue read).
        "CHOOSER_FROM_KEY",
        "ChooserFromQuerySchema",
        "chooserFrom",
        "closestMatches",
        "productChooserHref",
        "rankClosestMatches",
        // the mega menu's model (spec 004 §14 A-founder-2026-10-24a item 5; TASK-383), from the
        // existence functions, the taxonomy and the registries; its committed inputs stay inside.
        "megaMenuModel",
        // spec 004 §14 A-founder-2026-10-24a item 4 (TASK-386, TASK-387): the home's model and
        // the dedupe rule (AC-98).
        "dedupeSection",
        "homeView",
        // Spec 012b §2.5, §2.6 (TASK-297, TASK-298): the shared catalogue rules, typed prices,
        // the price-change confirmation and the margin view. Pure.
        "HARD_RULES",
        "SOFT_RULES",
        "RULE_IDS",
        "copyViolations",
        "hardViolations",
        "isHardRule",
        "openPriceViolations",
        "priceViolations",
        "slugUniqueViolations",
        "slugViolations",
        "softViolations",
        "tierViolations",
        "violation",
        "parseMinorInput",
        "DraftPriceReplaceSchema",
        "PriceChangeSchema",
        "ProductDelistSchema",
        "pricePreview",
        "marginVerdict",
        "marginView",
        "suggestedPrice",
        // Spec 030b (TASK-443): the warning line a supply flag names, read, never copied.
        "payoutShareWarningBp",
        // Spec 023 (GA4 item facts), exported on main before this list named it.
        "ga4ProductFacts",
        // Spec 004 commerce structure (TASK-395): the not-delivering-yet target and the waitlist's states and paths.
        "WAITLIST_STATES",
        "WaitlistStateSchema",
        "notLiveTarget",
        "waitlistJoinPath",
        "waitlistPageHref",
        // Spec 004 header selector (TASK-384): the Sending to picker and its routing.
        "chooserPicker",
        "headerSelectorModel",
        "routeChooserNext",
        // Spec 049 (TASK-481): a monthly-flowers plan's price, from the one projection.
        "planPriceFrom",
        "planPriceProjection",
        // Spec 049's plan page (TASK-482): its existence set, path, language links, dates and view.
        "PLAN_FIRST_DATE_REASONS",
        "planAlternatePaths",
        "planFirstDate",
        "planPageExists",
        "planPageModel",
        "planPagePath",
        "planPageView",
        "priceCell",
        "scheduleCell",
        "standardDateSources",
        // Spec 012b §14.10 (TASK-319, TASK-320): the bulk upload's columns, parser, plan and
        // template writer (`export * from "./import/index.ts"`).
        "CELL_RULES",
        "CellIssueSchema",
        "FileRefusalSchema",
        "IMPORT_COLUMNS",
        "IMPORT_COLUMN_IDS",
        "IMPORT_COPY_FIELDS",
        "IMPORT_RULES",
        "IMPORT_SOFT_RULES",
        "ImportPlanSchema",
        "ImportPriceSchema",
        "ImportRowSchema",
        "MONEY_COLUMN_IDS",
        "OUTCOMES",
        "ParsedImportSchema",
        "ParsedRowSchema",
        "PlanChangeSchema",
        "PlanIssueSchema",
        "PlanRowSchema",
        "SIZE_KEY",
        "asciiFoldSlug",
        "buildImportFile",
        "declaredFormat",
        "escapeExportCell",
        "floristExportRows",
        "formulaLeadViolations",
        "importColumn",
        "importPhotoNames",
        "matchImportPhoto",
        "minorText",
        "normaliseCell",
        "parseImportFile",
        "photoNameKey",
        "planImport",
        "planImportWrites",
        "planRuleSeverity",
        "startsWithFormulaLead",
        "warningsByRule",
      ].sort(),
    );
  });

  it("has the module's files, the `db/` providers among them (TASK-070)", () => {
    expect(moduleFiles.sort()).toEqual([
      // This page in every launch locale, for the language links (TASK-233).
      `${moduleDir}/alternates.ts`,
      `${moduleDir}/availability.ts`,
      `${moduleDir}/cache.ts`,
      // The chooser's answer: the decision, the 303 and the page's view (TASK-385).
      `${moduleDir}/chooser-choice.ts`,
      // The chooser's paths (spec 004 §14 A-founder-2026-10-24a item 3; TASK-381).
      `${moduleDir}/chooser.ts`,
      // The not-available page's closest matches (TASK-392).
      `${moduleDir}/closest-matches.ts`,
      // Spec 012b §2.6 (TASK-298): typed prices, the price change, the margin view. Pure.
      `${moduleDir}/cms/margin.ts`,
      `${moduleDir}/cms/money-input.ts`,
      `${moduleDir}/cms/price-change.ts`,
      `${moduleDir}/copy.ts`,
      // The one country order: `sortWeight`, then collation (item 13; TASK-381).
      `${moduleDir}/country-order.ts`,
      // The database providers (spec 005 §5.2 `db/`, AC-27; TASK-070): the module's adapter
      // directory, the one place in it that may import a database client.
      `${moduleDir}/db/catalogue.ts`,
      `${moduleDir}/db/fx.ts`,
      `${moduleDir}/db/index.ts`,
      // The approved uploaded photos (spec 012b §2.7; TASK-524).
      `${moduleDir}/db/media.ts`,
      `${moduleDir}/db/price.ts`,
      // The stored margin bands (spec 045 §2.5; TASK-405).
      `${moduleDir}/db/rank-signal.ts`,
      `${moduleDir}/db/read.ts`,
      // The `saleable_offer` view (spec 012b AC-39; TASK-294).
      `${moduleDir}/db/saleable.ts`,
      // Existence now and the publish diff (spec 012b §2.3; TASK-295).
      `${moduleDir}/existence.ts`,
      // The one "featured" predicate (spec 051 §2.5; TASK-661).
      `${moduleDir}/featured.ts`,
      `${moduleDir}/flags.ts`,
      // Deep-frozen provider values, shared by `static/` and `db/` (TASK-148, TASK-070).
      `${moduleDir}/frozen.ts`,
      // The locale home's model, products first (spec 004 §14 A-founder-2026-10-24a item 4).
      `${moduleDir}/home.ts`,
      // The bulk upload (spec 012b §14.10; TASK-319, TASK-320): columns, readers, plan, template.
      `${moduleDir}/import/columns.ts`,
      `${moduleDir}/import/csv.ts`,
      `${moduleDir}/import/index.ts`,
      `${moduleDir}/import/parse.ts`,
      `${moduleDir}/import/photos.ts`,
      `${moduleDir}/import/plan.ts`,
      `${moduleDir}/import/slug.ts`,
      `${moduleDir}/import/template.ts`,
      `${moduleDir}/import/xlsx.ts`,
      `${moduleDir}/import/xml.ts`,
      `${moduleDir}/import/zip.ts`,
      `${moduleDir}/index.ts`,
      // What a basket line shows about its bouquet (spec 010 item 6; TASK-349).
      `${moduleDir}/line-display.ts`,
      `${moduleDir}/listing.ts`,
      // The listings' JSON-LD over their view (spec 008 AC-17, AC-18; TASK-115).
      `${moduleDir}/listingSchema.ts`,
      // The mega menu's model (spec 004 §14 A-founder-2026-10-24a item 5; TASK-383).
      // The margin share and band, pure (spec 045 §2.5; TASK-405).
      `${moduleDir}/margin-band.ts`,
      `${moduleDir}/mega-menu.ts`,
      `${moduleDir}/merchantFeed.ts`,
      `${moduleDir}/observability.ts`,
      // "Our order" (spec 008 AC-9 as amended; TASK-390).
      `${moduleDir}/our-order.ts`,
      `${moduleDir}/params.ts`,
      // The photographs a render shows, installed as the manifest in force (TASK-524).
      `${moduleDir}/photos.ts`,
      // Spec 049's plan page (TASK-482): its dates, existence and view.
      `${moduleDir}/plan-dates.ts`,
      `${moduleDir}/plan-page.ts`,
      `${moduleDir}/plan-view.ts`,
      // One country's price bands (spec 008 AC-90; TASK-390).
      `${moduleDir}/price-bands.ts`,
      `${moduleDir}/pricing/date-surcharge.ts`,
      `${moduleDir}/pricing/equivalents.ts`,
      `${moduleDir}/pricing/fx.ts`,
      `${moduleDir}/pricing/history.ts`,
      `${moduleDir}/pricing/money.ts`,
      // A monthly-flowers plan's price (spec 049; TASK-481).
      `${moduleDir}/pricing/plan.ts`,
      `${moduleDir}/pricing/project.ts`,
      `${moduleDir}/pricing/quote.ts`,
      `${moduleDir}/pricing/resolve.ts`,
      `${moduleDir}/pricing/round.ts`,
      // The fee no selectable date avoids, for "from" figures (spec 024 AC-10; TASK-497).
      `${moduleDir}/pricing/unavoidable.ts`,
      `${moduleDir}/pricing/vat.ts`,
      // The no-JavaScript "Use this date" post's 303 (spec 009 -12-10d clause 2; TASK-627).
      `${moduleDir}/product-select.ts`,
      `${moduleDir}/product.ts`,
      // The PDP's JSON-LD over its view (spec 009 AC-18; TASK-130).
      `${moduleDir}/productSchema.ts`,
      `${moduleDir}/providers.ts`,
      // The margin band per product and its flag, shared by search and listings (TASK-406).
      `${moduleDir}/rank-bands.ts`,
      // One catalogue read scope outside a render (TASK-294 carry-forward 1; TASK-295).
      `${moduleDir}/read-scope.ts`,
      `${moduleDir}/read.ts`,
      // The remembered country's prices document (spec 004 item 3, AC-80; TASK-391).
      `${moduleDir}/remembered-prices.ts`,
      `${moduleDir}/routes.ts`,
      `${moduleDir}/schemas.ts`,
      // Site search's catalogue reads (spec 045 §5.2; TASK-401).
      `${moduleDir}/search-reads.ts`,
      `${moduleDir}/shop-entry.ts`,
      // The header in a destination's context (spec 043 §5.2; TASK-288).
      `${moduleDir}/shop-nav.ts`,
      // The shop set and the core range (item 1, AC-72; TASK-381).
      `${moduleDir}/shop.ts`,
      `${moduleDir}/slugs.ts`,
      // The bundled-FX boundary (spec 005 §14 A7 Corrected 2; TASK-181): pure, reads no dataset.
      `${moduleDir}/static/fx-bundle.ts`,
      `${moduleDir}/static/index.ts`,
      `${moduleDir}/types.ts`,
      `${moduleDir}/ui/CategoryHubPage.tsx`,
      `${moduleDir}/ui/ChooserPage.tsx`,
      `${moduleDir}/ui/CountryCategoryPage.tsx`,
      `${moduleDir}/ui/CountryOccasionPage.tsx`,
      `${moduleDir}/ui/CountryShopRootPage.tsx`,
      `${moduleDir}/ui/HubHero.tsx`,
      // The products-first hub blocks (spec 008 §14 A-founder-2026-10-24a; TASK-388).
      `${moduleDir}/ui/HubProductsFirst.tsx`,
      `${moduleDir}/ui/ListingBreadcrumb.tsx`,
      `${moduleDir}/ui/ListingChrome.tsx`,
      // The facet line of a `?price=` or `?colour=` result (spec 008 AC-90; TASK-390).
      `${moduleDir}/ui/ListingFacetLine.tsx`,
      `${moduleDir}/ui/OccasionHubPage.tsx`,
      `${moduleDir}/ui/OccasionsIndexPage.tsx`,
      `${moduleDir}/ui/PageLocaleSwitcher.tsx`,
      `${moduleDir}/ui/labels.ts`,
      // What the three country listings' head says (spec 043 item 1, §5.3 E; TASK-289).
      `${moduleDir}/ui/listingHead.ts`,
      // The not-available page's view (TASK-392).
      `${moduleDir}/unavailable.ts`,
      // Approved uploads joined to the seed media manifest (spec 012b §2.7; TASK-524).
      `${moduleDir}/uploaded-photos.ts`,
      // Spec 012b §2.5 (TASK-297): the shared catalogue rules with their ids.
      `${moduleDir}/validate/catalogue.ts`,
      `${moduleDir}/validate/index.ts`,
      `${moduleDir}/validate/rules.ts`,
    ]);
  });
});

describe("the barrel exposes no provider, dataset or database symbol (AC-2, T-01)", () => {
  const exported = Object.keys(catalog);

  it("exports no provider object and no composition root", () => {
    for (const banned of [
      "staticCatalogueProvider",
      "staticPriceProvider",
      "staticFxRateProvider",
      "dbCatalogueProvider",
      "dbPriceProvider",
      "dbFxRateProvider",
      "catalogProviders",
      // The composition root's test hook (TASK-070): swapping providers is the seam's, not a caller's.
      "withCatalogProviders",
      "createDbCatalogProviders",
      "CatalogueDatasetPendingError",
      // The flag seam is internal too (spec 005 §12): callers ask for the add-ons they may
      // offer, never for the state of a flag, so spec 002's `feature_flag` table can take the
      // authority over with no caller change (TASK-064).
      "staticFlagProvider",
      "isFlagEnabled",
      "PHASE_0_FLAGS",
      // `divideMinorHalfUp()` and `divideMinorCeil()` are the pricing core's internal integer
      // divisions (TASK-065, TASK-066): a caller needs whole prices and VAT splits, never a
      // division primitive, and exporting one would invite money arithmetic outside `pricing/*`.
      "divideMinorHalfUp",
      "divideMinorCeil",
      // The FX seam is internal too (TASK-066). Spec 005 §5.2's caller surface is whole prices
      // and projections: a barrel-exported converter would let a caller produce a converted
      // amount with no rate and no `fxAsOf` stamped on it (§5.4), or round a price a second time
      // outside the one place that decides the display currency. TASK-067's `priceProjection()`
      // is the exported way a converted price is obtained.
      "convert",
      "convertForDisplay",
      "fxRateFor",
      "isRateStale",
      "roundToStyle",
      "roundMinorToStyle",
      "latticeFor",
      "FX_BUFFER_BP",
      "MAX_FX_AGE_HOURS",
      "FX_UNAVAILABLE_REASON_KEY",
    ]) {
      expect(exported, banned).not.toContain(banned);
    }
  });

  it("exports only schemas, value sets and read functions — never data, never a connection", () => {
    for (const [name, value] of Object.entries(catalog)) {
      const kind =
        typeof value === "object" && value !== null && "safeParse" in value
          ? "schema"
          : Array.isArray(value)
            ? "value-set"
            : typeof value;
      // TASK-392/394: the chooser's `from` query key is a URL parameter name, not data.
      if (name === "CHOOSER_FROM_KEY") {
        expect(value, name).toBe("from");
        continue;
      }
      // TASK-482: the first-date reasons are message keys, not data.
      if (name === "PLAN_FIRST_DATE_REASONS") {
        expect(value, name).toEqual({
          surcharge: "plan.firstDate.standardOnly",
          tooSoon: "plan.firstDate.tooSoon",
        });
        continue;
      }
      // TASK-319: the upload's size-key pattern is a rule, not data.
      if (name === "SIZE_KEY") {
        expect(value, name).toBeInstanceOf(RegExp);
        continue;
      }
      expect(kind, name).toMatch(/^(?:schema|value-set|function)$/);
    }
  });

  /**
   * The read API's exports are functions over a provider, so the shape AC-2 forbids — an exported
   * *object* holding the dataset or a data source — is what is checked here: no export answers a
   * provider method, and no export is the dataset itself.
   */
  it("exports no object that is a provider or the dataset", () => {
    for (const [name, value] of Object.entries(catalog)) {
      if (typeof value !== "object" || value === null) continue;
      for (const method of [
        "products",
        "tiers",
        "categories",
        "occasions",
        "addons",
        "countryPrices",
        "addonCountryPrices",
        "fxRates",
        "flags",
      ]) {
        expect(Object.keys(value), `${name}.${method}`).not.toContain(method);
      }
      // The rule ids (TASK-297) and the upload's column definitions and ids (TASK-319) pass 20
      // entries; they describe the editor's rules, not the catalogue dataset.
      if (
        [
          "RULE_IDS",
          "IMPORT_COLUMNS",
          "IMPORT_COLUMN_IDS",
          "IMPORT_RULES",
        ].includes(name)
      ) {
        continue;
      }
      expect(Array.isArray(value) && value.length > 20, name).toBe(false);
    }
  });

  /**
   * Until TASK-063 the barrel exported schemas only, so its import graph reached neither the
   * providers nor the dataset. A read function has to read something, so from TASK-063 the graph
   * necessarily reaches the composition root — and AC-2's claim is about the **export list**
   * ("the barrel exports no provider object, no dataset path and no database symbol"), which the
   * two tests above pin. What stays a graph invariant is narrower and still meaningful: the
   * authored `*.data.ts` files are reachable **only** through `static/index.ts`, so nothing but
   * the static provider can read the dataset directly and TASK-070's swap has one file to replace.
   */
  it("reads the authored dataset only through the static provider", () => {
    const reached = reachableFrom(`${moduleDir}/index.ts`);

    expect(reached.files).toContain(`${moduleDir}/providers.ts`);
    // Scoped to **this module's** files, which is what the invariant says: TASK-070 replaces one
    // file *here*. From TASK-107 the graph also reaches `modules/geo` (spec 008 §2 needs 007's
    // occasion calendar), and `geo/corridor.ts` reads `occasions.data.ts` for its own reasons
    // (spec 007, TASK-089/091) — a fact about that module, not a second reader of the catalogue
    // inside this one.
    for (const file of reached.files.filter((path) =>
      path.startsWith(`${moduleDir}/`),
    )) {
      for (const specifier of specifiersOf(sourceOf(file))) {
        if (!specifier.includes("config/catalogue")) continue;
        // The invariant is about the **authored dataset** — the `*.data.ts` files — and nothing
        // else under `config/catalogue/`: `schemas.ts` is the closed facet value sets and record
        // types the read API and the providers are typed against, and `projections.ts` is the
        // pure row projections `seed/schema/` shares with them. Matched on the specifier with its
        // extension stripped, because a file reached through `seed/` spells it with one
        // (TASK-107: `modules/geo` → `seed/schema/catalogue.ts` → `config/catalogue/*.ts`).
        if (!/config\/catalogue\/[^/]+\.data(?:\.ts)?$/.test(specifier))
          continue;
        expect(
          file,
          `${file} imports the dataset directly (${specifier})`,
        ).toBe(`${moduleDir}/static/index.ts`);
      }
    }
  });

  it("imports no database client, ORM or driver anywhere in the module outside `db/`", () => {
    expect(findDatabaseImports(repoRoot, [moduleDir])).toEqual([]);
  });

  it("reads no `DATABASE_URL` and names no database package in any module file outside `db/`", () => {
    const outsideDb = moduleFiles.filter(
      (file) => !file.startsWith(`${moduleDir}/db/`),
    );
    expect(outsideDb.length).toBeLessThan(moduleFiles.length);
    for (const file of outsideDb) {
      const source = sourceOf(file);
      expect(source, file).not.toContain("DATABASE_URL");
      for (const specifier of specifiersOf(source)) {
        expect(specifier, file).not.toMatch(
          /^(?:drizzle|pg|postgres|@neondatabase)(?:$|[-/.])/,
        );
        expect(specifier, file).not.toMatch(/lib\/db(?:$|[/.])/);
      }
    }
  });
});

describe("the module ships zero client JavaScript (AC-3, T-01)", () => {
  it('carries no `"use client"` directive in any file', () => {
    for (const file of moduleFiles) {
      expect(sourceOf(file), file).not.toMatch(/^\s*["']use client["']/m);
    }
  });

  /**
   * The inverse direction, which is the one that actually costs bytes: a client component that
   * imports the module would pull it — and zod — into a browser chunk. Every `"use client"` file
   * in `src/` plus `src/app/global-error.tsx` (attached by Next to every document) is an entry
   * point, and none of them may reach the module. The budget has 1 434 B of headroom, so AC-3's
   * measurement is ±0 B rather than "small".
   */
  it("is not reachable from any client entry point in the repository", () => {
    const clientEntryPoints = [
      ...walkDir("src").filter((file) =>
        /^\s*["']use client["']/m.test(sourceOf(file)),
      ),
      "src/app/global-error.tsx",
    ];
    expect(clientEntryPoints.length).toBeGreaterThan(0);

    for (const entry of clientEntryPoints) {
      const reached = reachableFrom(entry);
      const leak = reached.files.find((file) =>
        file.startsWith(`${moduleDir}/`),
      );

      expect(leak === undefined ? null : `${entry} -> … -> ${leak}`).toBeNull();
    }
  });

  it("has a walker that would see a leak, so a green result means something", () => {
    // The guard on the guard: the barrel does reach `@/modules/i18n`, two hops from the schemas.
    const reached = reachableFrom(`${moduleDir}/index.ts`);

    expect(reached.files).toContain("src/modules/i18n/index.ts");
    expect([...reached.packages.keys()]).toContain("zod");
  });
});

describe("the provider seam and its Phase 0 stubs", () => {
  const providers: CatalogProviders = catalogProviders();

  it("composes the four static providers", () => {
    expect(Object.keys(providers).sort()).toEqual([
      "catalogue",
      "flags",
      "fx",
      "price",
    ]);
  });

  it("returns the same shape on every call, so nothing caches a connection", () => {
    expect(Object.keys(catalogProviders())).toEqual(Object.keys(providers));
  });

  it("swaps the composition root for the body of `withCatalogProviders()` only, one swap at a time (TASK-070)", async () => {
    const other: CatalogProviders = {
      ...providers,
      flags: { flags: () => Promise.resolve([]) },
    };
    const seen = await withCatalogProviders(other, async () => {
      await expect(
        withCatalogProviders(providers, () => Promise.resolve(null)),
      ).rejects.toThrow(/one swap at a time/u);
      return catalogProviders();
    });
    expect(seen.flags).toBe(other.flags);
    expect(catalogProviders().flags).toBe(providers.flags);
    expect(catalogProviders()).not.toBe(catalogProviders());

    await expect(
      withCatalogProviders(other, () => Promise.reject(new Error("boom"))),
    ).rejects.toThrow("boom");
    expect(catalogProviders().flags).toBe(providers.flags);
  });

  /**
   * TASK-061 authored the catalogue half of the dataset and TASK-062 the price half, so all eight
   * provider reads now resolve. The counts are `plan/10` §2.1's and §2.3's and are asserted in
   * full by `tests/unit/catalogue-dataset.test.ts` and `tests/unit/catalogue-prices.test.ts`;
   * here they are the seam's own check that a provider hands over the authored rows and nothing
   * else.
   */
  const authored: readonly [
    string,
    () => Promise<readonly unknown[]>,
    number,
  ][] = [
    ["catalogue.products", () => providers.catalogue.products(), 84],
    ["catalogue.tiers", () => providers.catalogue.tiers(), 236],
    ["catalogue.categories", () => providers.catalogue.categories(), 23],
    ["catalogue.occasions", () => providers.catalogue.occasions(), 32],
    ["catalogue.addons", () => providers.catalogue.addons(), 6],
    // 1 652 retail rows (236 tiers x 7 destinations) + 1 680 dated surcharge rows: 84 products x
    // 2 peak days x 7 destinations, plus one open-ended Sunday row per product for the **six**
    // destinations that price a Sunday at all. PL, the one `live` destination, has no agreed
    // `country.sunday_delivery`, so it carries none (spec 004 §14 A19; TASK-120) — TASK-062.
    // Spec 024 §5.1 (TASK-496): the peak-day rows moved to `seed/data/calendar-days.json`.
    ["price.countryPrices", () => providers.price.countryPrices(), 2156],
    [
      "price.addonCountryPrices",
      () => providers.price.addonCountryPrices(),
      42,
    ],
    // One committed euro-base ECB snapshot, one row per configured quote currency.
    ["fx.fxRates", () => providers.fx.fxRates(), 10],
    // One `addon.wine.{country}` row per configured country, every one off (TASK-064), plus one
    // `currency.{code}` row per configured currency — EUR, GBP and PLN on (TASK-067, §13 Q11).
    [
      "flags.flags",
      () => providers.flags.flags(),
      COUNTRIES.length + CURRENCIES.length,
    ],
  ];

  for (const [member, call, count] of authored) {
    it(`hands over the authored dataset: ${member}()`, async () => {
      await expect(call()).resolves.toHaveLength(count);
    });
  }

  it("hands over every authored row unfiltered, so the price history reaches its reader (plan/07 §2.1)", async () => {
    // A provider is a data source: the superseded rows are what makes the Omnibus Art. 6a
    // 30-day-lowest figure derivable, so filtering for `activeTo === null` here would remove the
    // only reason the history is stored.
    const rows = await providers.price.countryPrices();

    expect(rows).toEqual(COUNTRY_PRICES);
  });
});

describe("PricePointSchema refuses a price without VAT or delivery", () => {
  const surcharge = {
    kind: "sunday",
    amountMinor: 400,
    currency: "PLN",
    appliesFrom: "2026-10-04",
    appliesTo: "2026-10-04",
    labelKey: "catalog.surcharge.sunday",
  } as const;

  const point = {
    amountMinor: 16_092,
    currency: "PLN",
    vatRateBp: 800,
    vatAmountMinor: 1192,
    netAmountMinor: 14_900,
    deliveryIncluded: true,
    surcharges: [surcharge],
    activeFrom: "2026-09-01",
    activeTo: null,
    priceVersion: "cp_0001",
  } as const;

  it("accepts an all-in gross price whose parts add up", () => {
    expect(catalog.PricePointSchema.parse(point)).toMatchObject({
      amountMinor: 16_092,
      deliveryIncluded: true,
    });
  });

  it("rejects `deliveryIncluded: false`", () => {
    expect(
      catalog.PricePointSchema.safeParse({ ...point, deliveryIncluded: false })
        .success,
    ).toBe(false);
  });

  it("rejects a missing `deliveryIncluded`", () => {
    const withoutDelivery: Record<string, unknown> = { ...point };
    delete withoutDelivery.deliveryIncluded;

    expect(catalog.PricePointSchema.safeParse(withoutDelivery).success).toBe(
      false,
    );
  });

  it("rejects net + VAT ≠ gross, by a single minor unit", () => {
    const result = catalog.PricePointSchema.safeParse({
      ...point,
      vatAmountMinor: 1191,
    });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("amountMinor");
  });

  it("rejects a float amount, a negative amount and an unknown currency", () => {
    for (const invalid of [
      { ...point, amountMinor: 160.92 },
      { ...point, netAmountMinor: -14_900 },
      { ...point, currency: "XXX" },
      { ...point, vatRateBp: 10_001 },
      { ...point, activeFrom: "01/09/2026" },
      { ...point, priceVersion: "" },
      { ...point, extra: true },
    ]) {
      expect(
        catalog.PricePointSchema.safeParse(invalid).success,
        JSON.stringify(invalid).slice(0, 60),
      ).toBe(false);
    }
  });

  it("keeps the surcharge a dated row with a message key, not a multiplier", () => {
    expect(catalog.SurchargeSchema.parse(surcharge)).toEqual(surcharge);
    expect([...catalog.surchargeKinds]).toEqual(["sunday", "peak_day"]);
    for (const invalid of [
      { ...surcharge, kind: "percentage" },
      { ...surcharge, amountMinor: 4.5 },
      { ...surcharge, labelKey: "" },
      { ...surcharge, rate: 0.1 },
    ]) {
      expect(
        catalog.SurchargeSchema.safeParse(invalid).success,
        JSON.stringify(invalid).slice(0, 60),
      ).toBe(false);
    }
  });

  it("takes its currency set from src/config/currencies.ts, not a second copy", () => {
    // A currency the registry does not configure is a parse error, which is the property that
    // makes "one money type" true rather than aspirational.
    expect(
      catalog.PricePointSchema.safeParse({ ...point, currency: "PLN" }).success,
    ).toBe(true);
    // USD became a configured (equivalent-only) code with TASK-178 (spec 004 §14 A21 clause 6),
    // so the unconfigured example is now JPY.
    expect(
      catalog.PricePointSchema.safeParse({ ...point, currency: "JPY" }).success,
    ).toBe(false);
  });
});
