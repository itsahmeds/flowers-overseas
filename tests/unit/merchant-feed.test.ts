/**
 * Spec 046's Google Merchant feed (TASK-453): eligibility, the whole-feed gates, the per-product
 * predicate and the attribute mapping, the route, and the crawler-facing parity (T-01, T-02, T-04
 * to T-16, T-19 unit half, T-20, T-26).
 *
 * Phase 0 serves an empty feed by construction, so the operational fixture is Poland made live as
 * the product page's contract tests make it (`tests/contract/pdp-schema.test.ts`): a florist
 * through spec 007's provider seam, the corridor's live term and the product's reviewed-copy term
 * switched on where the data enters, and the product's committed imagery re-labelled as a
 * `partner` photograph (every committed image is `ai`, which the feed refuses). Every value an item
 * carries is asserted against the page's own builders (`productView()`, `productOfferNode()`,
 * `offerProjection()`), never a hand-typed price.
 */
import { XMLParser } from "fast-xml-parser";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { MediaManifest } from "../../src/modules/ui";

/** The switches the mocks below read; Phase 0 everywhere unless a case says otherwise. */
const state = {
  indexable: false,
  corridorLive: false,
  /** The SKUs `listProducts({ countryIso })` answers with, in this order. */
  skus: undefined as readonly string[] | undefined,
  /** Re-labels or trims the committed media manifest. */
  photos: undefined as ((manifest: MediaManifest) => MediaManifest) | undefined,
  /** Changes the view the page would render, after it is built. */
  view: undefined as (<T extends object>(view: T) => T) | undefined,
  /** The route's reads: the country flag (`undefined`: no row), checkout's mode, the florists. */
  feedFlag: undefined as boolean | undefined,
  checkoutMode: "closed",
  florists: [] as { code: string; legalName: string }[],
};

vi.mock("../../src/lib/flags.ts", () => ({
  isEnabled: async () => {
    if (state.feedFlag !== undefined) return state.feedFlag;
    const unseeded = new Error("merchant.google_feed has no row");
    unseeded.name = "FlagNotSeededError";
    throw unseeded;
  },
}));

vi.mock("../../src/lib/db.ts", () => ({
  withSystemContext: async () => state.florists,
}));

vi.mock("../../src/modules/checkout/mode.ts", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/modules/checkout/mode.ts")
  >()),
  currentCheckoutMode: async () => state.checkoutMode,
}));

vi.mock("../../src/modules/catalog/read.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/modules/catalog/read.ts")>();
  return {
    ...actual,
    isProductIndexable: async (
      ...args: Parameters<typeof actual.isProductIndexable>
    ) => state.indexable || (await actual.isProductIndexable(...args)),
    listProducts: async (query?: { countryIso?: string }) => {
      const products = await actual.listProducts(query);
      if (query?.countryIso === undefined || state.skus === undefined) {
        return products;
      }
      return state.skus.map(
        (sku) =>
          products.find((product) => product.sku === sku) ?? {
            ...products[0],
            sku,
          },
      );
    },
  };
});

// The Polish catalogue's reviewed share is Phase 0's: the locale term is switched with the copy.
vi.mock("../../src/modules/i18n/review.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/modules/i18n/review.ts")>();
  return {
    ...actual,
    isLocaleIndexable: (locale: string) =>
      state.indexable || actual.isLocaleIndexable(locale),
  };
});

vi.mock("../../src/modules/geo/corridor.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/modules/geo/corridor.ts")>();
  return {
    ...actual,
    corridorState: (...args: Parameters<typeof actual.corridorState>) =>
      state.corridorLive ? "live" : actual.corridorState(...args),
  };
});

vi.mock("../../src/modules/catalog/photos.ts", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../src/modules/catalog/photos.ts")
    >();
  const ui = await import("../../src/modules/ui/index.ts");
  // The static provider answers with the manifest in force, so the committed one is kept from the
  // first read and every case re-labels that, never the previous case's.
  let committed: MediaManifest | undefined;
  return {
    ...actual,
    catalogPhotos: async () => {
      committed ??= await actual.catalogPhotos();
      const photos = state.photos?.(committed) ?? committed;
      ui.setMediaManifest(photos);
      return photos;
    },
  };
});

vi.mock("../../src/modules/catalog/product.ts", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../src/modules/catalog/product.ts")
    >();
  return {
    ...actual,
    productView: async (...args: Parameters<typeof actual.productView>) => {
      const view = await actual.productView(...args);
      return view === undefined || state.view === undefined
        ? view
        : state.view(view);
    },
  };
});

const { TRADING_NAME } = await import("../../src/config/company.data.ts");
const { RELAY_PATTERNS } = await import("../../src/config/honesty.ts");
const {
  buildGoogleFeed,
  eligibleFeedKeys,
  googleFeedDocument,
  longestNonDeliveryRun,
  previewGoogleFeed,
  productOfferNode,
  productView,
} = await import("../../src/modules/catalog/index.ts");
const { offerProjection } =
  await import("../../src/modules/catalog/pricing/project.ts");
const { withActivePartnersProvider } =
  await import("../../src/modules/geo/partners.ts");
const { moneyDecimalString } = await import("../../src/modules/i18n/index.ts");
const {
  CANONICAL_HOST,
  GoogleFeedItemSchema,
  GoogleFeedKeySchema,
  SITEMAP_CHILDREN,
  absoluteUrl,
  availabilityFromSchemaOrg,
  googleFeedXml,
  robotsTxt,
  sitemapChildDocument,
  sitemapIndexDocument,
} = await import("../../src/modules/seo/index.ts");
const { productSearchParams } =
  await import("../../src/modules/catalog/product.ts");
const { productParameterRewriteRules } =
  await import("../../src/lib/product-rewrites.ts");
const { GET } = await import("../../src/app/feeds/google/[feedKey]/route.ts");

type Options = Parameters<typeof buildGoogleFeed>[1];
type Deployment = Options["deployment"];
type Build = NonNullable<Awaited<ReturnType<typeof buildGoogleFeed>>>;

const ORIGIN = `https://${CANONICAL_HOST}`;
const INDEXING: Deployment = { environment: "production", siteUrl: ORIGIN };
const FEED = "pl-pl";
const SKU = "FO-BQ-001";
const IDENTITY = { locale: "pl", countryIso: "PL", sku: SKU } as const;
/** Wednesday 9 September 2026, 09:00 Warsaw: inside the committed FX snapshot's window. */
const NOW = new Date("2026-09-09T07:00:00Z");
/**
 * Saturday 6 March 2027, 15:00 Warsaw: past the day's own cutoff, Sunday closed, and before Women's
 * Day's order-by (6 March, 18:00), so Monday 8 March, a peak day, is the first selectable date.
 */
const PEAK = new Date("2027-03-06T14:00:00Z");
const PEAK_DAY = "2027-03-08";

const OPEN: Options = {
  deployment: INDEXING,
  flags: { feedOn: true, checkoutReal: true },
  floristTerms: [],
  now: NOW,
};

/** The product's committed images, re-labelled with `source` (and optionally trimmed). */
function photosAs(
  source: string,
  options: { readonly maxWidth?: number; readonly reviewState?: string } = {},
): (manifest: MediaManifest) => MediaManifest {
  return (manifest) => {
    const own = new Set(
      manifest.assets
        .filter((asset) => asset.productSku === SKU)
        .map((asset) => asset.id),
    );
    return {
      ...manifest,
      assets: manifest.assets.map((asset) =>
        own.has(asset.id)
          ? {
              ...asset,
              source,
              reviewState: options.reviewState ?? asset.reviewState,
            }
          : asset,
      ),
      variants: manifest.variants.filter(
        (variant) =>
          !own.has(variant.assetId) ||
          variant.width <= (options.maxWidth ?? Number.POSITIVE_INFINITY),
      ),
    };
  };
}

/** Poland operational, with a florist, and `SKU` the only product asked about. */
function operational(): void {
  state.indexable = true;
  state.corridorLive = true;
  state.skus = [SKU];
  state.photos = photosAs("partner");
}

const partnered = { hasActivePartners: (iso2: string) => iso2 === "PL" };

async function build(
  options: Partial<Options> = {},
  feedKey = FEED,
): Promise<Build> {
  const result = await withActivePartnersProvider(partnered, () =>
    buildGoogleFeed(feedKey, { ...OPEN, ...options }),
  );
  if (result === undefined) throw new Error(`${feedKey} must be eligible`);
  return result;
}

async function pageView() {
  const view = await withActivePartnersProvider(partnered, () =>
    productView(IDENTITY, {
      parameterised: false,
      deployment: INDEXING,
      now: NOW,
    }),
  );
  if (view === undefined) throw new Error(`${SKU} to PL must be a page`);
  return view;
}

afterEach(() => {
  vi.unstubAllEnvs();
  state.feedFlag = undefined;
  state.checkoutMode = "closed";
  state.florists = [];
  state.indexable = false;
  state.corridorLive = false;
  state.skus = undefined;
  state.photos = undefined;
  state.view = undefined;
});

const TIMEOUT_MS = 30_000;

describe("eligibility (AC-2, T-01)", () => {
  it("is exactly Poland's native-currency locale while Poland is the one live destination", async () => {
    expect(await eligibleFeedKeys()).toEqual(["pl-pl"]);
  });

  it("parses `{iso2}-{locale}` and refuses any other spelling", () => {
    expect(GoogleFeedKeySchema.parse("gb-en-gb")).toEqual({
      key: "gb-en-gb",
      iso2: "GB",
      locale: "en-gb",
    });
    for (const malformed of ["PL_pl", "PL-pl", "pl", "pl-pl.xml", "p-pl"]) {
      expect(GoogleFeedKeySchema.safeParse(malformed).success, malformed).toBe(
        false,
      );
    }
  });

  it("builds nothing for an ineligible or unknown key", async () => {
    for (const key of ["pl-en", "pl-en-gb", "pl-de", "de-de", "xx-yy"]) {
      expect(await buildGoogleFeed(key, OPEN), key).toBeUndefined();
      expect(await previewGoogleFeed(key, OPEN), key).toBeUndefined();
    }
  });
});

describe(
  "the whole-feed gates (AC-3, AC-4, AC-5; T-04, T-05)",
  { timeout: TIMEOUT_MS },
  () => {
    it("serves one item with every gate open", async () => {
      operational();
      const feed = await build();
      expect(feed.closedBy).toBeNull();
      expect(feed.items.map((item) => item.id)).toEqual(["FO-BQ-001.PL.pl"]);
    });

    it("serves zero items on every deployment but production on the canonical host", async () => {
      operational();
      const closed: Deployment[] = [
        { environment: "development", siteUrl: "http://localhost:3000" },
        { environment: "preview", siteUrl: "https://fo-pr.up.railway.app" },
        {
          environment: "staging",
          siteUrl: "https://staging.flowersoverseas.com",
        },
        { environment: "production", siteUrl: "https://fo.up.railway.app" },
      ];
      for (const deployment of closed) {
        const feed = await build({ deployment });
        expect(feed.closedBy, deployment.siteUrl).toBe(
          "not_indexing_environment",
        );
        expect(feed.items).toEqual([]);
      }
    });

    it("serves zero items while the flag is off, and names it first", async () => {
      operational();
      const feed = await build({
        flags: { feedOn: false, checkoutReal: false },
      });
      expect(feed.closedBy).toBe("flag_off");
      expect(feed.items).toEqual([]);
      expect(feed.exclusions).toEqual([]);
    });

    it("serves zero items while a buyer cannot really pay", async () => {
      operational();
      const feed = await build({
        flags: { feedOn: true, checkoutReal: false },
      });
      expect(feed.closedBy).toBe("checkout_not_real");
      expect(feed.items).toEqual([]);
    });

    it("previews the items behind closed gates, reporting each gate's state", async () => {
      operational();
      const preview = await withActivePartnersProvider(partnered, () =>
        previewGoogleFeed(FEED, {
          ...OPEN,
          deployment: { environment: "staging", siteUrl: ORIGIN },
          flags: { feedOn: false, checkoutReal: false },
        }),
      );
      expect(preview?.preview).toBe(true);
      expect(preview?.gates).toEqual({
        feedOn: false,
        indexingEnvironment: false,
        checkoutReal: false,
      });
      expect(preview?.items.map((item) => item.id)).toEqual([
        "FO-BQ-001.PL.pl",
      ]);
    });

    it("is empty in Phase 0 with every gate open: no product page is indexable", async () => {
      state.skus = [SKU];
      const feed = await build();
      expect(feed.items).toEqual([]);
      expect(feed.exclusions).toEqual([{ sku: SKU, reason: "not_indexable" }]);
    });
  },
);

describe(
  "the per-product predicate, one term broken at a time (AC-6, AC-14, AC-15; T-06, T-14, T-15)",
  { timeout: TIMEOUT_MS },
  () => {
    async function reasonWhen(
      arrange: () => void,
      options: Partial<Options> = {},
    ) {
      operational();
      arrange();
      const feed = await build(options);
      expect(feed.items).toEqual([]);
      return feed.exclusions;
    }

    it("term 4: a product with no page is `page_not_published`", async () => {
      expect(
        await reasonWhen(() => {
          state.skus = ["FO-BQ-999"];
        }),
      ).toEqual([{ sku: "FO-BQ-999", reason: "page_not_published" }]);
    });

    it("term 5: unreviewed copy is `not_indexable`", async () => {
      expect(
        await reasonWhen(() => {
          state.indexable = false;
        }),
      ).toEqual([{ sku: SKU, reason: "not_indexable" }]);
    });

    it("term 6: no florist (no live picker, no Offer) is `no_offer`", async () => {
      operational();
      const feed = await buildGoogleFeed(FEED, OPEN);
      expect(feed?.exclusions).toEqual([{ sku: SKU, reason: "no_offer" }]);
    });

    // Spec 046 §14 A-orchestrator-2026-12-09l: spec 024 AC-11 wins, the item is the visible total.
    it("term 6: a preselected peak day yields the item at the visible total, surcharge included", async () => {
      operational();
      const view = await withActivePartnersProvider(partnered, () =>
        productView(IDENTITY, {
          parameterised: false,
          deployment: INDEXING,
          now: PEAK,
        }),
      );
      if (view === undefined) throw new Error(`${SKU} to PL must be a page`);
      const surcharge = view.delivery.dates.find(
        (date) => date.date === PEAK_DAY,
      )?.surcharge;
      const tier = view.tiers.find(
        (candidate) => candidate.tierKey === view.selectedTierKey,
      );
      if (surcharge === undefined || tier === undefined) {
        throw new Error("the peak day must be surcharged on the selected size");
      }
      const node = productOfferNode(view, { baseUrl: ORIGIN }) as {
        offers: { price: string; priceCurrency: string };
      };
      // The arrangement itself: the peak day is preselected and its Offer is the surcharged total.
      expect(view.selectedDate).toBe(PEAK_DAY);
      expect(node.offers.price).toBe(
        moneyDecimalString({
          amountMinor: tier.price.amountMinor + surcharge.amountMinor,
          currency: tier.price.currency,
        }),
      );

      const feed = await build({ now: PEAK });
      expect(feed.exclusions).toEqual([]);
      expect(feed.items.map((item) => item.price)).toEqual([
        { value: node.offers.price, currency: node.offers.priceCurrency },
      ]);
    });

    it("term 7: a converted price is `not_native_price`", async () => {
      expect(
        await reasonWhen(() => {
          state.view = (view) => ({ ...view, fx: { state: "converted" } });
        }),
      ).toEqual([{ sku: SKU, reason: "not_native_price" }]);
    });

    it("term 9: an AI image, an unapproved photograph and a small photograph are refused", async () => {
      expect(
        await reasonWhen(() => {
          state.photos = photosAs("ai");
        }),
      ).toEqual([{ sku: SKU, reason: "no_real_photo" }]);
      expect(
        await reasonWhen(() => {
          state.photos = photosAs("photo", { reviewState: "pending" });
        }),
      ).toEqual([{ sku: SKU, reason: "no_real_photo" }]);
      expect(
        await reasonWhen(() => {
          state.photos = photosAs("photo", { maxWidth: 640 });
        }),
      ).toEqual([{ sku: SKU, reason: "image_too_small" }]);
    });

    it("term 10: relay language in each locale's list, a price literal, a florist's name and an over-long title are `copy_rejected`", async () => {
      const descriptions = [
        RELAY_PATTERNS.pl[0]?.mustMatch,
        RELAY_PATTERNS.en[0]?.mustMatch,
        RELAY_PATTERNS.de[0]?.mustMatch,
        "Bukiet za 229 zł.",
      ];
      for (const text of descriptions) {
        expect(
          await reasonWhen(() => {
            state.view = (view) => ({
              ...view,
              description: {
                text: `Piękne kwiaty. ${String(text)}`,
                reviewed: true,
              },
            });
          }),
          text,
        ).toEqual([{ sku: SKU, reason: "copy_rejected" }]);
      }
      const name = (await pageView()).product.name;
      expect(
        await reasonWhen(() => undefined, {
          floristTerms: ["Kwiaciarnia Róża", name],
        }),
      ).toEqual([{ sku: SKU, reason: "copy_rejected" }]);
      expect(
        await reasonWhen(() => {
          state.view = (view) => ({
            ...view,
            product: {
              ...(view as { product: object }).product,
              name: "R".repeat(151),
            },
          });
        }),
      ).toEqual([{ sku: SKU, reason: "copy_rejected" }]);
    });

    it("maps schema.org availability and refuses any other value (AC-11, T-11)", () => {
      expect(
        ["InStock", "OutOfStock", "PreOrder", "BackOrder"].map((value) =>
          availabilityFromSchemaOrg(`https://schema.org/${value}`),
        ),
      ).toEqual(["in_stock", "out_of_stock", undefined, undefined]);
    });
  },
);

describe(
  "the item is the page's own projection (AC-7 to AC-14; T-07 to T-13)",
  { timeout: TIMEOUT_MS },
  () => {
    async function itemAndPage() {
      operational();
      const feed = await build();
      const [item] = feed.items;
      if (item === undefined) throw new Error("one item expected");
      return { item, view: await pageView(), feed };
    }

    it("carries the page's name, description, canonical, price and availability", async () => {
      const { item, view } = await itemAndPage();
      const offer = offerProjection(view.price);
      const node = productOfferNode(view, { baseUrl: ORIGIN }) as {
        offers: { price: string; priceCurrency: string };
      };
      const selected = view.tiers.find(
        (tier) => tier.tierKey === view.selectedTierKey,
      );

      expect(item.id).toBe("FO-BQ-001.PL.pl");
      expect(item.title).toBe(view.product.name);
      expect(item.description).toBe(
        (view.description?.text ?? "").replaceAll(/\s+/gu, " ").trim(),
      );
      expect(item.link).toBe(absoluteUrl(view.path, { baseUrl: ORIGIN }));
      expect(item.link.startsWith(`${ORIGIN}/pl/`)).toBe(true);
      expect(item.price).toEqual({
        value: node.offers.price,
        currency: node.offers.priceCurrency,
      });
      expect(item.price.value).toBe(
        moneyDecimalString(
          selected?.price ?? { amountMinor: 0, currency: "PLN" },
        ),
      );
      expect(item.price.currency).toBe("PLN");
      expect(item.availability).toBe(
        availabilityFromSchemaOrg(offer?.availability ?? ""),
      );
    });

    it("is identical across two generations", async () => {
      const { feed } = await itemAndPage();
      expect((await build()).items).toEqual(feed.items);
    });

    it("declares delivery included, the page's cutoff and the destination", async () => {
      const { item, view } = await itemAndPage();
      expect(item.shipping).toEqual({
        country: "PL",
        price: { value: "0.00", currency: "PLN" },
        minHandlingTime: 0,
        maxHandlingTime: 0,
        // Same-day delivery (the page prints a cutoff), Monday to Saturday: one closed day.
        minTransitTime: 0,
        maxTransitTime: 2,
      });
      expect(item.handlingCutoff).toEqual({
        time: view.delivery.cutoffLocal,
        timeZone: "Europe/Warsaw",
      });
      expect(item.shipsFromCountry).toBe("PL");
    });

    it("reads the longest closed run round the week", () => {
      expect(longestNonDeliveryRun([1, 2, 3, 4, 5, 6])).toBe(1);
      expect(longestNonDeliveryRun([1, 2, 3, 4, 5])).toBe(2);
      expect(longestNonDeliveryRun([2, 3, 4, 5, 6, 7])).toBe(1);
      expect(longestNonDeliveryRun([3])).toBe(6);
    });

    it("carries the brand, the constants and the real photographs", async () => {
      const { item, view } = await itemAndPage();
      expect(item.brand).toBe(TRADING_NAME);
      expect(item.condition).toBe("new");
      expect(item.identifierExists).toBe("no");
      expect(item.googleProductCategory).toBe(2899);
      expect(item.productType).toBe("bouquet > roses");
      expect(item.imageLink.startsWith("https://")).toBe(true);
      expect(view.gallery.kind).toBe("photos");
      expect(item.additionalImageLinks).toHaveLength(
        view.gallery.kind === "photos" ? view.gallery.thumbs.length : -1,
      );
      expect(GoogleFeedItemSchema.parse(item)).toEqual(item);
    });
  },
);

describe(
  "googleFeedXml (AC-1, AC-13, AC-25; T-13, T-26)",
  { timeout: TIMEOUT_MS },
  () => {
    const parser = new XMLParser({
      ignoreAttributes: false,
      parseTagValue: false,
    });

    it("round-trips special characters byte-exactly, with no CDATA", async () => {
      operational();
      const feed = await build();
      const [item] = feed.items;
      if (item === undefined) throw new Error("one item expected");
      const titles = ["Róże & bratki <3", 'Blumenstrauß "Süß"', "it's"];
      const xml = googleFeedXml({
        ...googleFeedDocument(feed, INDEXING),
        items: titles.map((title) => ({ ...item, title })),
      });
      expect(xml).not.toContain("<![CDATA[");
      const parsed = parser.parse(xml) as {
        rss: {
          "@_version": string;
          "@_xmlns:g": string;
          channel: { item: { "g:title": string }[] };
        };
      };
      expect(parsed.rss["@_version"]).toBe("2.0");
      expect(parsed.rss["@_xmlns:g"]).toBe("http://base.google.com/ns/1.0");
      expect(parsed.rss.channel.item.map((entry) => entry["g:title"])).toEqual(
        titles,
      );
    });

    it("writes every attribute once and no gtin, mpn or sale_price", async () => {
      operational();
      const feed = await build();
      const xml = googleFeedXml(googleFeedDocument(feed, INDEXING));
      const parsed = parser.parse(xml) as {
        rss: { channel: { item: Record<string, unknown> } };
      };
      const item = parsed.rss.channel.item;
      expect(item["g:id"]).toBe("FO-BQ-001.PL.pl");
      expect(item["g:brand"]).toBe(TRADING_NAME);
      expect(item["g:google_product_category"]).toBe("2899");
      expect(item["g:price"]).toBe(`${String(feed.items[0]?.price.value)} PLN`);
      expect(item["g:shipping"]).toEqual({
        "g:country": "PL",
        "g:price": "0.00 PLN",
        "g:min_handling_time": "0",
        "g:max_handling_time": "0",
        "g:min_transit_time": "0",
        "g:max_transit_time": "2",
      });
      for (const absent of ["g:gtin", "g:mpn", "g:sale_price"]) {
        expect(item[absent], absent).toBeUndefined();
      }
    });

    it("writes an empty channel for a closed feed", async () => {
      const feed = await build({
        flags: { feedOn: false, checkoutReal: true },
      });
      const xml = googleFeedXml(googleFeedDocument(feed, INDEXING));
      const parsed = parser.parse(xml) as {
        rss: { channel: Record<string, unknown> };
      };
      expect(parsed.rss.channel["title"]).toBe(TRADING_NAME);
      expect(parsed.rss.channel["item"]).toBeUndefined();
    });
  },
);

describe(
  "crawlers (AC-16, AC-19, AC-20; T-16, T-19 unit half, T-20)",
  { timeout: TIMEOUT_MS },
  () => {
    /** RFC 9309: the longest matching rule of the group decides; on a tie, allow. */
    function allowed(robots: string, path: string): boolean {
      const rules = robots
        .split("\n")
        .map((line) => /^(Allow|Disallow): (.+)$/u.exec(line))
        .filter((match) => match !== null)
        .map((match) => ({
          allow: match[1] === "Allow",
          pattern: match[2] ?? "",
        }));
      const matching = rules.filter((rule) => {
        const source = rule.pattern
          .replaceAll(/[.+?^${}()|[\]\\]/gu, (char) =>
            char === "$" ? char : `\\${char}`,
          )
          .replaceAll("*", ".*");
        return new RegExp(
          `^${source.endsWith("\\$") ? `${source.slice(0, -2)}$` : source}`,
          "u",
        ).test(path);
      });
      const longest = Math.max(...matching.map((rule) => rule.pattern.length));
      return matching
        .filter((rule) => rule.pattern.length === longest)
        .some((rule) => rule.allow);
    }

    it("lets Googlebot and Storebot-Google fetch a product page, its srsltid form and the feed", async () => {
      const robots = robotsTxt(INDEXING);
      // One group for every agent: no group names either bot, so both read `*`'s rules.
      expect(robots).not.toMatch(/Googlebot|Storebot/u);
      expect(robots).toMatch(/^User-Agent: \*$/mu);
      const path = (await pageView()).path;
      for (const url of [
        path,
        `${path}?srsltid=abc123`,
        "/feeds/google/pl-pl.xml",
      ]) {
        expect(allowed(robots, url), url).toBe(true);
      }
      // The matcher can say no.
      expect(allowed(robots, "/admin/flags")).toBe(false);
    });

    it("neither honours nor routes on srsltid or utm_*: the bare page is rendered", () => {
      const query = {
        srsltid: "abc123",
        utm_source: "google",
        utm_medium: "organic",
      };
      expect(productSearchParams(query).selection).toEqual({});
      const keys = new Set(
        productParameterRewriteRules().flatMap((rule) =>
          rule.has.map((has) => has.key),
        ),
      );
      for (const key of Object.keys(query))
        expect(keys.has(key), key).toBe(false);
    });

    it("lists no /feeds/ URL in any sitemap, with Poland operational", async () => {
      operational();
      await withActivePartnersProvider(partnered, async () => {
        const documents: (string | undefined)[] = [
          await sitemapIndexDocument(INDEXING),
        ];
        for (const child of SITEMAP_CHILDREN) {
          documents.push(await sitemapChildDocument("pl", child, INDEXING));
        }
        expect(
          documents.filter((document) => document !== undefined).length,
        ).toBeGreaterThan(1);
        for (const document of documents)
          expect(document ?? "").not.toContain("/feeds/");
      });
    });
  },
);

describe(
  "GET /feeds/google/{feedKey}.xml (AC-1, AC-3, AC-5; T-02)",
  { timeout: TIMEOUT_MS },
  () => {
    const parser = new XMLParser({
      ignoreAttributes: false,
      parseTagValue: false,
    });

    async function get(segment: string): Promise<Response> {
      return withActivePartnersProvider(partnered, () =>
        GET(new Request(`${ORIGIN}/feeds/google/${segment}`), {
          params: Promise.resolve({ feedKey: segment }),
        }),
      );
    }

    function indexing(): void {
      vi.stubEnv("APP_ENV", "production");
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", ORIGIN);
    }

    it("answers an eligible key with the three headers and a valid RSS 2.0 item", async () => {
      indexing();
      operational();
      state.feedFlag = true;
      state.checkoutMode = "live";
      const response = await get("pl-pl.xml");
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe(
        "application/xml; charset=utf-8",
      );
      expect(response.headers.get("x-robots-tag")).toBe("noindex");
      expect(response.headers.get("cache-control")).toBe(
        "public, s-maxage=3600",
      );
      const parsed = parser.parse(await response.text()) as {
        rss: { "@_version": string; channel: { item: { "g:id": string } } };
      };
      expect(parsed.rss["@_version"]).toBe("2.0");
      expect(parsed.rss.channel.item["g:id"]).toBe("FO-BQ-001.PL.pl");
    });

    it("answers 404 for an unknown, a malformed, an ineligible and an extensionless key", async () => {
      indexing();
      for (const segment of [
        "xx-yy.xml",
        "PL_pl.xml",
        "pl-en.xml",
        "pl-pl",
        "pl-pl.xml.xml",
      ]) {
        expect((await get(segment)).status, segment).toBe(404);
      }
    });

    it("serves an empty valid feed while the flag has no row, is off, or checkout is a demo", async () => {
      indexing();
      operational();
      const cases: [boolean | undefined, string][] = [
        [undefined, "live"],
        [false, "live"],
        [true, "demo"],
        [true, "closed"],
      ];
      for (const [flag, mode] of cases) {
        state.feedFlag = flag;
        state.checkoutMode = mode;
        const response = await get("pl-pl.xml");
        expect(response.status).toBe(200);
        const parsed = parser.parse(await response.text()) as {
          rss: { channel: Record<string, unknown> };
        };
        expect(
          parsed.rss.channel["item"],
          `${String(flag)} ${mode}`,
        ).toBeUndefined();
      }
    });

    it("keeps a non-demo florist's code and legal name out of the feed", async () => {
      indexing();
      operational();
      state.feedFlag = true;
      state.checkoutMode = "live";
      const name = (await pageView()).product.name;
      state.florists = [{ code: "kwiaty-anna", legalName: name }];
      const parsed = parser.parse(await (await get("pl-pl.xml")).text()) as {
        rss: { channel: Record<string, unknown> };
      };
      expect(parsed.rss.channel["item"]).toBeUndefined();
    });
  },
);
