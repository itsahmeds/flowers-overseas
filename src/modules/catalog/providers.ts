/**
 * The provider interfaces and the composition root (spec 005 §2 "The no-database seam",
 * §5.2 `providers.ts`, §12, AC-2; TASK-060, TASK-064).
 *
 * Spec 002's provisioning is parked, so the catalogue has to be readable without a database and
 * become database-backed later **without a caller changing**. That is what these interfaces buy:
 *
 *  - a provider is a *data source* — it hands over authored rows and resolves nothing. All the
 *    resolving (one active price per product/country/tier, FX, VAT, availability) is the module's
 *    own, so the static and the database implementations cannot disagree about a price;
 *  - there is exactly one implementation of each in Phase 0 (`./static`), and TASK-070 adds
 *    `./db/*` behind the same interfaces and swaps this composition root — nothing under
 *    `src/app/`, `src/modules/seo/`, `src/modules/ui/` or `src/emails/` changes (AC-27);
 *  - **callers never touch a provider.** Everything outside the module goes through the barrel's
 *    read functions, and `tests/unit/catalog-barrel.test.ts` asserts the barrel exports no
 *    provider object, no dataset path and no database symbol (AC-2). This file is not exported
 *    from `index.ts` and must not be.
 *
 * Every row payload is the dataset's own type: `src/config/catalogue/` is the single authored
 * source (spec 005 §13 Q9, ADR-0017), so narrowing them here to anything else would be a second,
 * unauthored definition of the dataset. TASK-062 filled in the last three — `country_price`,
 * `addon_country_price` and `fx_rate` — in this one place, so the database implementation of
 * TASK-070 has one shape to satisfy rather than three interpretations of one.
 */
import type {
  AddonCountryPriceData,
  AddonData,
  CategoryData,
  CountryPriceData,
  FxRateData,
  OccasionData,
  ProductData,
  ProductTierRecord as ProductTierDataRecord,
} from "@/config/catalogue/schemas";

import { buildDatabaseConfigured } from "@/lib/build-login";
import type { MediaManifest } from "@/modules/ui";
import { appEnvironment } from "@/lib/env.schema";

import { type CmsSource, cmsSourceFor } from "@/config/countries";

import {
  dbCatalogueProvider,
  dbMediaProvider,
  dbPriceProvider,
  dbRankSignalProvider,
  dbSaleabilityProvider,
} from "./db";
import {
  staticCatalogueProvider,
  staticFlagProvider,
  staticFxRateProvider,
  staticMediaProvider,
  staticPriceProvider,
} from "./static";

/** An authored product record, with the six facets of `plan/10` §1.1 as keys (TASK-061). */
export type ProductRecord = ProductData;
/** An authored `product_tier` record — tier key, label key, stems, sort, `isDefault`. */
export type ProductTierRecord = ProductTierDataRecord;
/** An authored category record: which categories exist and which facet each one is. */
export type CategoryRecord = CategoryData;
/** An authored occasion record (`occasion(key, kind)`); the calendar is spec 006/009's. */
export type OccasionRecord = OccasionData;
/** An authored add-on record. No default-selected field exists to narrow (CRD Art. 22, AC-19). */
export type AddonRecord = AddonData;
/**
 * A `country_price` row, active or superseded: the all-in retail price of one (product, tier,
 * destination) or a dated surcharge row (TASK-062). Integer minor units, VAT and delivery
 * included, no buyer dimension (EU 2018/302).
 */
export type CountryPriceRecord = CountryPriceData;
/** An `addon_country_price` row, carrying **its own** `vatRateBp` (§13 Q3, spec 002 §14 A1 (a)). */
export type AddonCountryPriceRecord = AddonCountryPriceData;
/** An `fx_rate` row: euro-base, integer `ratePpm`, dated `asOf`, ECB-sourced (§13 Q2). */
export type FxRateRecord = FxRateData;

/**
 * One resolved feature-flag scope row, in the shape spec 002's `feature_flag` /
 * `feature_flag_scope` pair hands over: a dotted key and whether it is on (spec 005 §12).
 *
 * The module consumes two flag scopes and defines none: `addon.wine.{country}` (alcohol
 * licensing — `plan/10` §1.1 "disabled where unlicensed", `plan/07` §6) and, from TASK-068,
 * `currency.{code}` for the display currencies beyond the Phase 0 three (§13 Q11).
 */
export type FeatureFlagRecord = {
  /** `addon.wine.PL`, `currency.PLN` — dotted, built by one builder, never string-concatenated. */
  readonly key: string;
  readonly enabled: boolean;
};

/**
 * Products, tiers, categories, occasions and add-ons as authored (spec 005 §2). Media links and
 * translations join the interface with spec 006's importer, which owns imagery and descriptions.
 */
export interface CatalogueProvider {
  products(): Promise<readonly ProductRecord[]>;
  tiers(): Promise<readonly ProductTierRecord[]>;
  categories(): Promise<readonly CategoryRecord[]>;
  occasions(): Promise<readonly OccasionRecord[]>;
  addons(): Promise<readonly AddonRecord[]>;
}

/**
 * `country_price` and `addon_country_price` rows, **active and superseded**. The history is not a
 * separate source: a price is corrected by superseding a row, never by updating one, which is what
 * makes the Omnibus Art. 6a 30-day-lowest figure derivable (`plan/07` §2.1, TASK-068).
 */
export interface PriceProvider {
  countryPrices(): Promise<readonly CountryPriceRecord[]>;
  addonCountryPrices(): Promise<readonly AddonCountryPriceRecord[]>;
}

/**
 * `fx_rate` rows by `as_of`. Phase 0 serves one committed ECB snapshot (TASK-062); TASK-071's
 * `fx.refresh` writes real ones. Choosing *which* rate applies, and failing closed past
 * `MAX_FX_AGE_HOURS`, is `pricing/fx.ts`'s (TASK-067), not a provider's.
 */
export interface FxRateProvider {
  fxRates(): Promise<readonly FxRateRecord[]>;
}

/**
 * Feature-flag scope rows (spec 005 §12 "Feature flags").
 *
 * The seam exists so that *reading* a flag is settled now and the *authority* over it moves
 * later: Phase 0 answers from `./static/flags`, and spec 002's `feature_flag_scope` plus spec
 * 012's admin take over inside this module's composition root with **no caller change** — the
 * same bounded deviation from `CLAUDE.md`'s "go-live is a data flip in admin, never a code
 * change" that `src/config/locales.ts` (`isLaunch`) and `src/config/site-links.ts`
 * (`isPublished`) already record while spec 002 is parked.
 *
 * A provider hands over rows and decides nothing: an *absent* key is not "off" here, it is
 * absent, and what an absent key means is `flags.ts`'s single documented rule (closed by
 * default).
 */
export interface FlagProvider {
  flags(): Promise<readonly FeatureFlagRecord[]>;
}

/**
 * One offer a real florist can make and deliver: a non-demo `active` florist with a mapping that
 * can fulfil the product (and size) and coverage in the destination (spec 012b §2.5, F3, AC-39).
 * `tierKey` is `null` for a product sold without sizes.
 */
export interface SaleableOfferRecord {
  readonly sku: string;
  readonly tierKey: string | null;
  readonly countryIso2: string;
}

/** The `saleable_offer` view (spec 012b §5.1 item 3), ids resolved to SKU and ISO code. */
export interface SaleabilityProvider {
  saleableOffers(): Promise<readonly SaleableOfferRecord[]>;
}

/**
 * The shop's photographs as spec 006's media manifest (spec 012b §2.2, §2.7; TASK-524): the seed
 * media file, joined with the approved uploads where the deployment reads the database.
 */
export interface MediaProvider {
  photos(): Promise<MediaManifest>;
}

/** One stored margin band (spec 045 §2.5): a product's place among equally good matches. */
export interface RankBandRecord {
  readonly sku: string;
  readonly countryIso2: string;
  readonly band: 0 | 1 | 2 | 3 | 4;
}

/**
 * `product_rank_signal`'s bands (spec 045 §5.2; TASK-405), already filtered by
 * `ranking.margin_preference`: with the flag off it hands over none.
 */
export interface RankSignalProvider {
  /** Whether `ranking.margin_preference` is on (an unseeded flag reads as off). */
  preferenceOn(): Promise<boolean>;
  rankBands(): Promise<readonly RankBandRecord[]>;
}

/** The provider set the module resolves everything from. */
export interface CatalogProviders {
  readonly catalogue: CatalogueProvider;
  readonly price: PriceProvider;
  readonly fx: FxRateProvider;
  readonly flags: FlagProvider;
}

/** The Phase 0 set: every read from the repository. */
const STATIC_PROVIDERS: CatalogProviders = {
  catalogue: staticCatalogueProvider,
  price: staticPriceProvider,
  fx: staticFxRateProvider,
  flags: staticFlagProvider,
};

/**
 * The cutover's set (spec 012b §2.2, AC-3; TASK-294): products, tiers and prices from Postgres
 * (`./db`, TASK-070). FX stays the committed snapshot until TASK-071's `fx.refresh` writes rates
 * (`./db/fx.ts` says why), and the flag scopes stay `./static/flags` until spec 012's admin owns
 * them, exactly as before the cutover.
 */
const DATABASE_PROVIDERS: CatalogProviders = {
  catalogue: dbCatalogueProvider,
  price: dbPriceProvider,
  fx: staticFxRateProvider,
  flags: staticFlagProvider,
};

/** Where the catalogue and prices come from in an environment (spec 012b AC-3). */
export type CatalogSource = CmsSource;

/**
 * The composition root's rule, `cmsSourceFor()`: `production`, `staging` and `preview` read the
 * database while the deployment carries the build login (`buildDatabaseConfigured()`), and the
 * repository otherwise, as `development` and `test` always do. The country registry reads the same rule
 * (`countryRegistrySourceFor()`), so a deployment never prices from one source and lists
 * destinations from the other. `databaseConfigured` is the test seam.
 */
export function catalogSourceFor(
  environment: string,
  databaseConfigured: boolean = buildDatabaseConfigured(),
): CatalogSource {
  return cmsSourceFor(environment, databaseConfigured);
}

/**
 * The environments where a product is saleable only when a real florist can make it (spec 012b
 * §2.5, §5.2 "`availability()` composes it in `production` and `staging`", AC-39). Not `preview`:
 * it shares the staging database but takes no real order.
 */
export const SALEABILITY_ENVIRONMENTS = ["production", "staging"] as const;

/** The set `catalogSourceFor()` names for `environment`. */
export function providersFor(
  environment: string,
  databaseConfigured: boolean = buildDatabaseConfigured(),
): CatalogProviders {
  return catalogSourceFor(environment, databaseConfigured) === "database"
    ? DATABASE_PROVIDERS
    : STATIC_PROVIDERS;
}

/**
 * The saleability term for `environment` (spec 012b §2.5, AC-39): the `saleable_offer` view in
 * `production` and `staging` while they read the database catalogue, absent everywhere else,
 * where a demo florist's coverage is what the demo shop shows (spec 016's mode pairing) and
 * `isSaleable()` answers `true`. A deployment on the file catalogue (no build login)
 * composes no term, as before the cutover: one switch turns the whole cutover on.
 */
export function saleabilityFor(
  environment: string,
  databaseConfigured: boolean = buildDatabaseConfigured(),
): SaleabilityProvider | undefined {
  return (SALEABILITY_ENVIRONMENTS as readonly string[]).includes(
    environment,
  ) && catalogSourceFor(environment, databaseConfigured) === "database"
    ? dbSaleabilityProvider
    : undefined;
}

/**
 * The media provider for `environment` (spec 012b §2.7; TASK-524): the approved uploads joined to
 * the seed media file wherever `catalogSourceFor()` names the database, the seed media file
 * alone everywhere else, so a build with no database login renders exactly the committed photos.
 */
export function mediaProviderFor(
  environment: string,
  databaseConfigured: boolean = buildDatabaseConfigured(),
): MediaProvider {
  return catalogSourceFor(environment, databaseConfigured) === "database"
    ? dbMediaProvider
    : staticMediaProvider;
}

/**
 * The margin bands for `environment` (spec 045 §2.5; TASK-405): `product_rank_signal` wherever
 * `catalogSourceFor()` names the database, none everywhere else, where every band is 0 because no
 * real florist prices a real bouquet in the repository's catalogue.
 */
export function rankSignalProviderFor(
  environment: string,
  databaseConfigured: boolean = buildDatabaseConfigured(),
): RankSignalProvider | undefined {
  return catalogSourceFor(environment, databaseConfigured) === "database"
    ? dbRankSignalProvider
    : undefined;
}

/** The composition root's margin bands (`rankSignalProviderFor()` of this environment). */
export function rankSignalProvider(): RankSignalProvider | undefined {
  return rankSignalProviderFor(appEnvironment(process.env));
}

/** The composition root's media provider (`mediaProviderFor()` of this environment). */
export function mediaProvider(): MediaProvider {
  return mediaProviderFor(appEnvironment(process.env));
}

/** A saleability term put in place by `withSaleability()`, for the length of its body only. */
let swappedSaleability:
  { provider: SaleabilityProvider | undefined } | undefined;

/** The composition root's saleability term (`saleabilityFor()` of this environment). */
export function saleabilityProvider(): SaleabilityProvider | undefined {
  return swappedSaleability === undefined
    ? saleabilityFor(appEnvironment(process.env))
    : swappedSaleability.provider;
}

/** Run `body` with `provider` as the saleability term (the test seam; never in the barrel). */
export async function withSaleability<T>(
  provider: SaleabilityProvider | undefined,
  body: () => Promise<T>,
): Promise<T> {
  if (swappedSaleability !== undefined) {
    throw new Error(
      "withSaleability() is already swapping; one swap at a time",
    );
  }
  swappedSaleability = { provider };
  try {
    return await body();
  } finally {
    swappedSaleability = undefined;
  }
}

/** A set put in place by `withCatalogProviders()`, for the length of its body only. */
let swapped: CatalogProviders | undefined;

/**
 * The composition root: the single place that decides which implementation the module reads.
 *
 * Spec 012b's cutover (TASK-294, AC-3): the database providers in `production`, `staging` and
 * `preview` once the deployment carries the build login (`buildDatabaseConfigured()`), the
 * repository's otherwise and in `development` and `test` (`catalogSourceFor()`). The swap changes no file outside
 * `src/modules/catalog` (spec 005 AC-27). Once on the database, a read that fails fails the
 * render or the build: no per-read fallback to the files (spec 012b §2.0 item 2).
 */
export function catalogProviders(): CatalogProviders {
  // A fresh object per call, as before the hook existed: a caller that assigned to the answer
  // could otherwise change every later caller's providers.
  return { ...(swapped ?? providersFor(appEnvironment(process.env))) };
}

/**
 * Run `body` with `providers` as the composition root's answer, then restore it (TASK-070).
 *
 * The seam's own test hook, in the precedent of `withTrendingProvider()`: it is how the
 * integration suite prices through the module against the database providers before the cutover
 * selects them. Never exported from the barrel (AC-2): a caller that could swap the providers at
 * runtime would turn the seam into global mutable configuration. Not re-entrant: one swap at a
 * time, which the suite's sequential cases are.
 */
export async function withCatalogProviders<T>(
  providers: CatalogProviders,
  body: () => Promise<T>,
): Promise<T> {
  if (swapped !== undefined) {
    throw new Error(
      "withCatalogProviders() is already swapping the composition root; one swap at a time",
    );
  }
  swapped = providers;
  try {
    return await body();
  } finally {
    swapped = undefined;
  }
}
