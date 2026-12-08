/**
 * The `ui` module's public surface (spec 004 §2 "Where the design system lives", §13 Q9;
 * TASK-045), in the shape `tests/unit/i18n-barrel.test.ts` established for spec 003.
 *
 * Two things are pinned. First, that the barrel exports **components, pure functions and the
 * contrast manifest — and no token values**: a TypeScript copy of the palette would drift from
 * `globals.css` the first time someone edited one of them, and `fo/no-raw-color` would have to
 * grant it an exception. Second, that the module is registered where the boundary system can see
 * it: `MODULES` in `scripts/check-layout.ts`, whose zones `eslint/modules.js` generates.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { MODULES } from "../../scripts/check-layout.ts";
import * as ui from "../../src/modules/ui/index.ts";

describe("src/modules/ui barrel", () => {
  it("is registered in the module manifest, so the boundary lint covers it", () => {
    expect(MODULES).toContain("ui");
  });

  it("exports exactly the documented surface", () => {
    expect(Object.keys(ui).sort()).toEqual(
      [
        // fonts
        "bodyFont",
        "displayFont",
        "fontVariables",
        // icons
        "ICON_NAMES",
        "Icon",
        "MIRRORED_IN_RTL",
        "Mark",
        "Wordmark",
        // chrome (TASK-048); the notice bar's price claim, which the `@header` slot passes
        // everywhere but the locale home (TASK-176)
        "NoticePriceClaim",
        "SiteHeader",
        // the mega menu's model, which the catalogue builds and the header draws (TASK-383)
        "MegaColumnSchema",
        "MegaEntrySchema",
        "MegaFeaturedSchema",
        "MegaMenuModelSchema",
        "MegaPanelSchema",
        "panelEntries",
        // layout primitives
        "CONTAINER_WIDTHS",
        "Cluster",
        "Container",
        "GAPS",
        "Grid",
        "PAGE_FRAME",
        "Row",
        "Stack",
        // accessibility primitives
        "SkipLink",
        "VisuallyHidden",
        // type primitives
        "DISPLAY_SIZES",
        "Display",
        "Eyebrow",
        "Label",
        "LiveRegion",
        "TEXT_SIZES",
        "TEXT_LINK_VARIANTS",
        "TEXT_TONES",
        "Text",
        "TextLink",
        // v2 primitives (§14 A21; TASK-175)
        // the phone primitives and the back link's ancestor (TASK-195)
        "breadcrumbAncestor",
        "GalleryDots",
        "HorizontalScroller",
        "SegmentedControl",
        "StickyActionBar",
        "Breadcrumbs",
        "FACTS_DENSITIES",
        "Fact",
        "FactsList",
        "NoticeBar",
        "PRICE_VARIANTS",
        "Price",
        // controls and content
        "BUTTON_SIZES",
        "BUTTON_STATES",
        "BUTTON_VARIANTS",
        "Button",
        "CHIP_TONES",
        "Chip",
        "PHOTO_RATIOS",
        "Photo",
        "Placeholder",
        // contrast manifest
        "CONTRAST_PAIRS",
        "CONTRAST_THRESHOLDS",
        "colorTokenNames",
        "contrastRatio",
        "evaluateContrastPairs",
        "formatContrastTable",
        "parseOklch",
        "parseThemeTokens",
        "relativeLuminance",
        "resolveColorToken",
        // chrome: the footer, its view projection and the three ids the rest of the system
        // names (TASK-049)
        "CONSENT_REOPEN_ATTRIBUTE",
        "FOOTER_ID_PREFIX",
        "REMINDERS_ANCHOR",
        "REMINDERS_ENDPOINT",
        "REMINDERS_FIELD_ID",
        "SiteFooter",
        "TrustMarks",
        "companyIdentity",
        "footerView",
        // the deferral of non-critical islands until the LCP paint (spec 004 §14
        // A-founder-2026-10-15b; TASK-244): a client component that renders nothing until the
        // paint, which the layout wraps the language popup in. The set is not exported.
        "AfterPaint",
        // consent: the sheet's Server Component, its register/catalogue projection, the zod-free
        // `fo_consent` reader and writer, and the gallery's inert states (TASK-051). The islands
        // themselves are **not** here: they are reached through `ConsentBanner` and two
        // `next/dynamic` boundaries, so no route can import a `"use client"` module directly and
        // put it in the initial bundle.
        "CONSENT_ENDPOINT",
        "ConsentBanner",
        "choicesOf",
        "clearConsentCookie",
        "consentView",
        "lifetimeLabel",
        "parseConsentCookie",
        "rawCookieValue",
        "serialiseConsentCookie",
        // media: the wrapper, the slot table and the R2 loader seam (TASK-052)
        "MEDIA_SLOTS",
        "MEDIA_SLOT_SPECS",
        "Media",
        "getMediaLoader",
        "mediaSlot",
        "placeholderLoader",
        "r2Loader",
        "setMediaLoader",
        // media: the asset path, the variant loader, the LCP preload and the honesty label
        // (TASK-079). `MediaAsset` has no `alt` prop — alt text is data (spec 006 AC-18) — and
        // `MediaProvenanceNote` has no suppression prop (AC-17). The manifest and loader seams
        // are exported for the data-flip (TASK-080) and R2-flip (TASK-083) proofs.
        "MediaAsset",
        "MediaProvenanceNote",
        "PAGE_FORMATS",
        "PLACEHOLDER_REASONS",
        "SEED_SLOT_TO_UI_SLOT",
        "altFor",
        "assertSinglePriority",
        "assetById",
        "assetsForProduct",
        "boxForAsset",
        "committedMediaManifest",
        "getMediaManifest",
        "isDisplayable",
        "needsAiProvenanceNote",
        "preloadArgsFor",
        "r2VariantLoader",
        "resolveLoader",
        "resolveMedia",
        "setMediaManifest",
        "setVariantLoader",
        "splitVariantLoader",
        "srcSetFor",
        "staticVariantLoader",
        "uiSlotForSeedSlot",
        "variantsFor",
        // the locale home's first band and the sentence picker (TASK-052, v2 by TASK-177)
        "DESTINATIONS_ANCHOR",
        "HEADING_EM",
        "HOME_BLEED",
        "HOME_SECTION",
        "SENTENCE_FIELDS",
        "SENTENCE_IDS",
        "SentencePicker",
        "SentenceQuerySchema",
        "isSentenceDestination",
        "sentenceAction",
        "sentenceDestinations",
        "sentenceOccasions",
        "sentenceTarget",
        "DATE_OCCASION_KEYS",
        // TASK-080: the hero band's asset id, the locale home's one honesty label and the list of
        // asset ids it covers, and the occasion tile's asset-id derivation. All four exist so that
        // landing a photograph is a data change with no edit under `src/app/` (spec 006 AC-20).
        "HOME_HERO_ASSET",
        "HomeHero",
        // the v3 home, products first (spec 004 §14 A-founder-2026-10-24a item 4; TASK-386,
        // TASK-387): the sections, their view model and the tighter rhythm.
        "HOME_OCCASION_GROUP",
        "HOME_V3_SECTION",
        "HomeCardViewSchema",
        "HomeComingUp",
        "HomeOccasionTabs",
        "HomePickerViewSchema",
        "HomePriceWords",
        "HomeSelection",
        "HomeViewSchema",
        "homeItemListEntries",
        "PROOF_FACTS",
        "ProofRow",
        // the locale home's lower sections and the trust strip (TASK-053)
        "FAQ_ENTRIES",
        "HOW_IT_WORKS_STEPS",
        "HomeFaq",
        "HowItWorks",
        "OCCASIONS_ANCHOR",
        "OccasionTiles",
        "occasionAssetId",
        "TRUST_CLAIMS",
        "TrustStrip",
        "occasionDateViews",
        "occasionTiles",
        // the three data-gated sections and their provider seams (TASK-054). The `with*Provider`
        // injection hooks are deliberately absent: spec 003's rule is that a caller able to swap
        // a provider at runtime turns the seam into global mutable configuration, so the tests
        // reach them by module path and the gallery uses each section's `provider` prop.
        "DestinationsGrid",
        "REVIEWS_ANCHOR",
        "REVIEW_KINDS",
        "ReviewsSection",
        "TRENDING_BASES",
        // spec 022a (TASK-371): the review form's star radio group and the stars it displays.
        "RatingStars",
        "StarRadioGroup",
        // spec 022a §5.3 (TASK-373): the review display on the product page and `/reviews`, the
        // shown average and the two links it builds.
        "RatingSummary",
        "ReviewCard",
        "ReviewList",
        "ReviewsBlock",
        "ReviewsPageView",
        "ReviewsTitleLine",
        "reportHref",
        "reviewsPageHref",
        "visibleAverage",
        "destinationStatusProviderOf",
        "emptyTrendingProvider",
        "getDestinationStatusProvider",
        "getReviewsProvider",
        "getTrendingProvider",
        "reviewsProviderOf",
        "staticDestinationStatusProvider",
        "staticReviewsProvider",
        "staticTrendingProvider",
        "trendingProviderOf",
        // spec 008's listing primitives and the view models they render from (TASK-108). Seven
        // Server Components, three schemas, two enums and the one URL builder pagination needs.
        // `ProductCardViewSchema` is the surface AC-6 names: it has no field for a badge, a
        // rating, a review count, an old price or an add-to-basket.
        "CategoryChipRow",
        "CategoryTileViewSchema",
        "ChipLinkViewSchema",
        "FromPriceChip",
        // `HubCardViewSchema` is `ProductCardViewSchema` with the money omitted, and
        // `hasCardPrice()` is the discriminator `ProductCard` reads: a destination-less hub shows
        // no price, and the shape is what says so (spec 008 §14 A3; TASK-112).
        "HubCardViewSchema",
        // spec 008 AC-6's two forms (spec 004 §14 A-founder-2026-10-24a; TASK-381): the
        // country-less card (`HubCardViewSchema`'s new name), either form, and the country card's
        // delivery-slot facts for the countdown.
        "CountryLessCardViewSchema",
        "ListingCardViewSchema",
        "DeliverySlotViewSchema",
        "DeliverySlotsViewSchema",
        "LISTING_SORTS",
        "ListingEmpty",
        "ListingGrid",
        // spec 004 §14 A-founder-2026-10-19b clause 3 (TASK-285): where a grid's example label
        // is displayed, asked alike by the grid and by the page that places the label.
        "GRID_PROVENANCE_MODES",
        "GridProvenance",
        "gridProvenanceMode",
        // spec 043 §5.2 (TASK-290): the stable photo-first partition every product list uses.
        "photoFirst",
        "ListingSortSchema",
        // TASK-187, redrawn by TASK-289 (spec 043 §14 A-founder-2026-10-22 item 3): the compact
        // sort pill on the listing's toolbar row. A Server Component GET form over
        // `LISTING_SORTS`, not a generic form control; its chevron is the "How we sort" one too.
        "ChevronDown",
        "ListingSortForm",
        "ListingToolbar",
        "MediaSlotSchema",
        "PRICE_LABEL_KEYS",
        "PRICE_NOTE_KEYS",
        "PRODUCT_PROVENANCE",
        "Pagination",
        "PriceLabelKeySchema",
        "PriceNoteKeySchema",
        // spec 004 §14 A21 clause 6 (TASK-178): the equivalents line's shape and its message
        // values, the product page's only since A-founder-2026-10-19b clause 2 (TASK-285).
        "PriceEquivalentsViewSchema",
        "equivalentsMessageValues",
        // the chooser's form (spec 004 §14 A-founder-2026-10-24a item 3; TASK-385)
        "CountryPicker",
        "ProductCard",
        "ProductCardPhotoSchema",
        "ProductCardViewSchema",
        "ProductProvenanceSchema",
        "SORT_LABEL_KEYS",
        "hasCardPrice",
        "pageHref",
        // the product page's six primitives (spec 009 §5.2; TASK-126, TASK-127): Server
        // Components and two pure label readers. `ProductPage` itself is imported by the route
        // directly, because it reaches Caveat (`tests/unit/fonts.test.ts`, PR 168 hole 3). `PriceSummary` is the "real money" this file's
        // non-goal case below names as 009's: it formats `productView()`'s amounts and computes
        // none, so it is not the generic `Price` block the case bans.
        "AddonPriceList",
        "DateChip",
        "DeliveryDatePicker",
        "Gallery",
        "PriceSummary",
        "TierSelector",
        "dateChipState",
        "tierLabel",
        // spec 050's share block (TASK-486) is the one module outside `ui` that draws a checkout
        // button and a code slot; it reaches them through this barrel (TASK-528, plan/01 §5).
        "checkoutButtonClass",
        "codeSlot",
        "withCodes",
        // TASK-395: the waitlist form and its two boxes; the chooser draws the done box.
        "WaitlistForm",
        "WAITLIST_ERROR_BOX",
        "WAITLIST_OK_BOX",
      ].sort(),
    );
  });

  /**
   * Spec §3's non-goals, as an assertion (`/review 27` required change 2).
   *
   * "No input, select, textarea or form component ships here beyond the consent controls; the
   * design system's form layer is written against the checkout's real fields rather than guessed"
   * (§3, §13 Q10) and "no price is rendered in this spec" (§8). A `Field` and a `Price` were
   * written and removed; this is what stops them, or a differently-named equivalent, coming back
   * before the task that owns the real fields (010/013) and the real money (005/008/009).
   */
  it("exports no form control, and no price block that could format money (spec §3, §8; §14 A21 clause 8)", () => {
    const exported = Object.keys(ui);
    for (const banned of [
      "Field",
      "FIELD_STATES",
      "Form",
      "Input",
      "Select",
      "Textarea",
      "Checkbox",
      "Radio",
      "PRICE_SIZES",
      "Money",
    ]) {
      expect(exported, banned).not.toContain(banned);
    }
    // A21 clause 8 adds `Price` to TASK-175's primitives "with the equivalents slot empty". It is a
    // presentation block only: it takes `formatMoney`'s output as a string and never imports the
    // formatter, so money is still formatted in exactly one place (CLAUDE.md).
    expect(exported).toContain("Price");
    const priceSource = readFileSync(
      resolve(__dirname, "../../src/modules/ui/primitives/Price.tsx"),
      "utf8",
    );
    expect(priceSource).not.toMatch(/from "[^"]*i18n[^"]*"/);
    expect(priceSource).not.toMatch(/formatMoney\(|Intl\./);
  });

  it("exports no colour, size or duration value (the tokens stay in globals.css)", () => {
    // The exported strings, and why each is a string: `fontVariables` names CSS variables rather
    // than font files, and TASK-049's five are DOM contracts — an attribute the consent island
    // binds to, a form action, and the id prefix and ids the reminder stub redirects to. None of
    // them is a token value, which is what this assertion is about.
    const EXPECTED_STRINGS = [
      // TASK-051's is a URL path, the route the consent island posts a decision to.
      "CONSENT_ENDPOINT",
      "CONSENT_REOPEN_ATTRIBUTE",
      "FOOTER_ID_PREFIX",
      "REMINDERS_ANCHOR",
      "REMINDERS_ENDPOINT",
      "REMINDERS_FIELD_ID",
      // TASK-052: `DESTINATIONS_ANCHOR` is a DOM contract (the id the finder's `Continue` points
      // at and TASK-054's destinations grid inherits), and `HOME_BLEED` is a *utility list*
      // (`px-md md:px-[56px]`) rather than a token value — it is exported so the home's sections
      // and the header can be pinned to the same inline gutter by a test.
      "DESTINATIONS_ANCHOR",
      "HOME_BLEED",
      // TASK-177: the section rhythm (a utility list, like `HOME_BLEED`), the picker's DOM ids and
      // field names (DOM contracts) and the date → occasion-key map (data keys).
      "HOME_SECTION",
      "SENTENCE_FIELDS",
      "SENTENCE_IDS",
      "DATE_OCCASION_KEYS",
      // TASK-080: the id of the hero band's asset in `seed/data/media.json` — a *data* key, like
      // the anchors above are DOM keys, and nothing a token could ever be.
      "HOME_HERO_ASSET",
      // TASK-053: the id of the occasion grid — a DOM contract for the same reasons, and the
      // anchor spec 008's occasion hub will be linked from.
      "OCCASIONS_ANCHOR",
      // TASK-054: the ids of the two gated sections — DOM contracts, like the three above.
      "REVIEWS_ANCHOR",
      // TASK-386, TASK-387: the v3 home's section rhythm (a utility list) and its occasion radio
      // group's `name` (a DOM contract).
      "HOME_V3_SECTION",
      "HOME_OCCASION_GROUP",
      // TASK-186: the page frame, a utility list like `HOME_BLEED`, shared by the header and every
      // page's `Container` so the two cannot drift (spec 004 §14 A23 clause 2).
      "PAGE_FRAME",
      // TASK-395: the waitlist's error and done boxes, utility lists like `HOME_BLEED`.
      "WAITLIST_ERROR_BOX",
      "WAITLIST_OK_BOX",
      "fontVariables",
    ];
    for (const [name, value] of Object.entries(ui)) {
      if (typeof value !== "string") continue;
      expect(value, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(value, name).not.toMatch(/(?<![a-z])(?:rgba?|hsla?|oklch)\s*\(/);
      expect(EXPECTED_STRINGS, name).toContain(name);
    }
  });

  it("exports every component as a function, so none carries state or config", () => {
    for (const name of [
      "Button",
      "Chip",
      "Cluster",
      "Container",
      "Display",
      "Grid",
      "Icon",
      "Label",
      "Mark",
      "Photo",
      "Placeholder",
      "Row",
      "SkipLink",
      "Stack",
      "Text",
      "VisuallyHidden",
    ]) {
      expect(typeof (ui as Record<string, unknown>)[name], name).toBe(
        "function",
      );
    }
  });
});
