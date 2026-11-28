/**
 * The Google Merchant feed as a projection of the product page (spec 046 §2, §5.2, AC-2 to AC-15;
 * TASK-453).
 *
 * **One projection.** Every item is built from the product page's own `productView()`, its
 * `productOfferNode()` gate and spec 005's `offerProjection()` of the same view, exactly as
 * `productSchema.ts` builds the JSON-LD: feed price = `Offer.price` = the visible price = the
 * charged price, nothing typed by hand. Membership reuses the sitemap's own verdict,
 * `bareProductPageIndexability()`, so the feed and `products.xml` cannot disagree about a page.
 *
 * **The predicate** is §5.2's, in its order; the first failing term is the reason. Terms 1 to 3
 * (the `merchant.google_feed` flag, `isIndexingEnvironment()`, a real checkout) empty the whole
 * feed and are handed in by the caller (`src/lib/merchant-feed.ts`), because the flag and the
 * checkout mode are other modules' reads. `previewGoogleFeed()` skips those three and asks the
 * indexability verdict as the indexing environment would, every other term unchanged; it is
 * reached from admin only.
 *
 * Countries and locales are data: a pair is eligible when the destination is `live` and the launch
 * locale's default currency is the destination's own (§2 item 1), so every feed price is native.
 */
import { TRADING_NAME } from "@/config/company.data";
import {
  type CountryIso2,
  activeCountries,
  countryConfig,
  isCountryIso2,
} from "@/config/countries";
import {
  PRICE_LITERAL_PATTERN,
  relayMatches,
  stripMarkup,
} from "@/config/honesty";
import { type LocaleCode, launchLocales, localeConfig } from "@/config/locales";
import {
  CANONICAL_HOST,
  type DeploymentDescriptor,
  type FeedExclusion,
  type FeedExclusionReason,
  type FeedGateReason,
  GOOGLE_FEED_LIMITS,
  GOOGLE_PRODUCT_CATEGORY_FRESH_CUT_FLOWERS,
  type GoogleFeed,
  type GoogleFeedItem,
  GoogleFeedItemSchema,
  GoogleFeedKeySchema,
  absoluteUrl,
  availabilityFromSchemaOrg,
  googleFeedKey,
  isIndexingEnvironment,
  siteOrigin,
} from "@/modules/seo";

import {
  type ProductView,
  bareProductPageIndexability,
  productView,
} from "./product";
import {
  type GalleryImage,
  galleryImages,
  productOfferNode,
} from "./productSchema";
import { offerProjection } from "./pricing/project";
import { catalogProviders } from "./providers";
import { getProduct, listProducts } from "./read";

/** The smallest side Google's Shopping surfaces accept for a product photograph (§13 Q3). */
export const FEED_IMAGE_MIN_SIDE = 800;

/** `media_asset.source` values that are real photographs (§13 Q3): AI imagery never enters. */
const REAL_PHOTO_SOURCES: readonly string[] = ["photo", "partner"];

/** The whole-feed facts the caller reads: the country's flag and whether a buyer can really pay. */
export interface GoogleFeedFlags {
  readonly feedOn: boolean;
  readonly checkoutReal: boolean;
}

export interface GoogleFeedOptions {
  readonly deployment: DeploymentDescriptor;
  readonly flags: GoogleFeedFlags;
  /** Legal names and codes of every non-demo florist: none may reach Google (AC-15). */
  readonly floristTerms: readonly string[];
  readonly now?: Date;
}

/** The three whole-feed gates as states, the first closed one, the items and the exclusions. */
export interface GoogleFeedBuild {
  readonly feedKey: string;
  readonly preview: boolean;
  readonly gates: {
    readonly feedOn: boolean;
    readonly indexingEnvironment: boolean;
    readonly checkoutReal: boolean;
  };
  readonly closedBy: FeedGateReason | null;
  readonly items: readonly GoogleFeedItem[];
  readonly exclusions: readonly FeedExclusion[];
}

/* -------------------------------------------------------------------------- */
/* Eligibility (AC-2)                                                          */
/* -------------------------------------------------------------------------- */

/** The currency of each destination's active retail price rows. */
async function destinationCurrencies(): Promise<ReadonlyMap<string, string>> {
  const currencies = new Map<string, string>();
  for (const row of await catalogProviders().price.countryPrices()) {
    if (row.surchargeKind === null && row.activeTo === null) {
      currencies.set(row.countryIso2, row.currency);
    }
  }
  return currencies;
}

/** One eligible pair. */
interface FeedPair {
  readonly key: string;
  readonly iso2: CountryIso2;
  readonly locale: LocaleCode;
}

async function eligiblePairs(): Promise<readonly FeedPair[]> {
  const currencies = await destinationCurrencies();
  return activeCountries().flatMap((country) => {
    const iso2 = country.iso2;
    if (country.status !== "live" || !isCountryIso2(iso2)) return [];
    return launchLocales
      .filter(
        (locale) =>
          localeConfig(locale).currencyDefault === currencies.get(iso2),
      )
      .map((locale) => ({ key: googleFeedKey(iso2, locale), iso2, locale }));
  });
}

/** Every eligible feed key: live destinations × launch locales quoting the native currency. */
export async function eligibleFeedKeys(): Promise<readonly string[]> {
  return (await eligiblePairs()).map((pair) => pair.key);
}

async function eligiblePair(feedKey: string): Promise<FeedPair | undefined> {
  const parsed = GoogleFeedKeySchema.safeParse(feedKey);
  if (!parsed.success) return undefined;
  return (await eligiblePairs()).find((pair) => pair.key === parsed.data.key);
}

/* -------------------------------------------------------------------------- */
/* The per-product terms (4 to 11) and the attribute mapping                  */
/* -------------------------------------------------------------------------- */

/** Markup stripped and whitespace collapsed: the text a buyer reads. */
function plainText(text: string): string {
  return stripMarkup(text).replaceAll(/\s+/gu, " ").trim();
}

/** Term 10 for one text (AC-8, AC-15). */
function copyAccepted(
  text: string,
  limit: number,
  locale: string,
  floristTerms: readonly string[],
): boolean {
  if (text === "" || text.length > limit) return false;
  if (relayMatches(text, locale).length > 0) return false;
  if (PRICE_LITERAL_PATTERN.test(text)) return false;
  const lower = text.toLocaleLowerCase(locale);
  return !floristTerms.some(
    (term) =>
      term.trim() !== "" && lower.includes(term.toLocaleLowerCase(locale)),
  );
}

/** A real photograph, by its asset's source. */
function isRealPhoto(image: GalleryImage): boolean {
  return REAL_PHOTO_SOURCES.includes(image.asset.source);
}

/** An image URL made absolute against the site, for the slots served from the site origin. */
function absoluteImageUrl(src: string, siteUrl: string): string {
  return new URL(src, siteOrigin(siteUrl)).href;
}

/**
 * The longest run of consecutive weekdays with no delivery, read round the week, from the
 * country's weekly schedule (the data the date picker reads).
 */
export function longestNonDeliveryRun(deliveryDays: readonly number[]): number {
  const delivers = new Set(deliveryDays);
  let longest = 0;
  for (let start = 1; start <= 7; start += 1) {
    let run = 0;
    while (run < 7 && !delivers.has(((start - 1 + run) % 7) + 1)) run += 1;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** Transit days (AC-12): 0 with same-day delivery (a printed cutoff) else 1; max 1 + the gap. */
function transitTimes(
  view: ProductView,
  iso2: CountryIso2,
): { readonly min: number; readonly max: number } | undefined {
  const operations = countryConfig(iso2).operations;
  if (operations === undefined) return undefined;
  const weekly = [
    ...operations.deliveryDays,
    ...(operations.sundayDelivery === "always" ? [7] : []),
  ];
  return {
    min: view.delivery.cutoffLocal === undefined ? 1 : 0,
    max: 1 + longestNonDeliveryRun(weekly),
  };
}

type ItemOutcome =
  { readonly item: GoogleFeedItem } | { readonly reason: FeedExclusionReason };

/** The page's verdict as the indexing environment would give it: the preview's term 5. */
const INDEXING_DEPLOYMENT: DeploymentDescriptor = {
  environment: "production",
  siteUrl: `https://${CANONICAL_HOST}`,
};

/** Terms 4 to 11 for one product, then the item (§5.2's order and mapping). */
async function feedItem(
  sku: string,
  pair: FeedPair,
  options: GoogleFeedOptions,
  verdictDeployment: DeploymentDescriptor,
): Promise<ItemOutcome> {
  const { deployment, floristTerms } = options;
  const identity = { locale: pair.locale, countryIso: pair.iso2, sku };
  const product = await getProduct(sku);
  const page = await productView(identity, {
    parameterised: false,
    deployment,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  if (product === null || page === undefined) {
    return { reason: "page_not_published" };
  }

  const verdict = await bareProductPageIndexability(
    identity,
    verdictDeployment,
  );
  if (!verdict.indexable) return { reason: "not_indexable" };
  const view: ProductView = {
    ...page,
    indexability: {
      indexable: verdict.indexable,
      directive: verdict.directive,
    },
  };

  const canonical = { baseUrl: deployment.siteUrl };
  const offer = offerProjection(view.price);
  const transit = transitTimes(view, pair.iso2);
  if (
    productOfferNode(view, canonical) === undefined ||
    offer === null ||
    transit === undefined
  ) {
    return { reason: "no_offer" };
  }

  const currency = view.price.destinationCurrencyPrice.currency;
  if (view.fx.state !== "native" || offer.priceCurrency !== currency) {
    return { reason: "not_native_price" };
  }

  const availability = availabilityFromSchemaOrg(offer.availability);
  if (availability === undefined) return { reason: "availability_unsupported" };

  const [hero, ...thumbs] = galleryImages(view);
  if (hero === undefined || !isRealPhoto(hero))
    return { reason: "no_real_photo" };
  if (Math.min(hero.width, hero.height) < FEED_IMAGE_MIN_SIDE) {
    return { reason: "image_too_small" };
  }

  const title = plainText(view.product.name);
  const description = plainText(view.description?.text ?? "");
  if (
    !copyAccepted(title, GOOGLE_FEED_LIMITS.title, view.locale, floristTerms) ||
    !copyAccepted(
      description,
      GOOGLE_FEED_LIMITS.description,
      view.locale,
      floristTerms,
    )
  ) {
    return { reason: "copy_rejected" };
  }

  const id = `${sku}.${pair.iso2}.${pair.locale}`;
  if (id.length > GOOGLE_FEED_LIMITS.id) return { reason: "id_too_long" };

  const price = { value: offer.price, currency: offer.priceCurrency };
  const item: GoogleFeedItem = {
    id,
    title,
    description,
    link: absoluteUrl(view.path, canonical),
    imageLink: absoluteImageUrl(hero.fallbackSrc, deployment.siteUrl),
    additionalImageLinks: thumbs
      .filter(isRealPhoto)
      .slice(0, GOOGLE_FEED_LIMITS.additionalImages)
      .map((image) => absoluteImageUrl(image.fallbackSrc, deployment.siteUrl)),
    availability,
    price,
    brand: TRADING_NAME,
    condition: "new",
    identifierExists: "no",
    googleProductCategory: GOOGLE_PRODUCT_CATEGORY_FRESH_CUT_FLOWERS,
    productType: `${product.productType} > ${product.primaryFlower}`,
    shipping: {
      country: pair.iso2,
      price: { value: "0.00", currency: price.currency },
      minHandlingTime: 0,
      maxHandlingTime: 0,
      minTransitTime: transit.min,
      maxTransitTime: transit.max,
    },
    ...(view.delivery.cutoffLocal === undefined ||
    view.delivery.timeZone === undefined
      ? {}
      : {
          handlingCutoff: {
            time: view.delivery.cutoffLocal,
            timeZone: view.delivery.timeZone,
          },
        }),
    shipsFromCountry: pair.iso2,
  };
  return { item: GoogleFeedItemSchema.parse(item) };
}

/* -------------------------------------------------------------------------- */
/* The feed, and its preview                                                   */
/* -------------------------------------------------------------------------- */

/** The first closed whole-feed gate, in §5.2's order, or `null`. */
function firstClosedGate(
  gates: GoogleFeedBuild["gates"],
): FeedGateReason | null {
  if (!gates.feedOn) return "flag_off";
  if (!gates.indexingEnvironment) return "not_indexing_environment";
  if (!gates.checkoutReal) return "checkout_not_real";
  return null;
}

async function feedFor(
  pair: FeedPair,
  options: GoogleFeedOptions,
  preview: boolean,
): Promise<GoogleFeedBuild> {
  const gates = {
    feedOn: options.flags.feedOn,
    indexingEnvironment: isIndexingEnvironment(options.deployment),
    checkoutReal: options.flags.checkoutReal,
  };
  const closedBy = firstClosedGate(gates);
  const items: GoogleFeedItem[] = [];
  const exclusions: FeedExclusion[] = [];
  if (closedBy === null || preview) {
    const verdictDeployment = preview
      ? INDEXING_DEPLOYMENT
      : options.deployment;
    for (const product of await listProducts({ countryIso: pair.iso2 })) {
      const outcome = await feedItem(
        product.sku,
        pair,
        options,
        verdictDeployment,
      );
      if ("item" in outcome) items.push(outcome.item);
      else exclusions.push({ sku: product.sku, reason: outcome.reason });
    }
  }
  return { feedKey: pair.key, preview, gates, closedBy, items, exclusions };
}

/**
 * The public feed of `feedKey`, or `undefined` when the key is malformed or not eligible (the
 * route's 404). Zero items while any whole-feed gate is closed (AC-3 to AC-5).
 */
export async function buildGoogleFeed(
  feedKey: string,
  options: GoogleFeedOptions,
): Promise<GoogleFeedBuild | undefined> {
  const pair = await eligiblePair(feedKey);
  return pair === undefined ? undefined : feedFor(pair, options, false);
}

/**
 * The admin preview of `feedKey` (§5.2): the three whole-feed gates reported as states and not
 * applied, the page verdict asked as the indexing environment would, every other term the page's
 * own. Labelled `preview`; the public route cannot reach it.
 */
export async function previewGoogleFeed(
  feedKey: string,
  options: GoogleFeedOptions,
): Promise<GoogleFeedBuild | undefined> {
  const pair = await eligiblePair(feedKey);
  return pair === undefined ? undefined : feedFor(pair, options, true);
}

/** The RSS channel around a build's items: the brand, the site, the feed key. */
export function googleFeedDocument(
  build: GoogleFeedBuild,
  deployment: DeploymentDescriptor,
): GoogleFeed {
  return {
    title: TRADING_NAME,
    link: siteOrigin(deployment.siteUrl),
    description: `${TRADING_NAME} ${build.feedKey}`,
    items: build.items,
  };
}
