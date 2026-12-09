/**
 * Spec 045's margin preference on the country listings (§2.5 "Listings too", §2.6, §14
 * A-orchestrator-2026-12-09f; AC-19, AC-20, AC-21; T-20, T-21; TASK-406).
 *
 *  - AC-20: with `ranking.margin_preference` on and fixture bands, the Poland shop root, a Poland
 *    category and a Poland occasion list the band high first, then the photograph, then curation,
 *    then SKU, over every page; `ItemList` equals the cards; with no stored band the order is
 *    `main`'s (photograph first, then `curatedProducts()`); with the flag off the stored bands are
 *    ignored; the price sorts do not move; `topProductsForPrebuild()` is the same order.
 *  - AC-21: the three listings' "How we sort" holds `shop.toolbar.disclosureWithMargin` with the
 *    flag on and `shop.toolbar.disclosure` with it off; a category hub and an occasion hub never
 *    hold the margin sentence.
 *  - AC-19: no band, margin or payout field reaches the listing view model.
 *
 * The stored bands come through the rank-signal provider seam (`rankSignalProvider()`), mocked
 * here with the database provider's contract: with the flag off it hands over no band.
 */
import { NextIntlClientProvider } from "next-intl";
import type { ComponentType, ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListingView } from "../../src/modules/catalog/listing.ts";
import type { RankBandRecord } from "../../src/modules/catalog/providers.ts";

const state: { on: boolean; rows: readonly RankBandRecord[] } = {
  on: true,
  rows: [],
};

vi.mock("../../src/modules/catalog/providers.ts", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../src/modules/catalog/providers.ts")
    >();
  return {
    ...actual,
    rankSignalProvider: () => ({
      preferenceOn: async () => state.on,
      rankBands: async () => (state.on ? state.rows : []),
    }),
  };
});

const { ListingViewSchema, listingView, topProductsForPrebuild } =
  await import("../../src/modules/catalog/listing.ts");
const { curatedProducts } = await import("../../src/modules/catalog/read.ts");
const { listingItemListEntries } =
  await import("../../src/modules/catalog/listingSchema.ts");
const { hasCardPhoto } =
  await import("../../src/modules/catalog/search-reads.ts");
const { CountryShopRootPage } =
  await import("../../src/modules/catalog/ui/CountryShopRootPage.tsx");
const { CountryCategoryPage } =
  await import("../../src/modules/catalog/ui/CountryCategoryPage.tsx");
const { CountryOccasionPage } =
  await import("../../src/modules/catalog/ui/CountryOccasionPage.tsx");
const { CategoryHubPage } =
  await import("../../src/modules/catalog/ui/CategoryHubPage.tsx");
const { OccasionHubPage } =
  await import("../../src/modules/catalog/ui/OccasionHubPage.tsx");
const { loadMessages } = await import("../../src/modules/i18n/index.ts");
const { committedMediaManifest, setMediaManifest } =
  await import("../../src/modules/ui/index.ts");

const FROM = "2026-09-15";
const NOW = new Date("2026-09-15T10:00:00Z");

const ROOT = {
  locale: "en",
  pageType: "countryShopRoot",
  country: "poland",
} as const;
const CATEGORY = {
  locale: "en",
  pageType: "countryCategory",
  country: "poland",
  entity: "roses",
} as const;
const OCCASION = {
  locale: "en",
  pageType: "countryOccasion",
  country: "poland",
  entity: "mothers-day",
} as const;
const LISTINGS = [ROOT, CATEGORY, OCCASION] as const;

const NAMESPACES = [
  "shop",
  "categoryHub",
  "occasionHub",
  "breadcrumb",
  "catalog",
  "common",
  "a11y",
  "media",
  "occasions",
  "occasionsIndex",
  "destinations",
  "nav",
  "home",
] as const;
const toolbar = (
  loadMessages("en", [...NAMESPACES]) as {
    shop: { toolbar: Record<string, string | undefined> };
  }
).shop.toolbar;
const PLAIN = toolbar.disclosure ?? "missing";
const WITH_MARGIN = toolbar.disclosureWithMargin ?? "missing";
const HOW_WE_SORT = toolbar.howWeSort ?? "missing";

function render(node: ReactElement): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale="en"
      messages={loadMessages("en", [...NAMESPACES])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

const escaped = (text: string): string =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");

const occurrences = (html: string, text: string): number =>
  html.split(escaped(text)).length - 1;

type Options = Parameters<typeof listingView>[1];

async function view(
  params: object,
  options: Options = {},
): Promise<ListingView> {
  const result = await listingView(params, {
    from: FROM,
    now: NOW,
    ...options,
  });
  if (result === undefined) throw new Error("the listing must exist");
  return result;
}

/** Every card of a listing, over every page, in its order. */
async function allCards(
  params: object,
  options: Options = {},
): Promise<readonly string[]> {
  const first = await view(params, options);
  const skus = first.items.map((card) => card.productId);
  for (let page = 2; page <= first.pageCount; page += 1) {
    skus.push(
      ...(await view(params, { ...options, page })).items.map(
        (card) => card.productId,
      ),
    );
  }
  return skus;
}

const band = (sku: string, value: RankBandRecord["band"]): RankBandRecord => ({
  sku,
  countryIso2: "PL",
  band: value,
});

/**
 * The fixture's one product without a photograph: the shop root's first card, its photograph
 * taken away, so it sinks below every photographed card in the all-zero order. Given band 4 it
 * must come first; with the band step placed after the photograph step it stays at the back.
 */
async function unphotographed(): Promise<string> {
  setMediaManifest(committedMediaManifest);
  const [sku] = await allCards(ROOT);
  if (sku === undefined) throw new Error("Poland lists nothing");
  setMediaManifest({
    ...committedMediaManifest,
    assets: committedMediaManifest.assets.filter(
      (asset) => asset.productSku !== sku,
    ),
  });
  return sku;
}

beforeEach(() => {
  state.on = true;
  state.rows = [];
});
afterAll(() => {
  setMediaManifest(committedMediaManifest);
});

describe("AC-20: the country listings put the margin band first", () => {
  it.each(LISTINGS)(
    "$pageType: band high first, then the all-zero order (photograph, curation, SKU)",
    async (params) => {
      const zero = await allCards(params);
      const last = zero.at(-1);
      const middle = zero[Math.floor(zero.length / 2)];
      if (last === undefined || middle === undefined || last === middle) {
        throw new Error("the listing is too short");
      }
      state.rows = [band(last, 4), band(middle, 2)];
      expect(await allCards(params)).toStrictEqual([
        last,
        middle,
        ...zero.filter((sku) => sku !== last && sku !== middle),
      ]);
    },
  );

  it("puts a band-4 product without a photograph before every photographed card; ItemList equals the cards", async () => {
    const high = await unphotographed();
    expect(hasCardPhoto(high, "en")).toBe(false);
    const zero = await allCards(ROOT);
    expect(zero.indexOf(high)).toBeGreaterThan(0);
    state.rows = [band(high, 4)];
    const page1 = await view(ROOT);
    expect(page1.items[0]?.productId).toBe(high);
    expect(
      listingItemListEntries(page1).map((entry) => entry.href),
    ).toStrictEqual(page1.items.map((card) => card.href));
  });

  it("with no stored band the order is main's: photograph first, then spec 005's curation", async () => {
    const curated = (await curatedProducts("PL", "en")).map(
      (product) => product.sku,
    );
    const mains = [
      ...curated.filter((sku) => hasCardPhoto(sku, "en")),
      ...curated.filter((sku) => !hasCardPhoto(sku, "en")),
    ];
    expect(await allCards(ROOT)).toStrictEqual(mains);
  });

  it.each([CATEGORY, OCCASION])(
    "$pageType: every card holds its curation position in the whole country's order, not only the first N (TASK-561)",
    async (params) => {
      const cards = await allCards(params);
      const whole = (await curatedProducts("PL", "en")).map(
        (product) => product.sku,
      );
      const curated = whole.filter((sku) => cards.includes(sku));
      // The case the bug hid: the country lists more products than this page (N), and some of
      // this page's products sit at or beyond place N of the country's curation order.
      expect(whole.length).toBeGreaterThan(cards.length);
      expect(
        cards.filter((sku) => whole.indexOf(sku) >= cards.length).length,
      ).toBeGreaterThan(1);
      expect(cards).toStrictEqual([
        ...curated.filter((sku) => hasCardPhoto(sku, "en")),
        ...curated.filter((sku) => !hasCardPhoto(sku, "en")),
      ]);
    },
  );

  it("with the flag off the stored bands are ignored: the all-zero order", async () => {
    const zero = await allCards(ROOT);
    const last = zero.at(-1) ?? "";
    state.rows = [band(last, 4)];
    state.on = false;
    expect(await allCards(ROOT)).toStrictEqual(zero);
  });

  it.each(["price-asc", "price-desc"] as const)(
    "%s does not move with the bands",
    async (sort) => {
      const plain = await allCards(ROOT, { sort });
      state.rows = [band(plain.at(-1) ?? "", 4), band(plain[1] ?? "", 3)];
      expect(await allCards(ROOT, { sort })).toStrictEqual(plain);
    },
  );

  it("topProductsForPrebuild() lists the shop root's banded order", async () => {
    const zero = await allCards(ROOT);
    const last = zero.at(-1) ?? "";
    state.rows = [band(last, 4)];
    const prebuild = (await topProductsForPrebuild("PL", "en", 500)).map(
      (product) => product.sku,
    );
    expect(prebuild[0]).toBe(last);
    expect(prebuild).toStrictEqual(await allCards(ROOT));
  });

  it("AC-19: the view model carries no band, margin or payout field, and refuses one", async () => {
    const zero = await allCards(ROOT);
    state.rows = [band(zero.at(-1) ?? "", 4)];
    const keys = new Set<string>();
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node !== null && typeof node === "object") {
        for (const [key, value] of Object.entries(node)) {
          keys.add(key);
          walk(value);
        }
      }
    };
    for (const params of LISTINGS) walk(await view(params));
    for (const field of ["marginBand", "margin", "payoutMinor"]) {
      expect(keys.has(field), field).toBe(false);
    }
    expect(
      ListingViewSchema.safeParse({ ...(await view(ROOT)), marginBand: 4 })
        .success,
    ).toBe(false);
  });
});

type PageComponent = ComponentType<{ readonly view: ListingView }>;

describe("AC-21: How we sort follows the flag on the listings; hubs keep the plain sentence", () => {
  const pages: readonly {
    readonly params: object & { readonly pageType: string };
    readonly Page: PageComponent;
  }[] = [
    { params: ROOT, Page: CountryShopRootPage },
    { params: CATEGORY, Page: CountryCategoryPage },
    { params: OCCASION, Page: CountryOccasionPage },
  ];

  it.each(pages)(
    "$params.pageType, flag on: one closed details holding the margin sentence once",
    async ({ params, Page }) => {
      const listing = await view(params);
      expect(listing.marginInOrder).toBe(true);
      const html = render(<Page view={listing} />);
      const details =
        html.match(/<details\b[^>]*data-fo-ranking-disclosure[^>]*>/gu) ?? [];
      expect(details).toHaveLength(1);
      expect(details[0]).not.toMatch(/\sopen(?:=|\s|>)/u);
      expect(html).toMatch(
        new RegExp(`<summary\\b[^>]*>${escaped(HOW_WE_SORT)}<svg`, "u"),
      );
      expect(occurrences(html, WITH_MARGIN)).toBe(1);
      expect(occurrences(html, PLAIN)).toBe(0);
    },
  );

  it.each(pages)(
    "$params.pageType, flag off: the plain sentence once, no margin sentence",
    async ({ params, Page }) => {
      state.on = false;
      const listing = await view(params);
      expect(listing.marginInOrder).toBe(false);
      const html = render(<Page view={listing} />);
      expect(html.match(/data-fo-ranking-disclosure/gu)).toHaveLength(1);
      expect(occurrences(html, PLAIN)).toBe(1);
      expect(occurrences(html, WITH_MARGIN)).toBe(0);
    },
  );

  it.each([
    {
      params: { locale: "en", pageType: "categoryHub", entity: "roses" },
      Page: CategoryHubPage as PageComponent,
    },
    {
      params: { locale: "en", pageType: "occasionHub", entity: "mothers-day" },
      Page: OccasionHubPage as PageComponent,
    },
  ])(
    "$params.pageType, flag on: no margin sentence, no band order",
    async ({ params, Page }) => {
      const hub = await view(params);
      expect(hub.marginInOrder).toBeUndefined();
      expect(occurrences(render(<Page view={hub} />), WITH_MARGIN)).toBe(0);
    },
  );
});
