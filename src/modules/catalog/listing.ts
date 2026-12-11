/**
 * The listing view model and the existence set (spec 008 §2, §5.2 `catalog/listing.ts`, §6, §11,
 * **AC-3** and **AC-14**, T-03 / T-14 / T-31; §12 task 3; TASK-107).
 *
 * Three things live here and nothing else does.
 *
 * **1. The existence set.** Spec 008 §2's six rules, as data: `listingExists()` answers for one
 * page and `listingPages()` enumerates every page that exists, so `generateStaticParams`
 * (TASK-109…112), the sitemap builders (TASK-116), the link renderers and the e2e crawl get the
 * *same* answer about the same URL. The rule is **structural, not a runtime branch** (§2): a page
 * that fails it has no URL at all and 404s, rather than rendering a thin `noindex` page for a
 * crawler to find. `PRODUCT_COUNT_FLOOR` is the one named constant §13 Q7 rules on (6, applied to
 * *existence*); the shop root's "≥1 product deliverable there" is a non-empty list rather than a
 * second threshold, because a second number is a second thing to get wrong.
 *
 * Spec 008 §14 **A1** is the one clause a reader trips on: an **evergreen** occasion (birthday,
 * sympathy, wedding …) has no `occasion_country` row by design, so its hub exists when the
 * occasion has ≥1 product in ≥1 published country. A **seasonal** occasion keeps the row-based
 * rule ("observed in ≥1 published country"). Both clauses are read by the hub's rule below, which
 * is why the fourteen evergreen hubs exist without a synthetic observance row being fabricated.
 *
 * **2. The view model.** `listingView()` is the **single** input to the page, the JSON-LD builders
 * and the sitemap row (§5.2, spec 007's `corridorView()` precedent): structured data is incapable
 * of describing something the page does not render, because there is only one projection and
 * T-31 pins that no second one appears. It carries no user-facing literal — headings are message
 * keys with values, crumbs are message keys (spec 007's `CorridorCrumb` shape), and the only
 * strings in it are **authored copy** (the founder's names and hub intros), which is content and
 * not chrome (`plan/02` §12).
 *
 * **3. The six `PageDescriptor` registrations.** `listingDescriptor()` gathers the terms of spec
 * 008 §6 and hands them to spec 007's `pageIndexability()`. **No `noindex` branch is written
 * here** (AC-14): the directive, the sitemap membership and the rendered meta all come from that
 * one engine, and the six page types are registered in `PAGE_TYPE_POLICY` rather than branched on
 * at a call site.
 *
 * ## Money, order and honesty
 *
 * - Every price comes from `priceProjection()` / `fromPriceProjection()`: the card shows the
 *   **default tier's** all-in `displayPrice` (a payable configuration, so "price shown = price
 *   charged" holds without a qualifier), and the one "from" price in the model is the category
 *   tile's (§2, §8).
 * - A **destination-less hub carries no money at all** (§2, §8, 005 §13 Q10). That is enforced by
 *   the type: hub items are `HubCardView`, which is `ProductCardView` without `price` and
 *   `priceLabelKey`, so a projection cannot hand a renderer a price the page may not show.
 * - The **default order** of a country listing is "Our order" (spec 045 §2.5 and §14
 *   A-orchestrator-2026-12-09f): the margin band high first, then an approved photograph, then
 *   spec 005's curation (`curatedProducts()`, the locale's collation of the product name), then
 *   SKU. A hub reads no band. Each page's "How we sort" names the criteria its order uses
 *   (`marginInOrder`), and nothing calls the order a bestseller list (§8, §13 Q3).
 * - Nothing here can express a rating, a badge, a delivery-timing claim or an add-to-basket:
 *   `ProductCardViewSchema` has no field for one (TASK-108), and this module adds none.
 *
 * ## Shape of the reads
 *
 * Spec 008 §5.2 calls `listingExists()` "pure and synchronous over the providers". It is pure —
 * same data in, same answer out, no clock, no environment, no I/O — but spec 005's read API is
 * `async` (`countProductsIn`, `listProducts`, `priceProjection` all return promises, because
 * TASK-070 swaps the static provider for Postgres behind them), so every function here is `async`
 * too. Making it synchronous would mean re-reading the dataset outside the provider seam, which
 * is the one thing spec 005 §5.2 forbids. `pnpm check:no-db` covers this file.
 */
import { manifestAdmits, manifestInForce } from "@/lib/existence";
import { z } from "zod";

import { HUB_PAGE_SIZE, PRICE_BAND_KEYS } from "@/config/commerce";
import {
  type CountryIso2,
  COUNTRY_CODES,
  countryConfig,
  deliveryDatesOpen,
  isCountryIso2,
  isGuidePublished,
} from "@/config/countries";
import {
  LISTING_REGISTERS,
  categoryPresentation,
  occasionPresentation,
} from "@/config/catalogue/listing-presentation";
import {
  type CategoryKind,
  type ProductType,
  CATALOGUE_LOCALE,
  colours,
} from "@/config/catalogue/schemas";
import { type LocaleCode, LOCALES, isLocaleCode } from "@/config/locales";
import {
  type ListingLinkPageType,
  isPublished,
  listingLinkId,
} from "@/config/site-links";
import { writeStepSummaryStdout } from "@/lib/step-summary";
import {
  type CorridorState,
  type OccasionCalendarRow,
  committedOccasionCalendar,
  corridorIso2ForSlug,
  corridorPageExists,
  corridorSlug,
  corridorState,
  deliveryWindow,
  destinationsHubHref,
  nextDeliverySlots,
  nextOccurrenceDates,
  upcomingOccasions,
} from "@/modules/geo";
import {
  type ListingTarget,
  MoneySchema,
  listingPath,
  localePath,
  productPath,
  sortBy,
} from "@/modules/i18n";
import {
  type DeploymentDescriptor,
  type IndexabilityVerdict,
  type PageDescriptor,
  INDEX_FOLLOW,
  NOINDEX_FOLLOW,
  deploymentDescriptor,
  pageIndexability,
} from "@/modules/seo";
import {
  type CategoryTileView,
  type ChipLinkView,
  type HubCardView,
  type MediaManifest,
  type ProductCardView,
  CategoryTileViewSchema,
  ChipLinkViewSchema,
  HubCardViewSchema,
  ProductCardViewSchema,
  altFor,
  assetsForProduct,
  isDisplayable,
  photoFirst,
} from "@/modules/ui";

import { copyRow, copyRows } from "./copy";
import { orderedCountryCodes } from "./country-order";
import { ourOrder } from "./our-order";
import { catalogPhotos } from "./photos";
import { type PriceBands, bandOf, priceBands } from "./price-bands";
import { priceEquivalents } from "./pricing/equivalents";
import { fromPriceProjection, priceProjection } from "./pricing/project";
import { resolvePrice } from "./pricing/resolve";
import { marginPreferenceOn, rankBandsFor } from "./rank-bands";
import {
  countProductsFor,
  countProductsIn,
  curatedProducts,
  defaultTier,
  getCategory,
  getOccasion,
  listProducts,
} from "./read";
import {
  DestinationIsoSchema,
  IsoDateSchema,
  ListingParamsSchema,
  ListingPageTypeSchema,
  LocaleCodeSchema,
  PrebuildCountSchema,
} from "./schemas";
import { type CoreRangeEntry, coreRange, localSpecialSkus } from "./shop";
import { slugFor } from "./slugs";
import type {
  Category,
  IsoDate,
  ListingFacets,
  ListingPageType,
  ListingSort,
  Occasion,
  Product,
} from "./types";

/* -------------------------------------------------------------------------- */
/* The two numbers (spec 008 §2, §13 Q7; §5.4 "page size 12").                */
/* -------------------------------------------------------------------------- */

/**
 * The product-count floor of `plan/02` §4.1, applied to **existence** (spec 008 §13 Q7, resolved).
 *
 * One named constant, read by one predicate, so raising it is a data flip and a category with
 * five products has no URL to be thin at. The shop root's floor is not a second constant: §2 asks
 * it for "≥1 product deliverable there", which is a non-empty list.
 */
export const PRODUCT_COUNT_FLOOR = 6;

/**
 * The floor, read: spec 012b §2.8's go-live preflight asks for "at least six
 * (`PRODUCT_COUNT_FLOOR`) products that can be bought" in the country, and shows "n of 6". It
 * applies the number to saleable products, never to a listing's existence, which stays
 * `listingExists()`'s alone (TASK-300).
 */
export function productCountFloor(): number {
  return PRODUCT_COUNT_FLOOR;
}

/**
 * Products per page on a country listing (spec 008 AC-10 as amended by §14 A-founder-2026-10-24a:
 * "24 per page"; spec 004 §14 A-founder-2026-10-24a item 8; TASK-390). The hubs' size is the same
 * number (`HUB_PAGE_SIZE`), so every listing pages alike.
 */
export const LISTING_PAGE_SIZE = HUB_PAGE_SIZE;

/**
 * The shop root's occasion window, in months (§5.3 row 1's "Coming up in {country}"; the corridor
 * calendar's twelve, because the two blocks answer the same question about the same destination
 * and a reader who saw one should not find the other longer).
 */
const SHOP_ROOT_CALENDAR_MONTHS = 12;

/** The card's photo box (§2 "The product card contract": the named `grid` slot at 4∶5). */
const CARD_MEDIA_SLOT = "grid" as const;

/** The one wording beside an all-in price (005 §7; `ProductCardViewSchema` admits no other). */
const PRICE_LABEL_KEY = "catalog.price.inclusive" as const;

/* -------------------------------------------------------------------------- */
/* The view model (spec 008 §5.2 `ListingViewSchema`).                        */
/* -------------------------------------------------------------------------- */

/**
 * A hub's product card: a `ProductCardView` with the money removed.
 *
 * §2 and §8 forbid any money on a destination-less hub ("a cross-country minimum converted at
 * today's rate is a price no configuration matches"), and TASK-108 made `price` and
 * `priceLabelKey` required on `ProductCardView` because every *country-scoped* card must carry
 * one. Omitting them is how "hubs show no money" becomes a fact about the type rather than a rule
 * a renderer is asked to remember. Recorded as an escalation in `docs/tasks/TASK-107.md`:
 * reversing it costs this one schema.
 *
 * It is **defined beside `ProductCardViewSchema` in `modules/ui`** and re-exported here (TASK-112):
 * `ProductCard` renders either shape and decides by the shape, so the derivation and the renderer
 * that reads it live in one file, and this module keeps importing `modules/ui` in the one
 * direction it already does.
 */
export { HubCardViewSchema, photoFirst };
export type { HubCardView };

/** One crumb, in spec 007's `CorridorCrumb` shape: a message key, never a literal (§7). */
export const ListingCrumbSchema = z
  .object({
    labelKey: z.string().min(1),
    /** Authored copy substituted into the label (a category name), where the label takes one. */
    labelValue: z.string().min(1).optional(),
    href: z.string().min(1).optional(),
    current: z.boolean(),
  })
  .strict();
export type ListingCrumb = z.infer<typeof ListingCrumbSchema>;

/**
 * The page's `<h1>`, as a message key and the values it takes.
 *
 * `countryNameKey` is a message key (`countries.ts`'s `nameKey`) and `entityName` is **authored
 * copy** (the founder's category or occasion name in this locale). The page resolves both through
 * `t()`; this module composes no sentence, which is what keeps the literal ban of `CLAUDE.md`
 * true on the six busiest templates in the site.
 */
export const ListingHeadingSchema = z
  .object({
    key: z.string().min(1),
    countryNameKey: z.string().min(1).optional(),
    entityName: z.string().min(1).optional(),
  })
  .strict();
export type ListingHeading = z.infer<typeof ListingHeadingSchema>;

/** The destination a country-scoped listing is for. */
export const ListingCountrySchema = z
  .object({
    iso2: z.string().length(2),
    slug: z.string().min(1),
    nameKey: z.string().min(1),
    /** The corridor guide, where one is published — plain text where it is not (§13 Q1). */
    corridorPath: z.string().min(1).optional(),
    /**
     * Spec 007's `corridorState(iso2)`, the predicate the corridor page uses (spec 004 §14 A23
     * **R7**; TASK-187). The country pages' state line reads this field and nothing else, and no
     * listing module reads `corridorView()` (spec 008 §14 A9).
     */
    state: z.enum(["guide", "live"]),
    /**
     * Whether ordering is open in this destination: `deliveryDatesOpen(iso2)`, the one predicate
     * spec 007 §14 A-founder-2026-10-14c clause 1 names. The listing head's quiet line prints the
     * not-open state part only while this is `false` (spec 043 §14 A-founder-2026-10-22 item 1,
     * revised 2026-10-24; AC-36; TASK-289).
     */
    orderingOpen: z.boolean(),
  })
  .strict();

/** The catalogue entity a listing is about, absent on a shop root and on the occasions index. */
export const ListingEntitySchema = z
  .object({
    kind: z.enum(["category", "occasion"]),
    key: z.string().min(1),
    slug: z.string().min(1),
    name: z.string().min(1),
    /** The authored intro; a hub has one by its existence rule, a country page may not. */
    intro: z.string().min(1).optional(),
    /**
     * The entity's **authored** `<title>` and meta description (spec 006's copy corpus, one pair
     * per category and occasion per locale, 32–64 and 120–153 characters as committed).
     *
     * They are carried on the view model rather than read from the copy files by a route, because
     * §5.2 makes `listingView()` the only source for the page *and its head*: a route that reached
     * past it for a title would be the second source the rule exists to prevent. They are also the
     * answer to §6's duplication risk — a templated "{entity} — flowers" would give twenty-three
     * hubs twenty-three near-identical titles, which is the thin-content shape `seed:check`'s own
     * `seoTitleNearDuplicates()` rule already polices in the corpus (TASK-112).
     */
    seoTitle: z.string().min(1).optional(),
    seoDescription: z.string().min(1).optional(),
    reviewed: z.boolean(),
    /**
     * The entity's register (spec 004 §14 A23 **R1**), from `listing-presentation.ts` and never
     * chosen by a component: the country occasion band and the hub bands render it as
     * `data-register` (AC-33; TASK-187).
     */
    register: z.enum(LISTING_REGISTERS),
  })
  .strict();

/** One occasion's date in one destination. `null` is the honest blank of §14 Q6, never a guess. */
export const ListingOccasionDateSchema = z
  .object({
    iso2: z.string().length(2),
    nameKey: z.string().min(1),
    date: z.string().min(1).nullable(),
    /**
     * The **other days of the same occurrence**, after `date` and in the same year (spec 008 §14
     * A-founder-2026-10-21c item 4, AC-76; TASK-317): Poland's Grandparents' Day is 21 January
     * with 22 January here. Carried only by the occasion hub's rows and the country occasion's
     * row, the three places that print every date; absent when the occurrence is one day, and
     * never on the shop root's date-ordered rows, which list each occasion once by `date`.
     */
    alsoDates: z.array(z.string().min(1)).min(1).readonly().optional(),
    /**
     * The row's own listing page, **where one exists** (spec 008 §14 **A10**; TASK-111). The
     * shop root's table prints it as its third column — "which of these is a link" — and a row
     * whose (occasion, country) pair fails the existence rule carries no `href` at all, so the
     * cell is empty rather than a disabled link to a 404 (spec 004 AC-14). A10 deferred the
     * column to this task for exactly that reason: until the country-occasion pages existed the
     * column could only ever have said "no".
     */
    href: z.string().min(1).optional(),
    /**
     * Does that destination **keep** this occasion at all (`occasion_country.observed`)?
     *
     * The two blanks a date table can have are different facts and the drawing renders them
     * differently (`docs/design/wireframes/occasion-hub-desktop.dc.html`, "The two branches this
     * table has to get right"): a country with **no rule** for the occasion is not a row with an
     * empty date — it is absent, because "the Netherlands keeps no All Saints' Day" is not a
     * missing date; a country that observes it but whose rule cannot be computed yet (Romania's
     * Orthodox Easter, `plan/13` B15) **is** a row, with the date omitted and said to be omitted
     * (§14 design-round Q6). `date: null` alone cannot tell those apart, so the view model carries
     * both facts and the page renders each one as the artboard draws it (TASK-112).
     */
    observed: z.boolean(),
  })
  .strict();
export type ListingOccasionDate = z.infer<typeof ListingOccasionDateSchema>;

/** One entry of the occasions index: a hub, its group and its next date (§14 Q4: in Poland). */
export const ListingOccasionEntrySchema = z
  .object({
    key: z.string().min(1),
    name: z.string().min(1),
    href: z.string().min(1),
    kind: z.enum(["evergreen", "seasonal"]),
    nextDate: z.string().min(1).nullable(),
  })
  .strict();
export type ListingOccasionEntry = z.infer<typeof ListingOccasionEntrySchema>;

/**
 * One destination in a hub's picker (§2 "Links", §5.3).
 *
 * The visible label is the country's **`nameKey`** — a message the page resolves, exactly as the
 * breadcrumb and the `h1` carry one — and never `corridorSlug()`, which is a *URL* spelling and
 * would print "rumaenien" where a reader expects Rumänien (`/review 76`). The destination is
 * named by its ISO code rather than by a catalogue key, because that is what it is.
 */
export const ListingDestinationLinkSchema = z
  .object({
    iso2: z.string().length(2),
    nameKey: z.string().min(1),
    /**
     * The destination's page for this entity — **absent when it has none**, which is most of them
     * in Phase 0 (`docs/design/wireframes/category-hub-desktop.dc.html`: "Six of the seven
     * destinations are text, not links"). The picker names every published destination, because
     * naming only the one with a page would hide six countries we do serve; it **links** only
     * where a page exists, because a hub never links at a 404 (spec 004 AC-14, 007 AC-17).
     */
    href: z.string().min(1).optional(),
    /**
     * How many of this entity's products that destination can be sent — the number the category
     * hub's artboard prints beside the link ("15 of our roses can be made there"). It is a
     * **count**, never money: a hub quotes no price at all (§2, §8), and the one figure it is
     * allowed to show is how much choice a destination has.
     */
    count: z.int().nonnegative(),
  })
  .strict();
export type ListingDestinationLink = z.infer<
  typeof ListingDestinationLinkSchema
>;

/**
 * The links §2 "Links" requires the page to render, all of them to pages that **exist**: a link
 * to a non-200 URL is the thing spec 004 AC-14 and spec 007 AC-17 forbid, so an absent field is
 * an absent link and never a placeholder.
 */
export const ListingLinksSchema = z
  .object({
    self: z.string().min(1),
    shopRoot: z.string().min(1).optional(),
    corridor: z.string().min(1).optional(),
    /**
     * The all-destinations hub — present whenever its link id is published (spec 007's
     * `destinationsHubHref()`), absent while it is not. AC-8's empty state names "the corridor
     * page and the hubs", and a page that had to reach past `listingView()` for one of them would
     * be a second source for a link (§5.2).
     */
    destinationsHub: z.string().min(1).optional(),
    occasionsIndex: z.string().min(1).optional(),
    /** Sibling categories or occasions, as the chip row renders them. */
    chips: z.array(ChipLinkViewSchema).readonly(),
    /** A hub's destination picker: the country pages of this entity that exist. */
    destinations: z.array(ListingDestinationLinkSchema).readonly(),
  })
  .strict();
export type ListingLinks = z.infer<typeof ListingLinksSchema>;

/**
 * **The** listing view model (§5.2). One shape for six page types, because one template renders
 * all six and a second shape would be a second thing for the JSON-LD and the sitemap to disagree
 * with.
 */
export const ListingViewSchema = z
  .object({
    pageType: ListingPageTypeSchema,
    locale: z.string().min(2),
    path: z.string().min(1),
    country: ListingCountrySchema.optional(),
    entity: ListingEntitySchema.optional(),
    h1: ListingHeadingSchema,
    intro: z.string().min(1).optional(),
    breadcrumb: z.array(ListingCrumbSchema).readonly(),
    /** Country-scoped cards carry a price; hub cards carry none (§2, §8). */
    items: z.array(ProductCardViewSchema).readonly(),
    hubItems: z.array(HubCardViewSchema).readonly(),
    tiles: z.array(CategoryTileViewSchema).readonly(),
    /**
     * Of the category keys this page links in its "Categories" panel (the shop root's tiles, the
     * country category's sibling chips), those of kind `occasion` in the authored taxonomy: the
     * panel's second group (spec 043 §5.3 E; TASK-289). Absent on every other page type.
     */
    occasionCategoryKeys: z.array(z.string().min(1)).readonly().optional(),
    occasionDates: z.array(ListingOccasionDateSchema).readonly().optional(),
    occasions: z.array(ListingOccasionEntrySchema).readonly().optional(),
    /**
     * The occasions index's "next six" block (spec 004 §14 A23 **R5**; TASK-188): the six soonest
     * dated occasions in the index's date country, **in chronological order**, from the same
     * `nextDate` values the table prints. Fewer when fewer fall in the next twelve months, and
     * absent (never empty) when none does, so the block renders nothing.
     */
    nextOccasions: z.array(ListingOccasionEntrySchema).readonly().optional(),
    /**
     * A hub's country picker (spec 004 §14 A-founder-2026-10-24a items 3 and 6; spec 008 §14
     * A-founder-2026-10-24a "Hubs"; TASK-388): the chooser's form with `next` set to the hub's own
     * key, its buttons the first `PICKER_CHIPS` shop countries, its `<datalist>` every registry
     * country. The same `chooserPageView()` the home and the chooser page read. Absent on every
     * other page type (it replaces TASK-188's lead figure, which the products-first boards drop).
     */
    hubPicker: z
      .object({
        action: z.string().min(1),
        chips: z
          .array(
            z
              .object({ code: z.string().min(2), name: z.string().min(1) })
              .strict(),
          )
          .readonly(),
        datalist: z.array(z.string().min(1)).readonly(),
      })
      .strict()
      .optional(),
    /**
     * A hub's deck (A23 clause 6): an approved message (`key`, A1 and A5), or one verbatim
     * sentence of the hub's own authored intro, chosen by the registry's `deckSentence`. Absent
     * when the hub has neither: no deck renders.
     */
    hubDeck: z
      .union([
        z.object({ key: z.string().min(1) }).strict(),
        z.object({ sentence: z.string().min(1) }).strict(),
      ])
      .optional(),
    /** The about block's approved eyebrow and heading keys (A23 clause 6, A4), where approved. */
    hubAbout: z
      .object({
        eyebrowKey: z.string().min(1).optional(),
        headingKey: z.string().min(1).optional(),
        /** A3's exception: the grid keeps the shipped "Flowers for {entity}" (open item (iii)). */
        plainProductsHeading: z.literal(true).optional(),
      })
      .strict()
      .optional(),
    /**
     * The destination whose calendar the **occasions index** quotes, as its `nameKey` (§14 design
     * round **Q4**: "the occasions index prints the soonest date in Poland, the only published
     * destination, with the caption saying so"; TASK-113). Its premise is out of date: TASK-091
     * published all seven guides, so the caption names this country and claims nothing about how
     * many are published (`/review 98`).
     *
     * One field rather than a component lookup, for the reason every other date on this page is a
     * field: the caption and the dates must name the same country or the page quotes one
     * country's calendar as if it were everyone's. Absent when no destination is live, in which
     * case `occasions[].nextDate` is `null` throughout and the dated group does not render.
     */
    occasionsDateCountryKey: z.string().min(1).optional(),
    /**
     * How many products the listing has in total — §5.2 names it `total`, and `fo/no-float-money`
     * refuses a `number` under that name (it reads as money). `resultCount` is the same number
     * with a name that says it counts rather than adds up.
     */
    /**
     * The projections that priced this page **fell back to the destination's own currency**
     * because no usable FX rate existed (spec 005 §14 A3, §5.3's "stale FX" state). The page then
     * says which currency it is quoting, in the sentence spec 005 already ships
     * (`catalog.availability.fxUnavailable`) — a converted amount is never shown without the rate
     * that produced it, and an unconverted one is never shown without saying so.
     */
    fxFallback: z.boolean(),
    /**
     * The honoured facets of this request (spec 008 §14 A-founder-2026-10-24a "Facets", AC-90;
     * TASK-390), present only on a country shop root or country category that was asked for one.
     * `price` carries its band's bounds as money (absent bound: the lowest or highest band), so
     * the facet line prints the amounts `priceBands()` computed for this country; `bareCount` is
     * the unfiltered listing's size, for the clear link back to the bare page.
     */
    facet: z
      .object({
        price: z
          .object({
            key: z.enum(PRICE_BAND_KEYS),
            from: MoneySchema.optional(),
            to: MoneySchema.optional(),
          })
          .strict()
          .optional(),
        colour: z.enum(colours).optional(),
        bareCount: z.int().nonnegative(),
      })
      .strict()
      .optional(),
    /**
     * A country listing only: whether its "Our order" puts the margin band first
     * (`ranking.margin_preference`, spec 045 §2.5 and §14 A-orchestrator-2026-12-09f), so "How we
     * sort" holds `shop.toolbar.disclosureWithMargin` when true and `shop.toolbar.disclosure` when
     * false. Absent on a hub, whose order reads no band. Never a band: no band leaves the server
     * (AC-19).
     */
    marginInOrder: z.boolean().optional(),
    resultCount: z.int().nonnegative(),
    page: z.int().min(1),
    pageCount: z.int().nonnegative(),
    sort: z.enum(["default", "price-asc", "price-desc"]),
    links: ListingLinksSchema,
    indexable: z.boolean(),
    /**
     * The robots directive, **as the one engine spells it** (`INDEX_FOLLOW` / `NOINDEX_FOLLOW`
     * from `modules/seo`): a `string` here would let a route hand `pageMetadata()` a directive
     * this module invented, and spec 008 AC-14's "no robots literal outside `modules/seo`" is only
     * structural while the type admits nothing else. No literal is written here — the two values
     * are imported (`/review 76`'s rule applied to the field, TASK-109).
     */
    directive: z.enum([INDEX_FOLLOW, NOINDEX_FOLLOW]),
  })
  .strict()
  // Spec 008 §14 **A3**: the two arrays are the two kinds of listing, and a view is one of them.
  // A page with both would be one that shows money and claims not to, so the schema refuses it
  // rather than leaving TASK-112 and TASK-115 to remember which array to read.
  .refine((view) => view.items.length === 0 || view.hubItems.length === 0, {
    message:
      "a listing carries priced `items` (country-scoped) or priceless `hubItems` (a hub), never both (spec 008 §14 A3)",
    path: ["hubItems"],
  });
export type ListingView = z.infer<typeof ListingViewSchema>;

/* -------------------------------------------------------------------------- */
/* Identity: one page, named by keys rather than by slugs.                    */
/* -------------------------------------------------------------------------- */

/**
 * One listing page, named the way the existence rules think about it: page type, locale, the
 * destination's ISO code and the catalogue key. `ListingParams` (TASK-105) is the same page named
 * the way a *URL* spells it; `listingView()` takes those and resolves them to this.
 */
export interface ListingIdentity {
  readonly pageType: ListingPageType;
  readonly locale: LocaleCode;
  readonly countryIso?: CountryIso2;
  readonly entityKey?: string;
}

/** One page of the existence set, with everything `generateStaticParams` and a sitemap row need. */
export interface ListingPageRecord extends ListingIdentity {
  readonly countrySlug?: string;
  readonly slug?: string;
  readonly path: string;
}

export const ListingIdentitySchema = z
  .object({
    pageType: ListingPageTypeSchema,
    locale: z.string().min(2),
    countryIso: z.string().length(2).optional(),
    entityKey: z.string().min(2).optional(),
  })
  .strict();

/* -------------------------------------------------------------------------- */
/* The data the rules read.                                                   */
/* -------------------------------------------------------------------------- */

/**
 * A **published** destination (§2's table): the registry says `live`, or the founder has
 * published its guide. `status: 'disabled'` and an unpublished demo country contribute nothing —
 * no shop root, no category, no occasion, and no product towards any hub's existence.
 */
export function isPublishedCountry(iso2: string): boolean {
  if (!isCountryIso2(iso2)) return false;
  return countryConfig(iso2).status === "live" || isGuidePublished(iso2);
}

/**
 * Every published destination, in the one country order (spec 004 §14 A-founder-2026-10-24a
 * item 13; TASK-381): the registry's `sortWeight`, then the name in `locale`'s collation
 * (`orderCountries()`). Never the registry file's typing order: that was "Poland first". A caller
 * that only asks *whether* a country is in the set may omit the locale; one that walks the set to
 * build or draw something passes its own.
 */
export function publishedCountries(
  locale: LocaleCode = CATALOGUE_LOCALE,
): readonly CountryIso2[] {
  return orderedCountryCodes(
    locale,
    COUNTRY_CODES.filter(
      (iso2): iso2 is CountryIso2 =>
        isCountryIso2(iso2) && isPublishedCountry(iso2),
    ),
  );
}

/**
 * The locales a listing URL may be built in: the launch locales of §2's table, plus the
 * pseudo-locales *exactly where the deployment routes them at all*, because spec 008 AC-26 asks
 * for `/ar-XB` baselines of the shop root and a page with no URL cannot be photographed. A
 * pseudo-locale is never indexable (`isLocaleIndexable()` is false) and the production env schema
 * refuses the flag that routes it, so this widens the *test* surface and nothing else.
 */
export function listingLocales(): readonly LocaleCode[] {
  return LOCALES.filter((locale) => locale.isLaunch || locale.isPseudo)
    .map((locale) => locale.code)
    .filter((code): code is LocaleCode => isLocaleCode(code));
}

/** Whether a destination keeps a seasonal occasion at all (`occasion_country.observed`). */
function isObservedIn(
  occasionKey: string,
  iso2: CountryIso2,
  calendar: readonly OccasionCalendarRow[] = committedOccasionCalendar,
): boolean {
  return calendar.some(
    (row) =>
      row.occasionKey === occasionKey &&
      row.countryIso2 === iso2 &&
      row.observed,
  );
}

/**
 * A per-call memo over the counting reads. `listingPages()` asks the same
 * (category, destination) question once per locale; the answer cannot change inside one call, and
 * the dataset is 84 products against 23 categories and 7 destinations.
 */
interface CountMemo {
  readonly inCategory: Map<string, Promise<number>>;
  readonly forOccasion: Map<string, Promise<number>>;
}

function newMemo(): CountMemo {
  return { inCategory: new Map(), forOccasion: new Map() };
}

function countIn(
  memo: CountMemo,
  categoryKey: string,
  iso2: CountryIso2,
): Promise<number> {
  const key = `${categoryKey}:${iso2}`;
  const cached = memo.inCategory.get(key);
  if (cached !== undefined) return cached;
  const pending = countProductsIn(categoryKey, iso2);
  memo.inCategory.set(key, pending);
  return pending;
}

function countFor(
  memo: CountMemo,
  occasionKey: string,
  iso2: CountryIso2,
): Promise<number> {
  const key = `${occasionKey}:${iso2}`;
  const cached = memo.forOccasion.get(key);
  if (cached !== undefined) return cached;
  const pending = countProductsFor(occasionKey, iso2);
  memo.forOccasion.set(key, pending);
  return pending;
}

/* -------------------------------------------------------------------------- */
/* The existence rules (spec 008 §2, §14 A1).                                 */
/* -------------------------------------------------------------------------- */

/** §2 row 6: published destination, ≥1 deliverable product, and a locale we route. */
async function shopRootExists(
  iso2: CountryIso2,
  locale: LocaleCode,
): Promise<boolean> {
  if (!isPublishedCountry(iso2)) return false;
  if (!listingLocales().includes(locale)) return false;
  const products = await listProducts({ countryIso: iso2 });
  return products.length > 0;
}

/** §2 row 7: the shop root, the floor, and an authored slug in this locale. */
async function countryCategoryExists(
  categoryKey: string,
  iso2: CountryIso2,
  locale: LocaleCode,
  memo: CountMemo,
): Promise<boolean> {
  if (!(await shopRootExists(iso2, locale))) return false;
  if (!hasAuthoredSlug("category", categoryKey, locale)) return false;
  if ((await getCategory(categoryKey)) === null) return false;
  return (await countIn(memo, categoryKey, iso2)) >= PRODUCT_COUNT_FLOOR;
}

/** §2 row 8: the shop root, `observed` for that (occasion, country), the floor, and a slug. */
async function countryOccasionExists(
  occasionKey: string,
  iso2: CountryIso2,
  locale: LocaleCode,
  memo: CountMemo,
): Promise<boolean> {
  if (!(await shopRootExists(iso2, locale))) return false;
  if (!hasAuthoredSlug("occasion", occasionKey, locale)) return false;
  if ((await getOccasion(occasionKey)) === null) return false;
  if (!isObservedIn(occasionKey, iso2)) return false;
  return (await countFor(memo, occasionKey, iso2)) >= PRODUCT_COUNT_FLOOR;
}

/** Whether a locale has an authored slug for an entity — spec 008 §2's "and an authored slug". */
function hasAuthoredSlug(
  kind: "category" | "occasion",
  key: string,
  locale: LocaleCode,
): boolean {
  return slugFor(kind, key, locale) !== undefined;
}

/** The authored intro of §2's hub rules, or `undefined` when this locale has authored none. */
function authoredIntro(
  kind: "category" | "occasion",
  key: string,
  locale: LocaleCode,
): string | undefined {
  const row = copyRow(kind, key, locale);
  if (row === undefined) return undefined;
  const intro = row.descriptionMd.trim();
  return intro.length === 0 ? undefined : intro;
}

/** §2 row 10: ≥1 product in ≥1 published country, an authored slug and an authored intro. */
async function categoryHubExists(
  categoryKey: string,
  locale: LocaleCode,
  memo: CountMemo,
): Promise<boolean> {
  if (!hasAuthoredSlug("category", categoryKey, locale)) return false;
  if (authoredIntro("category", categoryKey, locale) === undefined)
    return false;
  if ((await getCategory(categoryKey)) === null) return false;
  return hasProductInAnyPublishedCountry(categoryKey, "category", memo);
}

/**
 * §2 row 13 **with §14 A1**: a seasonal occasion's hub exists when it is observed in ≥1 published
 * country; an **evergreen** occasion has no `occasion_country` row by design, so its hub exists
 * when it has ≥1 product in ≥1 published country. Both clauses are read here, which is the
 * clause's whole purpose — without it the fourteen evergreen hubs would never exist.
 */
async function occasionHubExists(
  occasionKey: string,
  locale: LocaleCode,
  memo: CountMemo,
): Promise<boolean> {
  if (!hasAuthoredSlug("occasion", occasionKey, locale)) return false;
  if (authoredIntro("occasion", occasionKey, locale) === undefined)
    return false;
  const occasion = await getOccasion(occasionKey);
  if (occasion === null) return false;
  if (occasion.kind === "seasonal") {
    return publishedCountries().some((iso2) => isObservedIn(occasionKey, iso2));
  }
  return hasProductInAnyPublishedCountry(occasionKey, "occasion", memo);
}

/** "≥1 product in ≥1 published country", the shared half of both hub rules (§2, §14 A1). */
async function hasProductInAnyPublishedCountry(
  key: string,
  kind: "category" | "occasion",
  memo: CountMemo,
): Promise<boolean> {
  for (const iso2 of publishedCountries()) {
    const count =
      kind === "category"
        ? await countIn(memo, key, iso2)
        : await countFor(memo, key, iso2);
    if (count > 0) return true;
  }
  return false;
}

/** §2 row 14: the occasions index exists once ≥1 occasion hub exists in that locale. */
async function occasionsIndexExists(
  locale: LocaleCode,
  memo: CountMemo,
): Promise<boolean> {
  for (const row of copyRows("occasion", locale)) {
    if (await occasionHubExists(row.key, locale, memo)) return true;
  }
  return false;
}

/**
 * Does this page exist? The one predicate `generateStaticParams`, the sitemap builder, the link
 * renderers and the 404 matrix read (§5.2). Parsed at the boundary, because a route hands it
 * strings.
 */
export async function listingExists(identity: unknown): Promise<boolean> {
  const parsed = ListingIdentitySchema.parse(identity);
  if (!(await databaseListingExists(parsed))) return false;
  // Spec 012b §2.3, AC-5 (TASK-295/296): the database says so AND the running build emitted it.
  const path = existingListingPath(parsed);
  return path !== undefined && manifestAdmits(path);
}

/** The path of the listing `parsed` names, by the builders `listingPages()` uses. */
function existingListingPath(
  parsed: z.infer<typeof ListingIdentitySchema>,
): string | undefined {
  if (!isLocaleCode(parsed.locale)) return undefined;
  const locale = parsed.locale;
  const iso2 =
    parsed.countryIso !== undefined && isCountryIso2(parsed.countryIso)
      ? parsed.countryIso
      : undefined;
  const key = parsed.entityKey;
  const kind = (pageType: ListingPageType): "category" | "occasion" =>
    pageType === "countryCategory" || pageType === "categoryHub"
      ? "category"
      : "occasion";
  switch (parsed.pageType) {
    case "countryShopRoot":
      return iso2 === undefined
        ? undefined
        : pathOf(locale, "countryShopRoot", corridorSlug(iso2, locale));
    case "countryCategory":
    case "countryOccasion": {
      if (iso2 === undefined || key === undefined) return undefined;
      const slug = slugFor(kind(parsed.pageType), key, locale);
      return slug === undefined
        ? undefined
        : pathOf(locale, parsed.pageType, corridorSlug(iso2, locale), slug);
    }
    case "categoryHub":
    case "occasionHub": {
      if (key === undefined) return undefined;
      const slug = slugFor(kind(parsed.pageType), key, locale);
      return slug === undefined
        ? undefined
        : pathOf(locale, parsed.pageType, undefined, slug);
    }
    case "occasionsIndex":
      return pathOf(locale, "occasionsIndex");
  }
}

/** The database half of `listingExists()`: the rules of spec 008 §2, as before publishing. */
async function databaseListingExists(
  parsed: z.infer<typeof ListingIdentitySchema>,
): Promise<boolean> {
  if (!isLocaleCode(parsed.locale)) return false;
  const locale = parsed.locale;
  const iso2 =
    parsed.countryIso !== undefined && isCountryIso2(parsed.countryIso)
      ? parsed.countryIso
      : undefined;
  const key = parsed.entityKey;
  const memo = newMemo();

  switch (parsed.pageType) {
    case "countryShopRoot":
      return iso2 === undefined ? false : shopRootExists(iso2, locale);
    case "countryCategory":
      return iso2 === undefined || key === undefined
        ? false
        : countryCategoryExists(key, iso2, locale, memo);
    case "countryOccasion":
      return iso2 === undefined || key === undefined
        ? false
        : countryOccasionExists(key, iso2, locale, memo);
    case "categoryHub":
      return key === undefined ? false : categoryHubExists(key, locale, memo);
    case "occasionHub":
      return key === undefined ? false : occasionHubExists(key, locale, memo);
    case "occasionsIndex":
      return listingLocales().includes(locale)
        ? occasionsIndexExists(locale, memo)
        : false;
  }
}

/** The path of one page of the existence set, built only by `listingPath()` (§2). */
function pathOf(
  locale: LocaleCode,
  pageType: ListingPageType,
  countrySlug?: string,
  slug?: string,
): string {
  const target = ((): ListingTarget => {
    switch (pageType) {
      case "countryShopRoot":
        return { pageType, country: countrySlug ?? "" };
      case "countryCategory":
      case "countryOccasion":
        return { pageType, country: countrySlug ?? "", slug: slug ?? "" };
      case "categoryHub":
      case "occasionHub":
        return { pageType, slug: slug ?? "" };
      case "occasionsIndex":
        return { pageType };
    }
  })();
  return listingPath(locale, target);
}

/**
 * **The existence set**: every listing URL that exists, for one locale or for all of them
 * (AC-3). `generateStaticParams` emits exactly this and sets `dynamicParams = false`, so every
 * other slug, segment, casing variant and below-floor category is a hard 404 by construction.
 */
export async function listingPages(
  locale?: LocaleCode,
): Promise<readonly ListingPageRecord[]> {
  const locales = locale === undefined ? listingLocales() : [locale];
  const memo = newMemo();
  const pages: ListingPageRecord[] = [];

  for (const code of locales) {
    const categories = copyRows("category", code);
    const occasions = copyRows("occasion", code);

    for (const iso2 of publishedCountries(code)) {
      if (!(await shopRootExists(iso2, code))) continue;
      const country = corridorSlug(iso2, code);
      pages.push({
        pageType: "countryShopRoot",
        locale: code,
        countryIso: iso2,
        countrySlug: country,
        path: pathOf(code, "countryShopRoot", country),
      });

      for (const row of categories) {
        if (!(await countryCategoryExists(row.key, iso2, code, memo))) continue;
        const slug = slugFor("category", row.key, code);
        if (slug === undefined) continue;
        pages.push({
          pageType: "countryCategory",
          locale: code,
          countryIso: iso2,
          entityKey: row.key,
          countrySlug: country,
          slug,
          path: pathOf(code, "countryCategory", country, slug),
        });
      }

      for (const row of occasions) {
        if (!(await countryOccasionExists(row.key, iso2, code, memo))) continue;
        const slug = slugFor("occasion", row.key, code);
        if (slug === undefined) continue;
        pages.push({
          pageType: "countryOccasion",
          locale: code,
          countryIso: iso2,
          entityKey: row.key,
          countrySlug: country,
          slug,
          path: pathOf(code, "countryOccasion", country, slug),
        });
      }
    }

    for (const row of categories) {
      if (!(await categoryHubExists(row.key, code, memo))) continue;
      const slug = slugFor("category", row.key, code);
      if (slug === undefined) continue;
      pages.push({
        pageType: "categoryHub",
        locale: code,
        entityKey: row.key,
        slug,
        path: pathOf(code, "categoryHub", undefined, slug),
      });
    }

    for (const row of occasions) {
      if (!(await occasionHubExists(row.key, code, memo))) continue;
      const slug = slugFor("occasion", row.key, code);
      if (slug === undefined) continue;
      pages.push({
        pageType: "occasionHub",
        locale: code,
        entityKey: row.key,
        slug,
        path: pathOf(code, "occasionHub", undefined, slug),
      });
    }

    if (
      listingLocales().includes(code) &&
      (await occasionsIndexExists(code, memo))
    ) {
      pages.push({
        pageType: "occasionsIndex",
        locale: code,
        path: pathOf(code, "occasionsIndex"),
      });
    }
  }

  // Spec 012b §2.3, AC-5 (TASK-296): the database AND the running manifest.
  return pages.filter((page) => manifestAdmits(page.path));
}

/**
 * The path of one listing page **when it exists**, else `undefined` (spec 045 §2.3 "Pages": "a
 * link is drawn only to a page that answers 200"; TASK-401). `listingExists()` asked once, then
 * the same slug and path builders `listingPages()` uses, so the one page reads the same URL from
 * both. For a reader that needs a handful of pages rather than the whole existence set, which
 * costs a pass over every country, category and occasion.
 */
export async function listingHref(
  identity: unknown,
): Promise<string | undefined> {
  const parsed = ListingIdentitySchema.parse(identity);
  if (!isLocaleCode(parsed.locale)) return undefined;
  if (!(await listingExists(parsed))) return undefined;
  const locale = parsed.locale;
  const country =
    parsed.countryIso !== undefined && isCountryIso2(parsed.countryIso)
      ? corridorSlug(parsed.countryIso, locale)
      : undefined;
  const kind =
    parsed.pageType === "countryCategory" || parsed.pageType === "categoryHub"
      ? "category"
      : parsed.pageType === "countryOccasion" ||
          parsed.pageType === "occasionHub"
        ? "occasion"
        : undefined;
  const slug =
    kind === undefined || parsed.entityKey === undefined
      ? undefined
      : slugFor(kind, parsed.entityKey, locale);
  if (kind !== undefined && slug === undefined) return undefined;
  return pathOf(locale, parsed.pageType, country, slug);
}

/**
 * The per-locale **paths** of one listing page, for `alternatesFor()`'s path target (spec 008 §6
 * "hreflang set", AC-16; spec 007's `corridorAlternatePaths()` precedent).
 *
 * Only locales that genuinely have the page appear: a slug is per-locale data, so a cluster built
 * from one path with the locale swapped would claim `/de/polen/blumen/roses` where no German slug
 * was ever authored. A locale with no page contributes nothing, which is the honest answer and the
 * reason the `de`/`pl` clusters are small today (§13 Q10).
 *
 * `cluster: true` asks for the **hreflang cluster** rather than the link map: it also leaves out a
 * hub version whose `coreStocked` term is false (A-orchestrator-2026-11-04a rule 2; TASK-438), so
 * every remaining cluster stays reciprocal. The `<head>` and the sitemap's `xhtml:link` set ask
 * for it; the menu, the language switcher and the popup do not, because "every link to it stays".
 */
export async function listingAlternatePaths(
  identity: ListingIdentity,
  options: { readonly cluster?: boolean } = {},
): Promise<Readonly<Record<string, string>>> {
  const paths: Record<string, string> = {};
  for (const locale of listingLocales()) {
    const here: ListingIdentity = { ...identity, locale };
    if (!(await listingExists(here))) continue;
    // A hub version with no core product that takes rule 2 is in no hreflang cluster, in any
    // environment (spec 008 §14 A-orchestrator-2026-11-04a, AC-16 as amended, AC-94; TASK-438).
    // Only the cluster drops it: every link to it (menu, switcher, popup) keeps its path.
    if (options.cluster === true && (await hubCoreStocked(here)) === false) {
      continue;
    }
    const countrySlug =
      identity.countryIso === undefined
        ? undefined
        : corridorSlug(identity.countryIso, locale);
    const kind =
      identity.pageType === "countryCategory" ||
      identity.pageType === "categoryHub"
        ? "category"
        : identity.pageType === "countryOccasion" ||
            identity.pageType === "occasionHub"
          ? "occasion"
          : undefined;
    const slug =
      identity.entityKey === undefined || kind === undefined
        ? undefined
        : slugFor(kind, identity.entityKey, locale);
    if (identity.entityKey !== undefined && slug === undefined) continue;
    paths[locale] = pathOf(locale, identity.pageType, countrySlug, slug);
  }
  return paths;
}

/* -------------------------------------------------------------------------- */
/* Indexability: six descriptors, one engine (spec 008 §6, AC-14).            */
/* -------------------------------------------------------------------------- */

/** The terms spec 008 §6 names, gathered by the page's owner and answered by spec 007. */
export interface ListingIndexabilityTerms {
  readonly exists: boolean;
  /** The authored copy this page renders is signed off (`plan/02` §12). */
  readonly reviewed: boolean;
  /** `corridorState(iso2) === 'live'` — the three country-scoped types only. */
  readonly operational?: boolean;
  /**
   * The request's URL carries **no** sort or facet parameter (spec 008 §6, AC-15; TASK-114).
   * Absent on a page reached with no query at all — an omitted optional term is one this page
   * does not assert (spec 007 §14 A7) — and `false` on a sorted or faceted URL, which is the one
   * thing that makes it a duplicate of the base.
   */
  readonly unparameterised?: boolean;
  /**
   * The hub's grid holds at least one core product in this locale (spec 008 §14
   * A-orchestrator-2026-11-04a rule 2, AC-94; TASK-438). Stated only by a hub that takes rule 2
   * when it has none; absent everywhere else.
   */
  readonly coreStocked?: boolean;
}

/**
 * The `PageDescriptor` for one listing page. **This is the whole of spec 008's indexability
 * code**: it gathers §6's terms and hands them to spec 007's engine, which owns the directive,
 * the sitemap membership and the rendered meta. There is no `noindex` literal in this module
 * (AC-14).
 */
export function listingDescriptor(
  identity: ListingIdentity,
  terms: ListingIndexabilityTerms,
): PageDescriptor {
  return {
    pageType: identity.pageType,
    locale: identity.locale,
    exists: terms.exists,
    reviewed: terms.reviewed,
    ...(terms.operational === undefined
      ? {}
      : { operational: terms.operational }),
    ...(terms.unparameterised === undefined
      ? {}
      : { unparameterised: terms.unparameterised }),
    ...(terms.coreStocked === undefined
      ? {}
      : { coreStocked: terms.coreStocked }),
  };
}

/** Whether this page type carries §6's operational gate. Hubs and the index do not. */
function isCountryScoped(pageType: ListingPageType): boolean {
  return (
    pageType === "countryShopRoot" ||
    pageType === "countryCategory" ||
    pageType === "countryOccasion"
  );
}

/**
 * The verdict for one listing page: gather §6's terms, then ask spec 007. In Phase 0 every one of
 * the six answers `noindex,follow`, because no destination is operational and
 * `isIndexingEnvironment()` is false — an answer produced by data, not by a branch (AC-13).
 */
export function listingIndexability(
  identity: ListingIdentity,
  terms: ListingIndexabilityTerms,
  deployment: DeploymentDescriptor,
): IndexabilityVerdict {
  return pageIndexability(listingDescriptor(identity, terms), deployment);
}

/** The catalogue kind an entity-scoped page type names; `undefined` for the two that name none. */
function kindOf(
  pageType: ListingPageType,
): "category" | "occasion" | undefined {
  if (pageType === "countryCategory" || pageType === "categoryHub") {
    return "category";
  }
  if (pageType === "countryOccasion" || pageType === "occasionHub") {
    return "occasion";
  }
  return undefined;
}

/**
 * The verdict for one page **of the existence set**, with §6's terms gathered from the data: the
 * rendered entity's copy `reviewed` flag and, for the three country-scoped types, whether the
 * destination is operational (`corridorState(iso2) === 'live'`).
 *
 * This is the one place those two terms are read. `listingView()` calls it for the page's robots
 * meta, and the `categories.xml` / `occasions.xml` builders (spec 008 AC-19; TASK-116) call it
 * for sitemap membership. A listing URL is therefore in a sitemap **iff** its own document says
 * `index,follow`, by construction rather than by two readings agreeing (spec 008 §6: membership
 * and the robots directive come from one predicate; spec 007 AC-14).
 *
 * The caller asserts existence: `listingView()` has just asked `listingExists()`, and the sitemap
 * reads `listingPages()`, which is the existence set. `parameterised` is the request's own term
 * (AC-15); a sitemap row is a bare URL and never passes it.
 */
export async function listingPageIndexability(
  identity: ListingIdentity,
  deployment: DeploymentDescriptor,
  options: { readonly parameterised?: boolean } = {},
): Promise<IndexabilityVerdict> {
  const kind = kindOf(identity.pageType);
  const entityRow =
    identity.entityKey === undefined || kind === undefined
      ? undefined
      : copyRow(kind, identity.entityKey, identity.locale);
  // A page with no entity (the shop root, the occasions index) renders message-catalogue chrome
  // and authored names, and asserts no copy record of its own.
  const reviewed = entityRow?.reviewed ?? true;
  const iso2 = identity.countryIso;
  // A-orchestrator-2026-11-04a rule 2 (TASK-438): stated only by a hub that can take it.
  const coreStocked = await hubCoreStocked(identity);
  return listingIndexability(
    identity,
    {
      exists: true,
      reviewed,
      ...(isCountryScoped(identity.pageType)
        ? {
            operational:
              iso2 !== undefined &&
              corridorState(iso2, identity.locale) === "live",
          }
        : {}),
      ...(options.parameterised === undefined
        ? {}
        : { unparameterised: !options.parameterised }),
      ...(coreStocked === undefined ? {} : { coreStocked }),
    },
    deployment,
  );
}

/**
 * The dated sources of one listing page's `<lastmod>` (spec 008 §6 "Sitemap membership": "the
 * real max `updatedAt` across the catalogue entity, its copy and its price data, never 'now'";
 * AC-19; TASK-116). Each value is the newest **day** that source changed, or `undefined` when the
 * source carries no date; `lastmodOf()` in `modules/seo` takes the maximum and refuses to invent
 * one.
 *
 *  - **`content`**: the copy the page prints. On the four entity-scoped types, the entity's own
 *    copy row's `reviewedAt`; on the shop root (whose tiles print the category names) and the
 *    occasions index (whose rows print the occasion names), the newest `reviewedAt` of that
 *    locale's category or occasion rows. The catalogue entity rows themselves
 *    (`src/config/catalogue/*.data.ts`) carry no date in Phase 0, so their copy is their dated
 *    record, as `xml.ts` documents for the country registry.
 *  - **`prices`**: the country-scoped types only, because a hub and the occasions index show no
 *    money (§2, §8). For every product the page lists, the default tier's retail row in force
 *    (`activeFrom`) and the FX snapshot the displayed amount was converted at (`fxAsOf`): the two
 *    dates on which the number a buyer sees can change. Read through `resolvePrice()` and
 *    `priceProjection()`, the functions the card's price comes from, so the date describes the
 *    number printed.
 */
export interface ListingDatedSources {
  readonly content?: string;
  readonly prices?: string;
}

/** The newest of some `YYYY-MM-DD…` values, as a day, or `undefined`. */
export function newestDay(
  values: readonly (string | undefined)[],
): string | undefined {
  let newest: string | undefined;
  for (const value of values) {
    const day = value?.slice(0, 10);
    if (day?.length !== 10) continue;
    if (newest === undefined || day > newest) newest = day;
  }
  return newest;
}

export async function listingDatedSources(
  identity: ListingIdentity,
  options: { readonly now?: Date } = {},
): Promise<ListingDatedSources> {
  const { pageType, locale, entityKey } = identity;
  const iso2 = identity.countryIso;
  const kind = kindOf(pageType);

  const content =
    kind !== undefined && entityKey !== undefined
      ? newestDay([copyRow(kind, entityKey, locale)?.reviewedAt])
      : newestDay(
          copyRows(
            pageType === "occasionsIndex" ? "occasion" : "category",
            locale,
          ).map((row) => row.reviewedAt),
        );

  if (iso2 === undefined || !isCountryScoped(pageType)) {
    return content === undefined ? {} : { content };
  }

  const now = options.now ?? new Date();
  const days: (string | undefined)[] = [];
  for (const product of await productsFor(
    pageType,
    entityKey,
    kind,
    iso2,
    locale,
  )) {
    const tier = await defaultTier(product.sku);
    const query = {
      productId: product.sku,
      tierKey: tier.tierKey,
      countryIso: iso2,
    };
    days.push((await resolvePrice(query)).activeFrom);
    days.push((await priceProjection(locale, { ...query, now })).fxAsOf);
  }
  const prices = newestDay(days);
  return {
    ...(content === undefined ? {} : { content }),
    ...(prices === undefined ? {} : { prices }),
  };
}

/* -------------------------------------------------------------------------- */
/* Projections: the card, the tile, the chip.                                 */
/* -------------------------------------------------------------------------- */

/**
 * What a card needs about the photograph it will show, from this render's photographs
 * (`catalogPhotos()`: spec 006 §2.5's manifest with spec 012b's approved uploads, never a guess).
 * Exported to the module (not the barrel) so the product page's related row partitions by the
 * same answer the card renders from (spec 043 AC-13; TASK-290).
 */
export function photoFor(
  sku: string,
  locale: LocaleCode,
  photos: MediaManifest,
): {
  photo: ProductCardView["photo"];
  provenance: ProductCardView["provenance"];
} {
  const assets = assetsForProduct(sku, photos);
  const provenance = ((): ProductCardView["provenance"] => {
    const source = assets[0]?.source;
    return source === "photo" || source === "partner" ? source : "ai";
  })();
  for (const asset of assets) {
    const alt = altFor(asset.id, locale, photos);
    if (alt === undefined || !isDisplayable(asset.id, locale, photos)) continue;
    return {
      photo: { kind: "asset", assetId: asset.id, alt, slot: CARD_MEDIA_SLOT },
      provenance,
    };
  }
  // No approved asset with alt text in this locale: spec 006 AC-18's placeholder, never an
  // `<img>` with borrowed alt text and never a broken image.
  return { photo: { kind: "placeholder", slot: CARD_MEDIA_SLOT }, provenance };
}

/**
 * One product card in a country (spec 008 AC-6's second form as amended by §14
 * A-founder-2026-10-24a; spec 004 §14 A-founder-2026-10-24a items 7 and 8; TASK-389): the photo
 * or the placeholder, the name in this locale, and **"from" the smallest size's exact all-in
 * price** in this country (`fromPriceProjection()`, a payable configuration, printed inside
 * `catalog.price.from` with `catalog.price.inclusive` beside it). Under it the equivalents line
 * (`priceEquivalents()` of that same projection at the same `now`, in item 7's order with the
 * locale's display currency first, `null` where the line is hidden: the stale-FX fallback, a leg
 * past the display bound). `localSpecial` is the caller's answer (`localSpecialSkus()`), because
 * it is a property of the listing's country set, not of the product alone. `slots` is the
 * countdown's facts at the same `now` (`nextDeliverySlots()` of the country's `deliveryWindow()`,
 * spec 004 item 10; TASK-393), `null` while the country takes no orders.
 *
 * The equivalents are display values only: no `ItemList`, `Offer`, sitemap, sort key or band reads
 * them (item 7 (c)); the sort and the bands read `price`, the number the card prints.
 *
 * `href` is present only when the caller asks for product links (§13 Q8, AC-12); otherwise the
 * card renders as a tile with no `<a>`, and the flip is a data change with no markup change.
 */
export async function productCardView(
  product: Product,
  locale: LocaleCode,
  iso2: CountryIso2,
  options: {
    readonly productLinks?: boolean;
    readonly now?: Date;
    readonly localSpecial?: boolean;
  } = {},
): Promise<ProductCardView> {
  const now = options.now ?? new Date();
  const projection = await fromPriceProjection(locale, {
    productId: product.sku,
    countryIso: iso2,
    now,
  });
  const equivalents = await priceEquivalents(projection, now, { locale });
  const { photo, provenance } = photoFor(
    product.sku,
    locale,
    await catalogPhotos(),
  );
  const slug = slugFor("product", product.sku, locale);
  const href =
    options.productLinks === true && slug !== undefined
      ? productPath(locale, corridorSlug(iso2, locale), slug)
      : undefined;

  return ProductCardViewSchema.parse({
    productId: product.sku,
    name: copyRow("product", product.sku, locale)?.name ?? product.name,
    ...(href === undefined ? {} : { href }),
    photo,
    price: projection.displayPrice,
    priceLabelKey: PRICE_LABEL_KEY,
    provenance,
    equivalents:
      equivalents === null
        ? null
        : { asOf: equivalents.asOf, amounts: [...equivalents.amounts] },
    slots: nextDeliverySlots(deliveryWindow({ countryIso: iso2, from: now })),
    localSpecial: options.localSpecial ?? false,
  });
}

/** The same card with the money removed — a destination-less hub shows none (§2, §8). */
export async function hubCardView(
  product: Product,
  locale: LocaleCode,
): Promise<HubCardView> {
  const { photo, provenance } = photoFor(
    product.sku,
    locale,
    await catalogPhotos(),
  );
  return HubCardViewSchema.parse({
    productId: product.sku,
    name: copyRow("product", product.sku, locale)?.name ?? product.name,
    photo,
    provenance,
  });
}

/**
 * A hub's core products (spec 008 §14 A-founder-2026-10-24a "Hubs"; AC-88; TASK-388): of the
 * products tagged to the hub, those in `coreRange()` (core, and saleable in every shop country
 * today), in "Our order": photographed first, then the core range's rank. Nothing here reads a
 * header, a cookie or an IP.
 */
async function hubCoreProducts(
  tagged: readonly Product[],
  locale: LocaleCode,
  range?: readonly CoreRangeEntry[],
): Promise<readonly Product[]> {
  const bySku = new Map(tagged.map((product) => [product.sku, product]));
  // `range` lets a caller walking every hub of a locale read the core range once.
  const core = (range ?? (await coreRange(locale))).flatMap((entry) => {
    const product = bySku.get(entry.sku);
    // A product with no slug in this locale has no page to choose a country for.
    return product === undefined ||
      slugFor("product", product.sku, locale) === undefined
      ? []
      : [product];
  });
  // "Our order" (spec 045 §2.5; spec 043 AC-13): an approved photograph first, then the rank.
  const photos = await catalogPhotos();
  return photoFirst(
    core.map((product) => ({
      product,
      photo: photoFor(product.sku, locale, photos).photo,
    })),
  ).map(({ product }) => product);
}

/**
 * The category kinds whose hub, with no core product, is `noindex,follow` (spec 008 §14
 * A-orchestrator-2026-11-04a rule 2: "a flower type or product kind"). A category of kind
 * `occasion` is neither and takes rule 1 (Q-04a-1). Taxonomy values, never a category key.
 */
const RULE2_CATEGORY_KINDS: readonly CategoryKind[] = [
  "productType",
  "flowerType",
];

/**
 * The product type that makes an occasion hub a funeral-register one (Q-04a-2, answered
 * 2026-11-04): an occasion hub with no core product whose tagged products are all of this type
 * takes rule 2, so no bright bouquet is drawn on it. A taxonomy value, never an occasion key.
 */
const FUNERAL_PRODUCT_TYPE: ProductType = "funeral";

/** Which of A-orchestrator-2026-11-04a's three rules a hub's grid follows. */
export type HubCoreRule =
  /** Rule 3 (and every stocked hub): its own core products, never topped up. */
  | "own"
  /** Rule 1: no core product, occasion kind: every slugged product of `coreRange()`. */
  | "wholeRange"
  /** Rule 2: no core product, flower type, product kind or funeral register: no grid, `noindex`. */
  | "unstocked";

/** A hub's core products, its core count and the rule it takes, in one locale. */
export interface HubCoreState {
  /** `hubCoreProducts()`'s set: the products of `coreRange()` tagged to the hub, slugged here. */
  readonly coreCount: number;
  readonly rule: HubCoreRule;
  /**
   * The `coreStocked` term as this hub states it (`coreCount >= 1`), or `undefined` where the
   * hub's kind never takes rule 2 and so does not state the term (spec 007 §14 A7).
   */
  readonly coreStocked: boolean | undefined;
  /** The grid's products, in the hub grids' order. Empty under rule 2. */
  readonly grid: readonly Product[];
}

/**
 * **The one reading of a hub's core** (spec 008 §14 A-orchestrator-2026-11-04a; TASK-438): the
 * grid `listingView()` draws, the `coreStocked` term `listingPageIndexability()` states, the
 * cluster `listingAlternatePaths()` keeps and the count `thinCoreHubs()` prints all come from
 * here, so the page, its `ItemList`, its robots meta, its sitemap row and its hreflang cluster
 * cannot disagree (§5.4, T-31's rule).
 *
 * Which rule a zero-core hub takes is data: the category's `kind`, or for an occasion hub whether
 * every product tagged to it is a funeral piece. `tagged` is the hub's products across published
 * countries (`productsFor()`), passed by a caller that already holds them.
 */
export async function hubCoreState(
  identity: ListingIdentity,
  tagged?: readonly Product[],
): Promise<HubCoreState | undefined> {
  const hub = await hubTagged(identity, tagged);
  if (hub === undefined) return undefined;
  const own = await hubCoreProducts(hub.tagged, identity.locale);
  const coreStocked = hub.statesTerm ? own.length > 0 : undefined;

  if (own.length > 0) {
    return { coreCount: own.length, rule: "own", coreStocked, grid: own };
  }
  if (hub.statesTerm) {
    return { coreCount: 0, rule: "unstocked", coreStocked, grid: [] };
  }
  // Rule 1: the whole core range, each product once, in the order every hub grid uses.
  return {
    coreCount: 0,
    rule: "wholeRange",
    coreStocked,
    grid: await hubCoreProducts(await listProducts(), identity.locale),
  };
}

/**
 * `hubCoreState()`'s `coreStocked` alone, for the readers that need only the term (the robots
 * meta, the sitemap row, the cluster): the same two readings, without drawing a grid, and without
 * reading the core range for a hub whose kind never states the term.
 */
export async function hubCoreStocked(
  identity: ListingIdentity,
): Promise<boolean | undefined> {
  const hub = await hubTagged(identity);
  if (hub === undefined || !hub.statesTerm) return undefined;
  return (await hubCoreProducts(hub.tagged, identity.locale)).length > 0;
}

/**
 * A hub's tagged products and whether its kind states `coreStocked` (rule 2's kinds): a category
 * of kind `productType` or `flowerType`, or an occasion every tagged product of which is a
 * funeral piece. `undefined` for a page that is not a hub.
 */
async function hubTagged(
  identity: ListingIdentity,
  tagged?: readonly Product[],
): Promise<
  | { readonly tagged: readonly Product[]; readonly statesTerm: boolean }
  | undefined
> {
  const { pageType, entityKey } = identity;
  if (pageType !== "categoryHub" && pageType !== "occasionHub") {
    return undefined;
  }
  if (entityKey === undefined) return undefined;
  const kind = pageType === "categoryHub" ? "category" : "occasion";
  const products =
    tagged ??
    (await productsFor(pageType, entityKey, kind, undefined, identity.locale));
  const statesTerm =
    pageType === "categoryHub"
      ? RULE2_CATEGORY_KINDS.includes(
          (await getCategory(entityKey))?.kind ?? "occasion",
        )
      : products.length > 0 &&
        products.every(
          (product) => product.productType === FUNERAL_PRODUCT_TYPE,
        );
  return { tagged: products, statesTerm };
}

/**
 * The **country-less card** of a hub (spec 008 AC-6's first form; spec 004 §14
 * A-founder-2026-10-24a items 2 and 6; TASK-388): `hubCardView()`'s photograph and name, and one
 * link through the chooser with `next=product/{slug}`. No price, currency, equivalent or slot:
 * the schema has no field one could arrive in.
 */
async function chooserCardView(
  product: Product,
  locale: LocaleCode,
): Promise<HubCardView> {
  // Imported when called: `chooser.ts` reads `product.ts`, which reads this module, so a static
  // import would close a cycle at load time.
  const { chooserPath } = await import("./chooser");
  const { photo, provenance } = photoFor(
    product.sku,
    locale,
    await catalogPhotos(),
  );
  return HubCardViewSchema.parse({
    productId: product.sku,
    name: copyRow("product", product.sku, locale)?.name ?? product.name,
    href: chooserPath(locale, { locale, kind: "product", sku: product.sku }),
    photo,
    provenance,
  });
}

/** The hub's picker: the chooser's form with `next` the hub's own key (items 3 and 6). */
async function hubPickerOf(
  locale: LocaleCode,
  kind: "category" | "occasion",
  key: string,
): Promise<NonNullable<ListingView["hubPicker"]>> {
  // Imported when called, for `chooserCardView()`'s reason.
  const { chooserPicker } = await import("./chooser-choice");
  return chooserPicker(locale, { locale, kind, key });
}

/**
 * One category tile on a country shop root (§2): the count of products in it for this
 * destination, and the **one** "from" price the spec allows — the lowest payable price inside the
 * tile, which is labelled as a floor by the component.
 *
 * **The money is one projection's, never two halves of two** (`/review 76`). The amount and the
 * currency both come from `fromPriceProjection()` for the **minimum product measured in the
 * display currency**: every candidate is projected with one shared `now`, and the cheapest
 * projection's `displayPrice` is carried whole. Spec 008 §8 is what fixes the rule — the tile's
 * figure is "the lowest payable … price inside that tile", and what a buyer compares is what the
 * cards *print*, which is the display-currency amount. Taking the minimum in the destination's
 * currency and labelling it with the locale's was the round-1 defect: with FX available, `/en`
 * over Poland stamped a PLN amount `EUR`. (The two orderings coincide whenever one rate converts
 * the whole tile, which is every case the providers can produce; the display-currency rule is the
 * one that stays true if they ever stop coinciding.)
 *
 * `undefined` is "no tile", not an error: a category with **no product** for this destination has
 * no shop-root tile and no page to link to, and a locale with **no authored slug** for it
 * (`de`/`pl` until TASK-106) has no URL to build. Both are inputs the signature accepts, so
 * neither throws.
 */
export async function categoryTileView(
  category: Category,
  locale: LocaleCode,
  iso2: CountryIso2,
  options: { readonly now?: Date } = {},
): Promise<CategoryTileView | undefined> {
  const slug = slugFor("category", category.key, locale);
  if (slug === undefined) return undefined;

  const products = (
    await listProducts({
      facets: { [category.kind]: [category.key] },
      countryIso: iso2,
    })
  ).filter((product) => productPageAdmitted(product.sku, iso2, locale));
  if (products.length === 0) return undefined;

  // One clock for every candidate: two `new Date()`s could straddle a rate's validity bound and
  // hand one product a converted amount and the next the destination's own (§14 A3).
  const asOf = options.now ?? new Date();
  const projections = await Promise.all(
    products.map((product) =>
      fromPriceProjection(locale, {
        productId: product.sku,
        countryIso: iso2,
        now: asOf,
      }),
    ),
  );
  const lowest = projections.reduce((cheapest, projection) =>
    projection.displayPrice.amountMinor < cheapest.displayPrice.amountMinor
      ? projection
      : cheapest,
  );

  return CategoryTileViewSchema.parse({
    key: category.key,
    name: copyRow("category", category.key, locale)?.name ?? category.key,
    href: pathOf(locale, "countryCategory", corridorSlug(iso2, locale), slug),
    count: products.length,
    // The tile's noun (spec 008 §14 A15 (b)): the registry's, never the component's.
    countNoun: categoryPresentation(category.key).countNoun,
    fromPrice: lowest.displayPrice,
  });
}

/* -------------------------------------------------------------------------- */
/* Ordering (spec 008 §2 "Sort", §14 design round Q1).                        */
/* -------------------------------------------------------------------------- */

/**
 * The curation order: spec 005's deterministic `curatedProducts()` — the locale's collation of the
 * product name, tie-broken by SKU. Spec 008 §2 calls it "a founder-set `sortIndex`, tie-broken by
 * SKU" and §14's design round rules that until that index is authored (TASK-106) "the default sort
 * keeps the plain label over the shipped `collator` order". A hub's order, a price sort's ties and
 * "Our order"'s third step all read it; it carries no margin band, so a price order never moves
 * with one.
 */
async function inDefaultOrder(
  products: readonly Product[],
  locale: LocaleCode,
  iso2: CountryIso2 | undefined,
): Promise<readonly Product[]> {
  if (iso2 === undefined) {
    return sortBy(
      [...products].sort((left, right) => (left.sku < right.sku ? -1 : 1)),
      locale,
      (product) =>
        copyRow("product", product.sku, locale)?.name ?? product.name,
    );
  }
  // Every product's position in the country's whole curation order (TASK-561): a category or an
  // occasion lists a subset of the country, so its products sit anywhere in that order.
  const order = await curatedProducts(iso2, locale);
  const rank = new Map(order.map((product, index) => [product.sku, index]));
  return [...products].sort(
    (left, right) =>
      (rank.get(left.sku) ?? Number.MAX_SAFE_INTEGER) -
      (rank.get(right.sku) ?? Number.MAX_SAFE_INTEGER),
  );
}

/**
 * "Our order" over a country's list (spec 045 §2.5 "Listings too", §14 A-orchestrator-2026-12-09f;
 * spec 008 AC-9, AC-91; TASK-390, TASK-406): the margin band high first (`bands`, the country's
 * `rankBandsFor()`: 0 everywhere while `ranking.margin_preference` is off), then an approved
 * photograph first, then spec 005's curation (the position in `curated`), then SKU. `products` may
 * be a filtered subset of `curated`; their curation positions are the whole list's.
 */
async function inOurOrder(
  products: readonly Product[],
  curated: readonly Product[],
  locale: LocaleCode,
  bands: ReadonlyMap<string, number>,
): Promise<readonly Product[]> {
  const curation = new Map(
    curated.map((product, index) => [product.sku, index]),
  );
  const photos = await catalogPhotos();
  return ourOrder(
    products.map((product) => ({
      product,
      sku: product.sku,
      hasPhoto: photoFor(product.sku, locale, photos).photo.kind === "asset",
      marginBand: bands.get(product.sku) ?? 0,
      curationIndex: curation.get(product.sku) ?? curated.length,
    })),
  ).map(({ product }) => product);
}

/** "Our order" of one country's whole shop list. */
async function countryInOurOrder(
  locale: LocaleCode,
  iso2: CountryIso2,
): Promise<readonly Product[]> {
  const curated = await curatedProducts(iso2, locale);
  return inOurOrder(curated, curated, locale, await rankBandsFor(iso2));
}

/**
 * "Our order" of one country's whole shop list, as each product's position (spec 004 §14
 * A-founder-2026-10-24a item 3's closest matches, TASK-392): the order the country's shop root
 * lists by default, so a match ranked by it reads as that shop does.
 */
export async function countryOurOrder(
  locale: LocaleCode,
  iso2: CountryIso2,
): Promise<ReadonlyMap<string, number>> {
  const ordered = await countryInOurOrder(locale, iso2);
  return new Map(ordered.map((product, index) => [product.sku, index]));
}

/**
 * The first `n` products a locale's `generateStaticParams` should prebuild for a destination
 * (`plan/01` §3: "the live country corridors and the top 50 products per live locale"), in the
 * country's "Our order" (spec 045 §5.2: "`defaultOrder` … used by `topProductsForPrebuild`";
 * A-orchestrator-2026-12-09f), so the pages built first are the ones its shop root lists first.
 *
 * The destination filters — a product is prebuilt where it is priced — but its `status` does not:
 * a `demo` country's shop pages exist and are `noindex,follow` (`plan/02` §7, ADR-0007), so they
 * are still worth prebuilding. Which destinations to iterate is the caller's decision.
 */
export async function topProductsForPrebuild(
  countryIso: CountryIso2,
  locale: LocaleCode,
  n: number,
): Promise<readonly Product[]> {
  const destination = DestinationIsoSchema.parse(countryIso);
  const localeCode = LocaleCodeSchema.parse(locale);
  const count = PrebuildCountSchema.parse(n);
  return (await countryInOurOrder(localeCode, destination)).slice(0, count);
}

/**
 * One country's price bands and the displayed card price of every product its shop lists (spec
 * 008 §14 A-founder-2026-10-24a "Price bands", AC-90; TASK-390): the "from" price the card prints
 * (`fromPriceProjection()`'s `displayPrice` at `now`), so a band, the card and the price sort read
 * one number. The bands are the **country's**, over its whole shop list, so a product has the same
 * band on the shop root, on every country category and in the chooser's `price/{band}`.
 *
 * The page quotes one currency (the projection's; spec 005 §14 A3's fallback moves every card at
 * once), so the bands are computed in the first price's currency and a price in any other has no
 * band.
 */
export async function countryPriceBands(
  locale: LocaleCode,
  iso2: CountryIso2,
  now: Date,
): Promise<{
  /** `undefined` when the shop lists nothing: no price, no band. */
  readonly bands: PriceBands | undefined;
  readonly prices: ReadonlyMap<string, ProductCardView["price"]>;
}> {
  const products = await listProducts({ countryIso: iso2 });
  const prices = new Map(
    await Promise.all(
      products.map(
        async (product) =>
          [
            product.sku,
            (
              await fromPriceProjection(locale, {
                productId: product.sku,
                countryIso: iso2,
                now,
              })
            ).displayPrice,
          ] as const,
      ),
    ),
  );
  const currency = [...prices.values()][0]?.currency;
  return {
    bands:
      currency === undefined
        ? undefined
        : priceBands(
            [...prices.values()]
              .filter((price) => price.currency === currency)
              .map((price) => price.amountMinor),
            currency,
          ),
    prices,
  };
}

/** Price ascending or descending, over the same all-in amount the card prints. */
function byPrice(
  cards: readonly ProductCardView[],
  sort: ListingSort,
): readonly ProductCardView[] {
  if (sort === "default") return cards;
  const direction = sort === "price-asc" ? 1 : -1;
  return [...cards].sort(
    (left, right) =>
      direction *
      (left.price.amountMinor < right.price.amountMinor
        ? -1
        : left.price.amountMinor > right.price.amountMinor
          ? 1
          : 0),
  );
}

/* -------------------------------------------------------------------------- */
/* The view (spec 008 §5.2 — the single input to page, JSON-LD and sitemap).   */
/* -------------------------------------------------------------------------- */

export interface ListingViewOptions {
  /** The page number of `?page=N`, already parsed by `ListingSearchParamsSchema` (TASK-114). */
  readonly page?: number;
  readonly sort?: ListingSort;
  /** The first day of the date window, `YYYY-MM-DD`. A test passes a fixed one (007's rule). */
  readonly from?: string;
  /** Spec 009's `product` link id. `false` until it is published: a tile, not a link (§13 Q8). */
  readonly productLinks?: boolean;
  /**
   * This request's URL carries a **sort or facet** parameter (`listingRequest()`, TASK-114), so
   * the view's own verdict is `noindex,follow` and the route canonicals to the base URL (§6,
   * AC-15). The page and its head read the same verdict, so they cannot disagree about a URL
   * neither of them should announce.
   */
  readonly parameterised?: boolean;
  /**
   * The honoured `?price=` and `?colour=` (`listingRequest().facets`; spec 008 §14
   * A-founder-2026-10-24a "Facets", AC-90; TASK-390). Acted on by the country shop root and the
   * country category only; every other page type renders its base content (the request is still
   * `parameterised`, so `noindex,follow` with a canonical to the base).
   */
  readonly facets?: ListingFacets;
  readonly deployment?: DeploymentDescriptor;
  /**
   * The one instant every card's price is evaluated at (spec 004 §14 A21 clause 6 (b); TASK-178).
   * A test passes a fixed one, because the committed FX snapshot ages; the route passes none and
   * the render's own clock is read once.
   */
  readonly now?: Date;
  /**
   * The occasion calendar the occasion hub's date table reads (spec 051 AC-23, T-23; TASK-664):
   * the committed rows unless a test supplies its own, the seam `upcomingOccasions()` already
   * has. Only `occasionDates` on an occasion hub reads it; every existence rule keeps the
   * committed calendar.
   */
  readonly occasionCalendar?: readonly OccasionCalendarRow[];
}

/** The message keys the six headings use. Named here; authored in `messages/*.json` by the routes. */
const H1_KEYS: Readonly<Record<ListingPageType, string>> = {
  countryShopRoot: "shop.h1.countryShopRoot",
  countryCategory: "shop.h1.countryCategory",
  countryOccasion: "shop.h1.countryOccasion",
  categoryHub: "categoryHub.h1",
  occasionHub: "occasionHub.h1",
  occasionsIndex: "occasionsIndex.h1",
};

/** The UTC calendar date of the view's one clock reading. */
function todayIso(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/**
 * The next occurrence's dates as a row carries them: `date` (the primary, or `null`, §14 Q6's
 * honest blank) and, where the occurrence spans more than one day, `alsoDates` (spec 008 §14
 * A-founder-2026-10-21c item 4; `nextOccurrenceDates()`, which takes them in the primary's year).
 */
function nextDatesIn(
  occasionKey: string,
  iso2: CountryIso2,
  from: IsoDate,
  calendar: readonly OccasionCalendarRow[] = committedOccasionCalendar,
): Pick<ListingOccasionDate, "date" | "alsoDates"> {
  const [date, ...alsoDates] = nextOccurrenceDates(
    occasionKey,
    iso2,
    from,
    12,
    calendar,
  );
  return {
    date: date ?? null,
    ...(alsoDates.length === 0 ? {} : { alsoDates }),
  };
}

/** The next date of an occasion in a destination, or `null` — §14 Q6's honest blank. */
function nextDateIn(
  occasionKey: string,
  iso2: CountryIso2,
  from: IsoDate,
): string | null {
  const found = upcomingOccasions(iso2, from).find(
    (occasion) => occasion.occasionKey === occasionKey,
  );
  return found?.date ?? null;
}

/**
 * The dated occasion rows of a **country shop root** (spec 008 §14 **A6**, §5.3 row 1).
 *
 * The artboard's "Coming up in Poland" block: the destination's own upcoming observed occasions,
 * each with the date `occasionDate(rule, year)` produced — read through the same
 * `upcomingOccasions()` path `countryOccasion` uses, so one page type cannot print a date another
 * disagrees with, and the page renders it from `listingView()` alone rather than reading the
 * calendar itself (§5.2's "the only source").
 *
 * `ListingOccasionDate.nameKey` names the row's **subject**: the *country* on an occasion hub
 * (one row per destination, one occasion) and the *occasion* here (one row per occasion, one
 * destination). The key comes from `getOccasion()`'s `labelKey` rather than from the catalogue
 * dataset, because only `./static` may read a `*.data.ts` file (the barrel's rule).
 *
 * An occasion the catalogue does not carry is **skipped** rather than printed under its raw key:
 * a row we cannot name is a row we cannot render honestly. A rule of kind `none` (Poland's name
 * day) produces no dated row at all — `upcomingOccasions()` returns only dated ones — which is
 * §14 Q6's honest blank, not a guessed date.
 */
async function shopRootOccasionDates(
  locale: LocaleCode,
  iso2: CountryIso2,
  from: IsoDate,
): Promise<readonly ListingOccasionDate[]> {
  const memo = newMemo();
  const rows: ListingOccasionDate[] = [];
  for (const dated of upcomingOccasions(
    iso2,
    from,
    SHOP_ROOT_CALENDAR_MONTHS,
  )) {
    const occasion = await getOccasion(dated.occasionKey);
    if (occasion === null) continue;
    // The third column of §14 **A10**: the row's own page, and only where the same predicate
    // that gives it a URL says it has one; a row whose pair is below the floor is an empty cell
    // (since spec 008 A-founder-2026-10-21c every observed occasion clears it). The row keeps
    // the primary `date` alone: this is a date-ordered list, so an occasion is listed once.
    const slug = slugFor("occasion", dated.occasionKey, locale);
    const linked =
      familyPublished("countryOccasion") &&
      slug !== undefined &&
      (await countryOccasionExists(dated.occasionKey, iso2, locale, memo));
    rows.push({
      iso2,
      nameKey: occasion.labelKey,
      // `upcomingOccasions()` enumerates the destination's **own** calendar, so every row it
      // yields is one this country keeps.
      observed: true,
      date: dated.date,
      ...(linked && slug !== undefined
        ? {
            href: pathOf(
              locale,
              "countryOccasion",
              corridorSlug(iso2, locale),
              slug,
            ),
          }
        : {}),
    });
  }
  return rows;
}

/**
 * The occasions index's link id in `site-links.ts`. Spec 008 AC-20 reserves it and TASK-113 flips
 * it; the id is the footer row spec 004 already carries (`owningSpec: "008"`, `published: false`).
 */
const OCCASIONS_LINK_ID = "occasions";

/**
 * The occasions index's path, or `undefined` while it may not be linked (TASK-111).
 *
 * **Existence is not permission, and permission is not existence.** `listingExists()` says the
 * page *is a page* — it is what `generateStaticParams` emits — and `isPublished()` says the site
 * may point at it, which is spec 004 AC-14's rule and `destinationsHubHref()`'s exact shape.
 * TASK-113 published the row; **both** gates still have to hold per locale, because the index
 * exists only where an occasion hub does: `/de/anlaesse` and `/pl/okazje` are 404s while no
 * occasion carries a German or Polish slug, so nothing may link at them there.
 *
 * Exported since TASK-113, because the **footer** needs the same answer: a published row whose
 * page does not exist in this locale must render as text, and the chrome cannot ask the
 * catalogue itself (`src/modules/ui` may not import `modules/catalog` — the dependency runs the
 * other way). One function, one rule, three callers: the breadcrumb, the "more" link and the
 * colophon.
 */
export async function occasionsIndexHref(
  locale: string,
): Promise<string | undefined> {
  if (!isPublished(OCCASIONS_LINK_ID)) return undefined;
  // `string` and not `LocaleCode`, because the document layout calls it with whatever the path
  // carried — `/ar-XB` included. `listingExists()` already answers `false` for a code that is not
  // a listing locale, so this narrowing decides nothing; it only lets `pathOf()` be called.
  if (!isLocaleCode(locale)) return undefined;
  return (await listingExists({ pageType: "occasionsIndex", locale }))
    ? pathOf(locale, "occasionsIndex")
    : undefined;
}

function crumb(
  labelKey: string,
  href: string | undefined,
  current: boolean,
  labelValue?: string,
): ListingCrumb {
  return {
    labelKey,
    ...(labelValue === undefined ? {} : { labelValue }),
    ...(href === undefined ? {} : { href }),
    current,
  };
}

/**
 * **The** listing view model (§5.2): the single input to the page, the JSON-LD builders and the
 * sitemap row.
 *
 * `undefined` means "no such page" — the URL does not exist, or the requested `?page=N` is past
 * the last one — and the route turns that into `notFound()`, never a redirect and never an empty
 * grid standing in for a 404 (AC-1, AC-10).
 */
export async function listingView(
  params: unknown,
  options: ListingViewOptions = {},
): Promise<ListingView | undefined> {
  const parsed = ListingParamsSchema.safeParse(params);
  if (!parsed.success) return undefined;
  const { locale: localeCode, pageType, country, entity } = parsed.data;
  if (!isLocaleCode(localeCode)) return undefined;
  const locale = localeCode;

  const iso2 =
    country === undefined ? undefined : corridorIso2ForSlug(locale, country);
  if (country !== undefined && iso2 === undefined) return undefined;

  const kind: "category" | "occasion" | undefined =
    pageType === "countryCategory" || pageType === "categoryHub"
      ? "category"
      : pageType === "countryOccasion" || pageType === "occasionHub"
        ? "occasion"
        : undefined;

  const entityKey =
    entity === undefined || kind === undefined
      ? undefined
      : resolveEntityKey(locale, kind, entity);
  if (entity !== undefined && entityKey === undefined) return undefined;

  const identity: ListingIdentity = {
    pageType,
    locale,
    ...(iso2 === undefined ? {} : { countryIso: iso2 }),
    ...(entityKey === undefined ? {} : { entityKey }),
  };
  if (!(await listingExists(identity))) return undefined;

  /*
   * **One clock for the whole view.** The cards' prices, the page's stale-rate sentence, the
   * category tiles' from-prices and the default date window all read this single instant. Two
   * readings could straddle the 48-hour FX bound and render cards converted at a rate under a
   * sentence saying the rate is stale, or tiles in one currency beside cards in another
   * (`/break` round 2 holes 4 and 5 on PR 169).
   */
  const now = options.now ?? new Date();

  // The date window is a boundary value like any other: parsed, not asserted (`/review 76`).
  const fromParse = IsoDateSchema.safeParse(options.from ?? todayIso(now));
  if (!fromParse.success) return undefined;
  const from: IsoDate = fromParse.data;
  const calendar = options.occasionCalendar ?? committedOccasionCalendar;
  const page = options.page ?? 1;
  const hub = iso2 === undefined;
  /**
   * A destination-less hub shows **no money at all** (§2, §8), so there is nothing on it to sort
   * by price: the request is normalised to the default order rather than reported as a price sort
   * the items cannot be in. The hub's order is `inDefaultOrder()`'s locale collation, applied to
   * the whole set below.
   */
  const sort: ListingSort = hub ? "default" : (options.sort ?? "default");
  const products = await productsFor(pageType, entityKey, kind, iso2, locale);
  const ordered = await inDefaultOrder(products, locale, iso2);
  /*
   * **The facets** (spec 008 §14 A-founder-2026-10-24a "Facets", AC-90; TASK-390): on the shop
   * root and a country category, `?colour=` keeps the products whose `colours` hold it and
   * `?price=` those whose displayed card price is in that band of this country's
   * `priceBands()`. Every other page type ignores them (its request is still `parameterised`).
   * A facet that matches nothing renders the honest empty state, never a 404 (page 1 always
   * exists).
   */
  const facets: ListingFacets =
    iso2 !== undefined &&
    (pageType === "countryShopRoot" || pageType === "countryCategory")
      ? (options.facets ?? {})
      : {};
  const faceted = facets.price !== undefined || facets.colour !== undefined;
  let filtered = ordered;
  let priceFacet: NonNullable<ListingView["facet"]>["price"];
  if (facets.colour !== undefined) {
    const colour = facets.colour;
    filtered = filtered.filter((product) => product.colours.includes(colour));
  }
  if (facets.price !== undefined && iso2 !== undefined) {
    const key = facets.price;
    const { bands, prices } = await countryPriceBands(locale, iso2, now);
    const band = bands?.bands.find((candidate) => candidate.key === key);
    filtered =
      bands === undefined || band === undefined
        ? []
        : filtered.filter((product) => {
            const price = prices.get(product.sku);
            return (
              price !== undefined &&
              price.currency === bands.currency &&
              bandOf(bands, price.amountMinor) === key
            );
          });
    priceFacet = {
      key,
      ...(bands === undefined || band?.fromMinor === undefined
        ? {}
        : { from: { amountMinor: band.fromMinor, currency: bands.currency } }),
      ...(bands === undefined || band?.toMinor === undefined
        ? {}
        : { to: { amountMinor: band.toMinor, currency: bands.currency } }),
    };
  }
  /*
   * **"Our order"** (spec 045 §2.5, A-orchestrator-2026-12-09f; spec 008 AC-9, AC-91; TASK-390,
   * TASK-406): margin band, photograph, curation, SKU, over the **whole** (filtered) set before
   * paging. The price sorts below read the unpartitioned `filtered`: a price order is the price
   * order, ties in curation order, never in band order. `marginInOrder` is read once here, so the
   * order and the "How we sort" sentence the page renders answer from the same flag.
   */
  const marginInOrder =
    iso2 === undefined ? undefined : await marginPreferenceOn();
  const ourOrdered =
    iso2 === undefined
      ? []
      : await inOurOrder(
          filtered,
          ordered,
          locale,
          marginInOrder === true ? await rankBandsFor(iso2) : new Map(),
        );
  /*
   * **A hub shows only its core products, in the core range's order** (spec 008 §14
   * A-founder-2026-10-24a "Hubs", AC-7 as amended, AC-88; spec 004 item 1; TASK-388): every
   * product of `coreRange()` tagged to the hub, 24 per page. A florist's own bouquet and every
   * other non-core product never shows before a country is chosen. The hub still *exists* by the
   * count of every tagged product (AC-70 unchanged), so a hub may hold fewer core cards than the
   * floor, or none. With none, A-orchestrator-2026-11-04a decides by the hub's kind (TASK-438):
   * the whole core range (rule 1) or no grid and `noindex` (rule 2); `hubCoreState()` is the one
   * reading, shared with the robots meta, the sitemap and the cluster.
   */
  const hubCore = hub
    ? (await hubCoreState(identity, ordered))?.grid
    : undefined;
  const listed = hubCore ?? filtered;
  const pageSize = hub ? HUB_PAGE_SIZE : LISTING_PAGE_SIZE;
  const total = listed.length;
  const pageCount = Math.ceil(total / pageSize);
  if (page > 1 && page > pageCount) return undefined;
  const pageOf = <T>(all: readonly T[]): readonly T[] =>
    all.slice((page - 1) * pageSize, page * pageSize);

  /*
   * **Sort the whole set, then paginate** (§2 "Sort", §5.4; `/review 76`). Page 1 of
   * `?sort=price-asc` is the 24 cheapest products of the listing and page 2 continues from
   * the 25th — not the default page re-ordered inside itself, which is what slicing first
   * produced and what a reader comparing two pages would catch before a test did.
   *
   * The default order needs no price to order by, so it pages first and projects one page of cards; a
   * price sort has to project the whole set to order it, which is the cost of the honest answer.
   */
  let items: readonly ProductCardView[] = [];
  let hubItems: readonly HubCardView[] = [];
  if (iso2 === undefined) {
    hubItems = await Promise.all(
      pageOf(hubCore ?? []).map((product) => chooserCardView(product, locale)),
    );
  } else {
    const productLinks = options.productLinks ?? false;
    // "Only in {country}" (AC-6, TASK-389): one question for the whole list, asked of the shop set.
    const specials = await localSpecialSkus(
      locale,
      iso2,
      ordered.map((product) => product.sku),
    );
    const cards = async (
      list: readonly Product[],
    ): Promise<readonly ProductCardView[]> =>
      Promise.all(
        list.map((product) =>
          productCardView(product, locale, iso2, {
            productLinks,
            now,
            localSpecial: specials.has(product.sku),
          }),
        ),
      );
    items =
      sort === "default"
        ? await cards(pageOf(ourOrdered))
        : pageOf(byPrice(await cards(filtered), sort));
  }

  const entityRow =
    entityKey === undefined || kind === undefined
      ? undefined
      : copyRow(kind, entityKey, locale);
  const entitySlug =
    entityKey === undefined || kind === undefined
      ? undefined
      : slugFor(kind, entityKey, locale);
  const countrySlug =
    iso2 === undefined ? undefined : corridorSlug(iso2, locale);
  const path = pathOf(locale, pageType, countrySlug, entitySlug);

  const tiles =
    pageType === "countryShopRoot" && iso2 !== undefined
      ? await tilesFor(locale, iso2, now)
      : [];

  const state: CorridorState | undefined =
    iso2 === undefined ? undefined : corridorState(iso2, locale);
  // The sitemap builders ask the same function (TASK-116), so the robots meta this view carries
  // and the page's sitemap membership are one answer.
  const verdict = await listingPageIndexability(
    identity,
    options.deployment ?? deploymentDescriptor(process.env),
    options.parameterised === undefined
      ? {}
      : { parameterised: options.parameterised },
  );

  const links = await linksFor(locale, pageType, iso2, entityKey, kind, path);
  const hubPresentation =
    hub && entityKey !== undefined && kind !== undefined
      ? kind === "category"
        ? categoryPresentation(entityKey)
        : occasionPresentation(entityKey)
      : undefined;
  const occasions =
    pageType === "occasionsIndex"
      ? await occasionEntries(locale, from)
      : undefined;

  const view: ListingView = {
    pageType,
    locale,
    path,
    ...(iso2 === undefined || countrySlug === undefined
      ? {}
      : {
          country: {
            iso2,
            slug: countrySlug,
            nameKey: countryConfig(iso2).nameKey,
            // The same rule as every corridor link in this file: published, and the page exists
            // in this locale (`corridorPageExists()`; `/break 98` escalation 4, TASK-113).
            ...(isGuidePublished(iso2) && corridorPageExists(iso2, locale)
              ? {
                  corridorPath: localePath(locale, "destinations", countrySlug),
                }
              : {}),
            state: state ?? "guide",
            orderingOpen: deliveryDatesOpen(iso2),
          },
        }),
    ...(entityKey === undefined ||
    kind === undefined ||
    entitySlug === undefined ||
    entityRow === undefined
      ? {}
      : {
          entity: {
            kind,
            key: entityKey,
            slug: entitySlug,
            name: entityRow.name,
            ...(authoredIntro(kind, entityKey, locale) === undefined
              ? {}
              : { intro: authoredIntro(kind, entityKey, locale) }),
            ...(entityRow.seoTitle === undefined
              ? {}
              : { seoTitle: entityRow.seoTitle }),
            ...(entityRow.seoDescription === undefined
              ? {}
              : { seoDescription: entityRow.seoDescription }),
            reviewed: entityRow.reviewed,
            register:
              kind === "category"
                ? categoryPresentation(entityKey).register
                : occasionPresentation(entityKey).register,
          },
        }),
    h1: {
      key: H1_KEYS[pageType],
      ...(iso2 === undefined
        ? {}
        : { countryNameKey: countryConfig(iso2).nameKey }),
      ...(entityRow === undefined ? {} : { entityName: entityRow.name }),
    },
    ...(hub && entityKey !== undefined && kind !== undefined
      ? { intro: authoredIntro(kind, entityKey, locale) }
      : {}),
    breadcrumb: await breadcrumbFor(
      locale,
      pageType,
      countrySlug,
      iso2,
      entityRow?.name,
      path,
    ),
    items,
    hubItems,
    tiles,
    ...(pageType === "countryShopRoot" ||
    (pageType === "countryCategory" && kind === "category")
      ? {
          occasionCategoryKeys: await occasionCategoryKeysOf([
            ...tiles.map((tile) => tile.key),
            ...links.chips.map((chip) => chip.key),
          ]),
        }
      : {}),
    ...(hub && entityKey !== undefined && kind !== undefined
      ? { hubPicker: await hubPickerOf(locale, kind, entityKey) }
      : {}),
    ...(hubPresentation === undefined
      ? {}
      : hubFirstScreen(
          hubPresentation,
          authoredIntro(kind ?? "category", entityKey ?? "", locale),
        )),
    ...(pageType === "occasionHub" && entityKey !== undefined
      ? {
          // Every published destination, guide-only ones included (spec 051 §2.5, AC-23): a
          // guide-only destination has no country occasion page, so its row never links.
          occasionDates: publishedCountries(locale).map((country2) => {
            // R3: an entry links only where its **country occasion page** exists: the picker's own
            // link, decided once in `linksFor()` by the existence rule (spec 004 AC-14), and only
            // when it is that page (not the same-key category the picker falls back to).
            const linked = links.destinations.find(
              (destination) => destination.iso2 === country2,
            )?.href;
            const href =
              entitySlug !== undefined &&
              linked ===
                pathOf(
                  locale,
                  "countryOccasion",
                  corridorSlug(country2, locale),
                  entitySlug,
                )
                ? linked
                : undefined;
            return {
              iso2: country2,
              nameKey: countryConfig(country2).nameKey,
              observed: isObservedIn(entityKey, country2, calendar),
              ...(isObservedIn(entityKey, country2, calendar)
                ? nextDatesIn(entityKey, country2, from, calendar)
                : { date: null }),
              ...(href === undefined ? {} : { href }),
            };
          }),
        }
      : {}),
    ...(pageType === "countryShopRoot" && iso2 !== undefined
      ? { occasionDates: await shopRootOccasionDates(locale, iso2, from) }
      : {}),
    ...(pageType === "countryOccasion" &&
    entityKey !== undefined &&
    iso2 !== undefined
      ? {
          occasionDates: [
            {
              iso2,
              nameKey: countryConfig(iso2).nameKey,
              // The page exists only where the destination keeps the occasion (§2 row 8).
              observed: true,
              ...nextDatesIn(entityKey, iso2, from),
            },
          ],
        }
      : {}),
    ...(occasions === undefined
      ? {}
      : nextOccasionsOf(occasions).length === 0
        ? {}
        : { nextOccasions: nextOccasionsOf(occasions) }),
    ...(occasions !== undefined
      ? {
          occasions,
          ...(occasionsIndexDateCountry() === undefined
            ? {}
            : {
                occasionsDateCountryKey: countryConfig(
                  occasionsIndexDateCountry() as CountryIso2,
                ).nameKey,
              }),
        }
      : {}),
    fxFallback: await pageFxFallback(locale, iso2, ordered[0], now),
    ...(faceted
      ? {
          facet: {
            ...(priceFacet === undefined ? {} : { price: priceFacet }),
            ...(facets.colour === undefined ? {} : { colour: facets.colour }),
            bareCount: ordered.length,
          },
        }
      : {}),
    ...(marginInOrder === undefined ? {} : { marginInOrder }),
    resultCount: total,
    page,
    pageCount,
    sort,
    links,
    indexable: verdict.indexable,
    directive: verdict.directive,
  };

  return ListingViewSchema.parse(view);
}

/** How many dated occasions the occasions index's "next six" block shows (A23 R5). */
export const NEXT_OCCASIONS_COUNT = 6;

/**
 * The occasions index's "next six" (spec 004 §14 A23 **R5**): the dated entries, **by date**, the
 * soonest first, at most six. `nextDate` is already inside the twelve-month window
 * (`upcomingOccasions()`), so "fewer than six in the next twelve months" needs no second rule. The
 * index's own groups stay in `collator(locale)` order; only this block is chronological. Ties
 * (two occasions on one day) keep the groups' collated order, because the sort is stable.
 */
export function nextOccasionsOf(
  entries: readonly ListingOccasionEntry[],
): readonly ListingOccasionEntry[] {
  return entries
    .filter((entry) => entry.kind === "seasonal" && entry.nextDate !== null)
    .toSorted((a, b) => (a.nextDate ?? "").localeCompare(b.nextDate ?? ""))
    .slice(0, NEXT_OCCASIONS_COUNT);
}

/**
 * The sentences of an authored intro, split the way `seed/copy.ts`'s `trailingSentence()` reads
 * one: at `. `, `! ` or `? `. Catalogue prose has no abbreviations by rule, so the naive split is
 * exact, and the deck it feeds prints a sentence **verbatim** (A23 clause 6: not new copy).
 */
export function introSentences(intro: string): readonly string[] {
  return intro
    .trim()
    .split(/(?<=[.!?])\s+/u)
    .filter((sentence) => sentence !== "");
}

/**
 * A hub's first-screen extras (spec 004 §14 A23 **R2** and clause 6; TASK-188), all read off the
 * presentation registry and never chosen by a component: the deck (an approved message, else the
 * intro sentence the registry names, else none) and the about block's approved keys. The lead
 * figure left with the products-first hub (spec 008 §14 A-founder-2026-10-24a; TASK-388): the
 * boards draw the grid's first card as the page's one photograph above the fold.
 */
function hubFirstScreen(
  row: {
    readonly deckKey?: string | undefined;
    readonly deckSentence?: number | undefined;
    readonly aboutEyebrowKey?: string | undefined;
    readonly aboutHeadingKey?: string | undefined;
    readonly plainProductsHeading?: true | undefined;
  },
  intro: string | undefined,
): Pick<ListingView, "hubDeck" | "hubAbout"> {
  const sentence =
    row.deckSentence === undefined || intro === undefined
      ? undefined
      : introSentences(intro)[row.deckSentence - 1];
  const about = {
    ...(row.aboutEyebrowKey === undefined
      ? {}
      : { eyebrowKey: row.aboutEyebrowKey }),
    ...(row.aboutHeadingKey === undefined
      ? {}
      : { headingKey: row.aboutHeadingKey }),
    ...(row.plainProductsHeading === undefined
      ? {}
      : { plainProductsHeading: row.plainProductsHeading }),
  };
  return {
    ...(row.deckKey !== undefined
      ? { hubDeck: { key: row.deckKey } }
      : sentence === undefined
        ? {}
        : { hubDeck: { sentence } }),
    ...(Object.keys(about).length === 0 ? {} : { hubAbout: about }),
  };
}

/**
 * Did this page's prices fall back to the destination's own currency (spec 005 §14 A3)?
 *
 * One projection answers for the whole page: a rate is a property of a (currency pair, day) and
 * not of a product, so every card and every tile on one listing converts — or fails to convert —
 * together. Asking once keeps the page from making two claims about one snapshot.
 *
 * A hub has no destination and quotes no money at all, so it never falls back (§2, §8).
 */
async function pageFxFallback(
  locale: LocaleCode,
  iso2: CountryIso2 | undefined,
  product: Product | undefined,
  now: Date,
): Promise<boolean> {
  if (iso2 === undefined || product === undefined) return false;
  // The view's one clock, so the sentence and the cards it explains agree.
  const projection = await fromPriceProjection(locale, {
    productId: product.sku,
    countryIso: iso2,
    now,
  });
  return projection.fxReasonKey !== undefined;
}

/** A slug back to its catalogue key, for the four entity-scoped page types. */
function resolveEntityKey(
  locale: LocaleCode,
  kind: "category" | "occasion",
  slug: string,
): string | undefined {
  for (const row of copyRows(kind, locale)) {
    if (slugFor(kind, row.key, locale) === slug) return row.key;
  }
  return undefined;
}

/**
 * Whether `sku`'s page in `iso2` and `locale` is one the running build emitted (spec 012b §2.3,
 * AC-5; TASK-296): a bouquet made active after the build is in no grid until a publish, because its
 * card would stand for a page that answers 404. Without a manifest (a laptop, the tests, the build
 * itself, `databaseOnly()`) every product is admitted, exactly as before publishing.
 */
export function productPageAdmitted(
  sku: string,
  iso2: CountryIso2,
  locale: LocaleCode,
): boolean {
  if (!manifestInForce()) return true;
  const slug = slugFor("product", sku, locale);
  if (slug === undefined) return false;
  return manifestAdmits(productPath(locale, corridorSlug(iso2, locale), slug));
}

/** Which products a page lists (§2, §5.3). A hub lists the entity's products across destinations. */
async function productsFor(
  pageType: ListingPageType,
  entityKey: string | undefined,
  kind: "category" | "occasion" | undefined,
  iso2: CountryIso2 | undefined,
  locale: LocaleCode,
): Promise<readonly Product[]> {
  if (pageType === "occasionsIndex") return [];
  // The database AND the running manifest (spec 012b AC-5, TASK-296).
  const admitted = (products: readonly Product[], country: CountryIso2) =>
    products.filter((product) =>
      productPageAdmitted(product.sku, country, locale),
    );
  if (pageType === "countryShopRoot" && iso2 !== undefined) {
    return admitted(await listProducts({ countryIso: iso2 }), iso2);
  }
  if (entityKey === undefined || kind === undefined) return [];

  const facets = await facetsFor(kind, entityKey);
  if (facets === undefined) return [];
  if (iso2 !== undefined) {
    return admitted(await listProducts({ facets, countryIso: iso2 }), iso2);
  }

  const seen = new Map<string, Product>();
  for (const country of publishedCountries()) {
    const listed = await listProducts({ facets, countryIso: country });
    for (const product of admitted(listed, country)) {
      seen.set(product.sku, product);
    }
  }
  return [...seen.values()];
}

/** The facet selection an entity stands for: a category's own facet, or the occasion facet. */
async function facetsFor(
  kind: "category" | "occasion",
  key: string,
): Promise<Record<string, readonly string[]> | undefined> {
  if (kind === "occasion") {
    const occasion: Occasion | null = await getOccasion(key);
    return occasion === null ? undefined : { occasion: [occasion.key] };
  }
  const category: Category | null = await getCategory(key);
  return category === null ? undefined : { [category.kind]: [category.key] };
}

/**
 * May the site link into this listing **family** at all (spec 008 AC-20, spec 004 §5.1)?
 *
 * The permission half of every listing link `listingView()` draws — tiles, chips, destination
 * pickers, calendar rows, the shop-root link and crumb, the occasions-index entries. The existence
 * half is `listingExists()`, and a link needs both: `corridorShopEntry()`'s shape, asked here too.
 * Before `/review 98` only the corridor asked, so `published: false` on `country-category`,
 * `country-occasion` or `occasion-hub` switched nothing off and spec 008 §5.1's rollback ("rows
 * back to `published: false`") was a no-op. An unpublished family's links become **text or
 * absence** — whichever the view field allows — never a link (spec 004 AC-14).
 */
function familyPublished(pageType: ListingLinkPageType): boolean {
  return isPublished(listingLinkId(pageType));
}

/** The category tiles of a country shop root: every category that has a page here (§2, §5.3). */
async function tilesFor(
  locale: LocaleCode,
  iso2: CountryIso2,
  now: Date,
): Promise<readonly CategoryTileView[]> {
  // A tile *is* a link into the country-category family, so an unpublished family draws none.
  if (!familyPublished("countryCategory")) return [];
  const memo = newMemo();
  const tiles: CategoryTileView[] = [];
  for (const row of copyRows("category", locale)) {
    if (!(await countryCategoryExists(row.key, iso2, locale, memo))) continue;
    const category = await getCategory(row.key);
    if (category === null) continue;
    const tile = await categoryTileView(category, locale, iso2, { now });
    // `undefined` is "no tile" (no product here, or no authored slug in this locale). The
    // existence rule above already excludes both, so this is the type agreeing with it.
    if (tile === undefined) continue;
    tiles.push(tile);
  }
  return sortBy(tiles, locale, (tile) => tile.name);
}

/**
 * The destination whose calendar the occasions index quotes (§14 design round **Q4**).
 *
 * One rule in one place: the dates in `occasions[].nextDate` and the country the caption names
 * come from this function, so the page cannot print Poland's calendar under another country's
 * name. `undefined` while no destination is live, which leaves every entry undated.
 */
function occasionsIndexDateCountry(): CountryIso2 | undefined {
  return publishedCountries().find(
    (iso2) => countryConfig(iso2).status === "live",
  );
}

/** The occasions index's entries, grouped by the component and dated in the date country (§14 Q4). */
async function occasionEntries(
  locale: LocaleCode,
  from: string,
): Promise<readonly ListingOccasionEntry[]> {
  // Every entry is a link into the occasion-hub family (its `href` is required), so an
  // unpublished family leaves the index with nothing to list rather than with links it may not draw.
  if (!familyPublished("occasionHub")) return [];
  const memo = newMemo();
  const entries: ListingOccasionEntry[] = [];
  for (const row of copyRows("occasion", locale)) {
    if (!(await occasionHubExists(row.key, locale, memo))) continue;
    const occasion = await getOccasion(row.key);
    const slug = slugFor("occasion", row.key, locale);
    if (occasion === null || slug === undefined) continue;
    const dateCountry = occasionsIndexDateCountry();
    entries.push({
      key: row.key,
      name: row.name,
      href: pathOf(locale, "occasionHub", undefined, slug),
      kind: occasion.kind,
      nextDate:
        dateCountry === undefined
          ? null
          : nextDateIn(row.key, dateCountry, from),
    });
  }
  return sortBy(entries, locale, (entry) => entry.name);
}

/** The visible breadcrumb, mirrored one-for-one by the `BreadcrumbList` TASK-115 builds. */
async function breadcrumbFor(
  locale: LocaleCode,
  pageType: ListingPageType,
  countrySlug: string | undefined,
  iso2: CountryIso2 | undefined,
  entityName: string | undefined,
  path: string,
): Promise<readonly ListingCrumb[]> {
  const crumbs: ListingCrumb[] = [
    crumb("common.homeLink", localePath(locale, "home"), false),
  ];

  if (iso2 !== undefined && countrySlug !== undefined) {
    // The all-destinations hub, exactly as spec 007's own trail carries it: the artboards draw
    // four levels on a shop root (Home / Send flowers to / Poland / Flowers), and a country-scoped
    // listing sits under the same parent the corridor page does. `destinationsHubHref()` answers
    // `undefined` while the hub's link id is unpublished, and the crumb is then text rather than a
    // link to a 404 (spec 004 AC-14).
    crumbs.push(
      crumb("breadcrumb.destinations", destinationsHubHref(locale), false),
    );
    // The country crumb links to the corridor guide where one is published and is plain text
    // where it is not (§13 Q1, §14 design round Q7: `guidePublished` is the data flip). It also
    // needs the corridor page **in this locale**: a draft locale has none, and the `de`/`pl`
    // crumb linked to a 404 (`/break 98` escalation 4, TASK-113).
    crumbs.push(
      crumb(
        countryConfig(iso2).nameKey,
        isGuidePublished(iso2) && corridorPageExists(iso2, locale)
          ? localePath(locale, "destinations", countrySlug)
          : undefined,
        false,
      ),
    );
    if (pageType !== "countryShopRoot") {
      crumbs.push(
        crumb(
          "breadcrumb.shopRoot",
          familyPublished("countryShopRoot")
            ? pathOf(locale, "countryShopRoot", countrySlug)
            : undefined,
          false,
        ),
      );
    }
  }

  if (pageType === "categoryHub") {
    // `docs/design/wireframes/category-hub-desktop.dc.html`: Home / Flowers / Roses, and the
    // middle crumb is **text**. `/{locale}/{shopCategory}` is a 404 — no country-less categories
    // index ships (§13 Q4) — and a breadcrumb never links at a page that does not exist
    // (spec 004 AC-14). `breadcrumb.shopRoot` is the same "Flowers" label the country-scoped
    // trail already uses for this level.
    crumbs.push(crumb("breadcrumb.shopRoot", undefined, false));
  }

  if (pageType === "occasionHub" || pageType === "countryOccasion") {
    crumbs.push(
      crumb("breadcrumb.occasions", await occasionsIndexHref(locale), false),
    );
  }

  // The leaf. An `h1` key is a *sentence* that takes the destination as an argument ("Flowers we
  // make for {country}"); a crumb is a *label*, and rendering the heading key with no argument
  // would throw at format time. The shop root's leaf is therefore `breadcrumb.shopRoot` — the same
  // key the deeper pages use for their shop-root crumb, and the artboards' "Flowers".
  const leafKey =
    entityName !== undefined
      ? "breadcrumb.entity"
      : pageType === "countryShopRoot"
        ? "breadcrumb.shopRoot"
        : H1_KEYS[pageType];
  crumbs.push(crumb(leafKey, path, true, entityName));
  return crumbs;
}

/**
 * The page one destination's row links in a hub's destination picker, or `undefined` when the row
 * is text (spec 008 §2 "Links", §5.3; spec 043 §5.2).
 *
 * The country page of the same entity where it exists and its family is published. An occasion
 * hub whose country occasion page does not exist (every evergreen occasion: §14 A1) links that
 * country's **category of the same key** where one exists — "Birthday flowers for France" goes to
 * `/france/flowers/birthday-flowers`, as `occasion-hub-desktop` draws it ("The links go to each
 * country's sympathy-flowers category"). Without it an evergreen hub is a dead end (QA 2026-10-18
 * Q1-12) and AC-35's destination link cannot exist.
 *
 * One rule, two readers: the hub's own picker (`linksFor()`) and the header in context
 * (`hubDestinationHref()`), so the header can never send a buyer somewhere the hub would not.
 */
async function destinationRowHref(
  locale: LocaleCode,
  kind: "category" | "occasion",
  entityKey: string,
  country: CountryIso2,
  memo: CountMemo,
): Promise<string | undefined> {
  const slug = slugFor(kind, entityKey, locale);
  const linkable = familyPublished(
    kind === "category" ? "countryCategory" : "countryOccasion",
  );
  const exists =
    linkable &&
    slug !== undefined &&
    (kind === "category"
      ? await countryCategoryExists(entityKey, country, locale, memo)
      : await countryOccasionExists(entityKey, country, locale, memo));
  if (exists) {
    return pathOf(
      locale,
      kind === "category" ? "countryCategory" : "countryOccasion",
      corridorSlug(country, locale),
      slug,
    );
  }
  if (kind !== "occasion") return undefined;
  const categorySlug = slugFor("category", entityKey, locale);
  if (categorySlug === undefined || !familyPublished("countryCategory")) {
    return undefined;
  }
  return (await countryCategoryExists(entityKey, country, locale, memo))
    ? pathOf(
        locale,
        "countryCategory",
        corridorSlug(country, locale),
        categorySlug,
      )
    : undefined;
}

/**
 * The href a hub's own destination list gives one destination (spec 043 §5.2), or `undefined`
 * when the hub does not exist in this locale or its row for that destination is text.
 *
 * Read by `megaMenuModel()`: on a page in a destination's context the mega menu's hub entries
 * link where the matching hub's picker links that destination, never to a slug guessed from the
 * entity's key (spec 004 §14 A-founder-2026-10-24a item 5; TASK-383).
 */
export async function hubDestinationHref(
  locale: string,
  hub: { readonly kind: "category" | "occasion"; readonly entityKey: string },
  iso2: string,
): Promise<string | undefined> {
  if (!isLocaleCode(locale) || !isCountryIso2(iso2)) return undefined;
  if (!publishedCountries().includes(iso2)) return undefined;
  const memo = newMemo();
  const hubExists =
    hub.kind === "category"
      ? await categoryHubExists(hub.entityKey, locale, memo)
      : await occasionHubExists(hub.entityKey, locale, memo);
  if (!hubExists) return undefined;
  return destinationRowHref(locale, hub.kind, hub.entityKey, iso2, memo);
}

/**
 * The keys of `keys` whose authored category is of kind `occasion`, in input order, each once
 * (spec 043 §5.3 E: the "Categories" panel's second group). Read through the catalogue
 * provider, like every other category fact here.
 */
async function occasionCategoryKeysOf(
  keys: readonly string[],
): Promise<readonly string[]> {
  const out: string[] = [];
  for (const key of new Set(keys)) {
    if ((await getCategory(key))?.kind === "occasion") out.push(key);
  }
  return out;
}

/** Every link §2 asks the page to render, and only to pages that exist. */
async function linksFor(
  locale: LocaleCode,
  pageType: ListingPageType,
  iso2: CountryIso2 | undefined,
  entityKey: string | undefined,
  kind: "category" | "occasion" | undefined,
  self: string,
): Promise<ListingLinks> {
  const memo = newMemo();
  const chips: ChipLinkView[] = [];
  const destinations: ListingDestinationLink[] = [];

  if (
    iso2 !== undefined &&
    kind !== undefined &&
    familyPublished(kind === "category" ? "countryCategory" : "countryOccasion")
  ) {
    // Sibling categories or occasions of this destination — links to real pages, which is what
    // `plan/02` §7 means by "facets worth ranking get a real authored path".
    for (const row of copyRows(kind, locale)) {
      const exists =
        kind === "category"
          ? await countryCategoryExists(row.key, iso2, locale, memo)
          : await countryOccasionExists(row.key, iso2, locale, memo);
      if (!exists) continue;
      const slug = slugFor(kind, row.key, locale);
      if (slug === undefined) continue;
      chips.push(
        ChipLinkViewSchema.parse({
          key: row.key,
          name: copyRow(kind, row.key, locale)?.name ?? row.key,
          href: pathOf(
            locale,
            kind === "category" ? "countryCategory" : "countryOccasion",
            corridorSlug(iso2, locale),
            slug,
          ),
          ...(row.key === entityKey ? { current: true } : {}),
        }),
      );
    }
  }

  if (iso2 === undefined && entityKey !== undefined && kind !== undefined) {
    // The hub's destination picker (§2, §5.3, §13 Q4: countries first). **Every published
    // destination is named**, and the ones whose page exists are the ones that carry an `href`.
    // In the one country order (`publishedCountries(locale)`: `sortWeight`, then the name in this
    // locale's collation); a renderer may collate again and gets the same answer.
    // Which page a row links is `destinationRowHref()`'s, the one rule the header in context reads
    // too (spec 043 §5.2; `hubDestinationHref()`).
    for (const country of publishedCountries(locale)) {
      const href = await destinationRowHref(
        locale,
        kind,
        entityKey,
        country,
        memo,
      );
      destinations.push(
        ListingDestinationLinkSchema.parse({
          iso2: country,
          nameKey: countryConfig(country).nameKey,
          count:
            kind === "category"
              ? await countIn(memo, entityKey, country)
              : await countFor(memo, entityKey, country),
          ...(href === undefined ? {} : { href }),
        }),
      );
    }
  }

  const occasionsIndex = await occasionsIndexHref(locale);

  const destinationsHub = destinationsHubHref(locale);

  return ListingLinksSchema.parse({
    self,
    ...(destinationsHub === undefined ? {} : { destinationsHub }),
    ...(iso2 === undefined ||
    pageType === "countryShopRoot" ||
    !familyPublished("countryShopRoot")
      ? {}
      : {
          shopRoot: pathOf(
            locale,
            "countryShopRoot",
            corridorSlug(iso2, locale),
          ),
        }),
    // The corridor link needs the corridor page **in this locale**, by the rule its route answers
    // with (`corridorPageExists()`): a draft locale has no corridor page, so `/de/{land}/blumen`
    // linked to a 404 (`/break 98` hole 1, TASK-113).
    ...(iso2 !== undefined &&
    isGuidePublished(iso2) &&
    corridorPageExists(iso2, locale)
      ? {
          corridor: localePath(
            locale,
            "destinations",
            corridorSlug(iso2, locale),
          ),
        }
      : {}),
    ...(occasionsIndex === undefined ? {} : { occasionsIndex }),
    chips: sortBy(chips, locale, (chip) => chip.name),
    // The one country order (`publishedCountries(locale)`, TASK-381), not the registry file's.
    destinations,
  });
}

/* -------------------------------------------------------------------------- */
/* The CI step summary (spec 008 §11, AC-3).                                  */
/* -------------------------------------------------------------------------- */

/** How many pages of each type exist in one locale, and how many categories fell below the floor. */
export interface LocaleExistenceCounts {
  readonly locale: LocaleCode;
  readonly countryShopRoot: number;
  readonly countryCategory: number;
  readonly countryOccasion: number;
  readonly categoryHub: number;
  readonly occasionHub: number;
  readonly occasionsIndex: number;
  /** Every listing URL this locale has — named `urlCount` because `fo/no-float-money` reads a
   * `total` as money (`plan/12` §2). */
  readonly urlCount: number;
  /** (category, destination) pairs with ≥1 product but fewer than the floor — §11's honest number. */
  readonly belowFloor: number;
}

/**
 * The per-locale existence counts of §11 — "how many listing URLs exist, and does that exceed the
 * countries and categories that pass the floor?" as one function and one number.
 */
export async function existenceCounts(): Promise<
  readonly LocaleExistenceCounts[]
> {
  const memo = newMemo();
  const counts: LocaleExistenceCounts[] = [];

  for (const locale of listingLocales()) {
    const pages = await listingPages(locale);
    const of = (pageType: ListingPageType): number =>
      pages.filter((page) => page.pageType === pageType).length;

    let belowFloor = 0;
    for (const iso2 of publishedCountries()) {
      for (const row of copyRows("category", locale)) {
        if (!hasAuthoredSlug("category", row.key, locale)) continue;
        if ((await getCategory(row.key)) === null) continue;
        const count = await countIn(memo, row.key, iso2);
        if (count > 0 && count < PRODUCT_COUNT_FLOOR) belowFloor += 1;
      }
    }

    counts.push({
      locale,
      countryShopRoot: of("countryShopRoot"),
      countryCategory: of("countryCategory"),
      countryOccasion: of("countryOccasion"),
      categoryHub: of("categoryHub"),
      occasionHub: of("occasionHub"),
      occasionsIndex: of("occasionsIndex"),
      urlCount: pages.length,
      belowFloor,
    });
  }

  return counts;
}

/**
 * Write the counts where CI reads them: `$GITHUB_STEP_SUMMARY` when the runner set one, stdout
 * otherwise (the shape `scripts/corridor-check.ts` and `seed/check.ts` use).
 *
 * It lives in the module rather than in a `scripts/` entry point because the module is the only
 * place the counts can be computed: every read below it goes through spec 005's provider seam and
 * the `@/` alias, and this module's graph reaches `@/modules/ui` — React components and
 * `next/font` — so `node scripts/*.ts`, which resolves neither, cannot import it at all
 * (`ERR_MODULE_NOT_FOUND: @/config`, verified in `/review 76`'s fix round).
 *
 * **It therefore has no call site yet, deliberately** (`/review 76` ruling 4). The call site is
 * `generateStaticParams` — the same function whose output the numbers describe (AC-3) — which
 * **TASK-109** adds for the country shop root and TASK-110…112 for the other five types; AC-3's
 * "printed to the CI step summary" is satisfied there, in the build that produces the URLs, and
 * not by a second enumeration in a script that would be a second answer to the same question. The
 * function, its Markdown and its `GITHUB_STEP_SUMMARY` branch are tested here today.
 */
export async function writeExistenceSummary(
  env: Readonly<Record<string, string | undefined>> = process.env,
  write: (text: string) => void = writeStepSummaryStdout,
): Promise<string> {
  const summary = [
    existenceSummaryMarkdown(await existenceCounts()),
    thinCoreHubsMarkdown(await thinCoreHubs()),
  ]
    .filter((part) => part !== "")
    .join("\n\n");
  const stepSummary = env["GITHUB_STEP_SUMMARY"];
  if (stepSummary !== undefined && stepSummary !== "") {
    // `node:fs` is reached by a **dynamic** import, and only on the branch that needs it: this
    // module is on the render path of the shared route files (TASK-109), and
    // `tests/unit/corridor-corpus-index.test.ts` keeps a filesystem import off that graph
    // (`/review 63` carry-forward (b)). The only caller is `generateStaticParams`, which runs at
    // build time in a Node runtime; a request never takes this branch, so nothing is loaded for
    // it.
    const { appendFileSync } = await import("node:fs");
    appendFileSync(stepSummary, `${summary}\n`, "utf8");
  } else {
    write(`${summary}\n`);
  }
  return summary;
}

/** One hub that shows fewer core cards than the listing floor (spec 008 §14 A-founder-2026-10-24a). */
export interface ThinCoreHub {
  readonly locale: LocaleCode;
  readonly pageType: "categoryHub" | "occasionHub";
  readonly entityKey: string;
  readonly path: string;
  readonly coreCount: number;
}

/**
 * The hubs whose grid holds fewer core products than `PRODUCT_COUNT_FLOOR` (spec 008 §14
 * A-founder-2026-10-24a "Hubs": such a hub "still exists ... the build's listing summary prints
 * each such hub as a warning for the coverage matrix"; TASK-388). Existence is unchanged (AC-70
 * counts every tagged product); this is the coverage signal only.
 */
export async function thinCoreHubs(
  locales: readonly LocaleCode[] = listingLocales(),
): Promise<readonly ThinCoreHub[]> {
  const thin: ThinCoreHub[] = [];
  for (const locale of locales) {
    const range = await coreRange(locale);
    for (const page of await listingPages(locale)) {
      if (page.pageType !== "categoryHub" && page.pageType !== "occasionHub") {
        continue;
      }
      // Each hub's count is `hubCoreState()`'s, the grid's own reading (TASK-438).
      const hub = await hubTagged({
        pageType: page.pageType,
        locale,
        ...(page.entityKey === undefined ? {} : { entityKey: page.entityKey }),
      });
      const coreCount =
        hub === undefined
          ? 0
          : (await hubCoreProducts(hub.tagged, locale, range)).length;
      if (coreCount >= PRODUCT_COUNT_FLOOR) continue;
      thin.push({
        locale,
        pageType: page.pageType,
        entityKey: page.entityKey ?? "",
        path: page.path,
        coreCount,
      });
    }
  }
  return thin;
}

/** The thin hubs as a warning list for the step summary; empty when there are none. */
export function thinCoreHubsMarkdown(hubs: readonly ThinCoreHub[]): string {
  if (hubs.length === 0) return "";
  return [
    `Warning: ${String(hubs.length)} hubs show fewer than ${String(PRODUCT_COUNT_FLOOR)} core products (coverage matrix):`,
    "",
    ...hubs.map(
      (hub) => `- ${hub.path}: ${String(hub.coreCount)} core products`,
    ),
  ].join("\n");
}

/** The counts as the Markdown table §11 asks CI to print. No colour, no emoji, one table. */
export function existenceSummaryMarkdown(
  counts: readonly LocaleExistenceCounts[],
): string {
  const header = [
    "### Listing existence set (spec 008 §2, §11; floor " +
      String(PRODUCT_COUNT_FLOOR) +
      ")",
    "",
    "| Locale | Shop roots | Country categories | Country occasions | Category hubs | Occasion hubs | Occasions index | Total | Below floor |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  const rows = counts.map((count) =>
    [
      `| ${count.locale}`,
      String(count.countryShopRoot),
      String(count.countryCategory),
      String(count.countryOccasion),
      String(count.categoryHub),
      String(count.occasionHub),
      String(count.occasionsIndex),
      String(count.urlCount),
      `${String(count.belowFloor)} |`,
    ].join(" | "),
  );
  return [...header, ...rows, ""].join("\n");
}
