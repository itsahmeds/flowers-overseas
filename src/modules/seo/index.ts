/** Public barrel for `seo` (hreflang, canonical, JSON-LD builders, sitemap generators, robots). Owned by: spec 007. */

/**
 * @purpose Indexability rule engine, canonical builder, robots policy, page metadata, JSON-LD builders (spec 007)
 *
 * The only import path for the `seo` module (spec 007 §2, `plan/01` §5; TASK-090).
 *
 * Functions, types and the two constants a caller genuinely needs to *print* (`SITEMAP_PATH`,
 * `CANONICAL_HOST`) — no provider instance, no setter and no mutable registry, for spec 003 AC-3's
 * reason: a caller able to reach one could move the indexability answer at runtime, and the answer
 * is what decides whether a URL is announced to Google.
 *
 * `PAGE_TYPE_POLICY` and `DISALLOWED_PATHS` are exported because they are the *auditable lists*
 * this spec's tests read (a page type that never states its policy, a facet URL that must stay
 * crawlable), and both are frozen-by-convention `readonly` data with no way back into the engine.
 */
export {
  CANONICAL_HOST,
  type DeploymentDescriptor,
  deploymentDescriptor,
  isIndexingEnvironment,
} from "./environment.ts";

export {
  INDEXABILITY_TERMS,
  INDEX_FOLLOW,
  NOINDEX_FOLLOW,
  OPTIONAL_INDEXABILITY_TERMS,
  PAGE_TYPE_POLICY,
  type IndexabilityTerm,
  type IndexabilityTerms,
  type IndexabilityVerdict,
  type OptionalIndexabilityTerm,
  type PageDescriptor,
  type RobotsDirective,
  type SeoPageType,
  indexability,
  indexabilityVerdict,
  pageIndexability,
} from "./indexability.ts";

export {
  type CanonicalOptions,
  absoluteUrl,
  canonicalFor,
  canonicalPath,
  siteOrigin,
} from "./canonical.ts";

export {
  TRANSACTIONAL_PAGE_TYPES,
  TRANSACTIONAL_ROBOTS,
  TRANSACTIONAL_ROBOTS_HEADER,
  TRANSACTIONAL_ROBOTS_HEADERS,
  UNLISTED_ROBOTS_HEADERS,
  TRANSACTIONAL_ROBOTS_META,
  type TransactionalHeaderRule,
  type TransactionalPageType,
  checkoutHeaderRules,
  transactionalMetadata,
  unlistedPageMetadata,
} from "./transactional.ts";

export {
  CHOOSER_LINK_REL,
  DISALLOWED_PATHS,
  SITEMAP_PATH,
  type RobotsPolicy,
  robotsMetadataRoute,
  robotsPolicy,
  robotsTxt,
} from "./robots.ts";

// The sitemap tree (spec 007 §2 "Sitemaps", AC-13 / AC-14; TASK-094). Functions, the two caps
// and the child list only: membership is `pageIndexability()`'s verdict, and nothing exported
// here lets a caller add a URL the engine did not announce.
export {
  SITEMAP_CHILDREN,
  SITEMAP_INDEX_PATH,
  SITEMAP_LOCALE_INDEX,
  type SitemapChild,
  type SitemapParams,
  SitemapParamsSchema,
  isSitemapChild,
  localeSitemapChildren,
  localeSitemapDocument,
  localeSitemapIndexPath,
  sitemapChildDocument,
  sitemapChildEntries,
  sitemapChildPath,
  sitemapDocumentFor,
  sitemapIndexDocument,
  sitemapIndexEntries,
  sitemapLocales,
  sitemapNameOf,
} from "./sitemap/index.ts";

export {
  SITEMAP_BYTE_CAP,
  SITEMAP_CACHE_CONTROL,
  SITEMAP_CONTENT_TYPE,
  SITEMAP_URL_CAP,
  type SitemapAlternate,
  SitemapAlternateSchema,
  type SitemapEntry,
  SitemapEntrySchema,
  type SitemapIndexEntry,
  SitemapIndexEntrySchema,
  type LastmodSources,
  escapeXml,
  lastmodOf,
  sitemapIndexXml,
  urlSetXml,
} from "./sitemap/xml.ts";

export { corridorSitemapEntries } from "./sitemap/corridors.ts";

// Spec 008's two listing children (§6 "Sitemap membership", AC-19; TASK-116): each is its
// page-type list applied to `listingPages()` and the page's own verdict.
export {
  CATEGORY_SITEMAP_PAGE_TYPES,
  categorySitemapEntries,
} from "./sitemap/categories.ts";
export type { ListingSitemapPageType } from "./sitemap/listings.ts";
export {
  OCCASION_SITEMAP_PAGE_TYPES,
  occasionSitemapEntries,
} from "./sitemap/occasions.ts";
// Spec 009's product child (AC-19; TASK-131): the PDP existence set and its bare URL's verdict.
export { productSitemapEntries } from "./sitemap/products.ts";
// Spec 044's blog (TASK-322): its sitemap child, its head and its schema, from plain inputs the
// route reads from the blog and hands in.
export {
  type EditorialSitemapPage,
  editorialEntriesOf,
} from "./sitemap/editorial.ts";
export {
  type BlogHeadInput,
  type BlogPostSchemaInput,
  blogAlternates,
  blogIndexJsonLd,
  blogPageMetadata,
  blogPageVerdict,
  blogPostJsonLd,
} from "./blog-head.ts";
export { type BlogPostingInput, blogPosting } from "./schema/blogPosting.ts";

export {
  STATIC_SITEMAP_PAGE_TYPES,
  type StaticSitemapPageType,
  staticSitemapEntries,
} from "./sitemap/statics.ts";

/** An info page's `<head>` and JSON-LD (spec 041 AC-18, AC-19; TASK-182). */
export {
  infoPageHreflangPaths,
  infoPageJsonLd,
  infoPageMetadata,
} from "./info-page-head.ts";

export {
  SEO_DESCRIPTION_MAX_LENGTH,
  SEO_TITLE_MAX_LENGTH,
  type PageMetadataInput,
  descriptionWithin,
  hreflangLanguages,
  pageMetadata,
  robotsMeta,
} from "./metadata.ts";

/**
 * The JSON-LD builders and the element that serialises them (spec 007 §5.2 L65, AC-15, AC-16;
 * TASK-093). Each builder is a projection of a view model: it fetches nothing, decides nothing
 * about indexability, and returns `undefined` when the page has nothing honest to announce.
 */
export {
  JsonLd,
  SCHEMA_CONTEXT,
  type JsonLdNode,
  type JsonLdProps,
  jsonLdDocument,
  jsonLdScript,
  schemaOptions,
} from "./schema/JsonLd.tsx";

export {
  BREADCRUMB_MIN_ITEMS,
  type BreadcrumbCrumb,
  type BreadcrumbLabel,
  breadcrumbList,
} from "./schema/breadcrumbList.ts";

export {
  FAQ_MAX_ITEMS,
  FAQ_MIN_ITEMS,
  type FaqEntry,
  faqPage,
} from "./schema/faqPage.ts";

export { type ItemListEntry, itemList } from "./schema/itemList.ts";

export {
  ORGANIZATION_LOGO_PATH,
  type OrganizationOptions,
  organization,
} from "./schema/organization.ts";

export {
  type ProductOfferInput,
  type ProductOfferOffer,
  productOffer,
} from "./schema/productOffer.ts";

export {
  PRODUCT_REVIEW_ENTRIES_MAX,
  type ProductReviewMarkupInput,
  withProductReviews,
} from "./schema/productReviews.ts";
export { webPage } from "./schema/webPage.ts";
export { webSite } from "./schema/webSite.ts";

/** The Google Merchant feed's vocabulary and serialiser (spec 046 §5.2; TASK-453). Pure. */
export {
  FeedExclusionSchema,
  GOOGLE_FEED_LIMITS,
  GOOGLE_NAMESPACE,
  GOOGLE_PRODUCT_CATEGORY_FRESH_CUT_FLOWERS,
  type FeedExclusion,
  type FeedExclusionReason,
  type FeedGateReason,
  type GoogleAvailability,
  type GoogleFeed,
  type GoogleFeedItem,
  GoogleFeedItemSchema,
  type GoogleFeedKey,
  GoogleFeedKeySchema,
  type GooglePrice,
  availabilityFromSchemaOrg,
  feedExclusionReasons,
  feedGateReasons,
  googleFeedKey,
  googleFeedPath,
} from "./merchant/schemas.ts";
export { googleFeedXml } from "./merchant/xml.ts";
/** The feed parity check's page facts, comparison and sample (spec 046 §5.2; TASK-454). Pure. */
export {
  type FeedCheckOutcome,
  type FeedMismatch,
  type FeedMismatchField,
  FeedMismatchSchema,
  type FetchedItem,
  type ProductPageFacts,
  feedCheckOutcome,
  feedMismatchFields,
  feedPriceMoney,
  itemMismatches,
  productPageFacts,
  verificationSample,
} from "./merchant/verify.ts";
