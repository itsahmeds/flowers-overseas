/**
 * Spec 046's feed parity check, its pure half (§5.2 "`src/jobs`", AC-21; TASK-454): the facts read
 * off a product page rendered the way React renders the real one (`<link rel="canonical">`, the
 * `JsonLd` block with its `@graph`, the buy section's `data-fo-price-total`), each mismatch field
 * reported alone when only its fact differs, URLs cut at their query string, the feed price read
 * back as integer minor units, and the rotating sample.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { formatMoney } from "../../src/modules/i18n/index.ts";
import {
  type FetchedItem,
  feedPriceMoney,
  type GoogleFeedItem,
  GoogleFeedItemSchema,
  itemMismatches,
  JsonLd,
  productPageFacts,
  verificationSample,
} from "../../src/modules/seo/index.ts";

const LINK = "https://flowersoverseas.com/pl/kwiaty-polska/roze/czerwone-roze";
const IMAGE = "https://media.flowersoverseas.com/p/fo-bq-001/1200.webp";

const ITEM: GoogleFeedItem = GoogleFeedItemSchema.parse({
  id: "FO-BQ-001.PL.pl",
  title: "Czerwone róże",
  description: "Bukiet czerwonych róż.",
  link: LINK,
  imageLink: IMAGE,
  additionalImageLinks: [],
  availability: "in_stock",
  price: { value: "229.00", currency: "PLN" },
  brand: "Flowers Overseas",
  condition: "new",
  identifierExists: "no",
  googleProductCategory: 2899,
  productType: "flowers > roses",
  shipping: {
    country: "PL",
    price: { value: "0.00", currency: "PLN" },
    minHandlingTime: 0,
    maxHandlingTime: 0,
    minTransitTime: 0,
    maxTransitTime: 2,
  },
  shipsFromCountry: "PL",
});

const VISIBLE = formatMoney({ amountMinor: 22900, currency: "PLN" }, "pl");

interface PageInput {
  readonly canonical?: string;
  readonly price?: string;
  readonly currency?: string;
  readonly availability?: string;
  readonly visible?: string;
}

/** A product page's canonical, JSON-LD and buy-section total as React renders them. */
function page(input: PageInput = {}): string {
  return renderToStaticMarkup(
    <div lang="pl">
      <div>
        <link href={input.canonical ?? LINK} rel="canonical" />
        <JsonLd
          nodes={[
            {
              "@type": "Product",
              name: ITEM.title,
              sku: "FO-BQ-001",
              offers: {
                "@type": "Offer",
                price: input.price ?? "229.00",
                priceCurrency: input.currency ?? "PLN",
                availability:
                  input.availability ?? "https://schema.org/InStock",
              },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [],
            },
          ]}
        />
      </div>
      <p>Kontakt: hello@flowersoverseas.com</p>
      <bdi data-fo-price-total data-fo-tier-slot="total">
        {input.visible ?? VISIBLE}
      </bdi>
    </div>,
  );
}

const fetched = (overrides: Partial<FetchedItem> = {}): FetchedItem => ({
  pageStatus: 200,
  html: page(),
  imageStatus: 200,
  ...overrides,
});

describe("productPageFacts (AC-21)", () => {
  it("reads the canonical, the Product offer inside @graph and the default total", () => {
    expect(productPageFacts(page())).toEqual({
      canonical: LINK,
      offer: {
        price: "229.00",
        priceCurrency: "PLN",
        availability: "https://schema.org/InStock",
      },
      visiblePrice: VISIBLE,
    });
  });

  it("decodes the character references React writes in attributes and text", () => {
    const html = renderToStaticMarkup(
      <div>
        <link href={`${LINK}?a=1&b="2"`} rel="canonical" />
        <bdi data-fo-price-total>{`<'229'> & "zł"`}</bdi>
      </div>,
    );
    expect(productPageFacts(html)).toEqual({
      canonical: `${LINK}?a=1&b="2"`,
      offer: null,
      visiblePrice: `<'229'> & "zł"`,
    });
  });

  it("reports what a page without them lacks as null", () => {
    expect(productPageFacts("<html><body>Not found</body></html>")).toEqual({
      canonical: null,
      offer: null,
      visiblePrice: null,
    });
  });
});

describe("itemMismatches (AC-21)", () => {
  it("finds nothing when the page matches the item", () => {
    expect(itemMismatches(ITEM, "pl", fetched())).toEqual([]);
  });

  it.each([
    [
      "price",
      { visible: formatMoney({ amountMinor: 24900, currency: "PLN" }, "pl") },
      VISIBLE,
      formatMoney({ amountMinor: 24900, currency: "PLN" }, "pl"),
    ],
    ["jsonld_price", { price: "249.00" }, "229.00", "249.00"],
    ["currency", { currency: "EUR" }, "PLN", "EUR"],
    [
      "availability",
      { availability: "https://schema.org/OutOfStock" },
      "in_stock",
      "out_of_stock",
    ],
    [
      "availability",
      { availability: "https://schema.org/PreOrder" },
      "in_stock",
      "https://schema.org/PreOrder",
    ],
    ["canonical", { canonical: `${LINK}-2` }, LINK, `${LINK}-2`],
  ] as const)(
    "names only `%s` when only that fact differs",
    (field, input, feedValue, pageValue) => {
      expect(
        itemMismatches(ITEM, "pl", fetched({ html: page(input) })),
      ).toEqual([{ itemId: ITEM.id, field, feedValue, pageValue }]);
    },
  );

  it("cuts a page URL at its query string and fragment", () => {
    expect(
      itemMismatches(
        ITEM,
        "pl",
        fetched({ html: page({ canonical: `${LINK}?utm_source=x#top` }) }),
      ),
    ).toEqual([
      { itemId: ITEM.id, field: "canonical", feedValue: LINK, pageValue: LINK },
    ]);
  });

  it("reports a page that does not answer 200 once, as http_status, and nothing read from it", () => {
    expect(
      itemMismatches(ITEM, "pl", fetched({ pageStatus: 404, html: "" })),
    ).toEqual([
      {
        itemId: ITEM.id,
        field: "http_status",
        feedValue: "200",
        pageValue: "404",
      },
    ]);
    expect(
      itemMismatches(ITEM, "pl", fetched({ pageStatus: null, html: "" })),
    ).toEqual([
      {
        itemId: ITEM.id,
        field: "http_status",
        feedValue: "200",
        pageValue: null,
      },
    ]);
  });

  it("reports an image that does not answer 200 as image_status", () => {
    expect(itemMismatches(ITEM, "pl", fetched({ imageStatus: 403 }))).toEqual([
      {
        itemId: ITEM.id,
        field: "image_status",
        feedValue: "200",
        pageValue: "403",
      },
    ]);
  });
});

describe("feedPriceMoney", () => {
  it("reads the feed price back as integer minor units", () => {
    expect(feedPriceMoney({ value: "229.00", currency: "PLN" })).toEqual({
      amountMinor: 22900n,
      currency: "PLN",
    });
    expect(feedPriceMoney({ value: "0.01", currency: "EUR" })).toEqual({
      amountMinor: 1n,
      currency: "EUR",
    });
  });

  it("refuses a currency the application does not price in", () => {
    expect(() => feedPriceMoney({ value: "1.00", currency: "XXX" })).toThrow();
  });
});

describe("verificationSample", () => {
  const items = Array.from({ length: 120 }, (_, index) => ({
    id: `FO-BQ-${String(index).padStart(3, "0")}.PL.pl`,
  }));
  const ids = (date: string): string[] =>
    verificationSample(items, date, 50).map((item) => item.id);

  it("checks every item of a feed of at most the sample size", () => {
    expect(verificationSample(items.slice(0, 50), "2027-01-15", 50)).toEqual(
      items.slice(0, 50),
    );
  });

  it("takes 50 items in id order from the date's offset, wrapping round", () => {
    // 2027-01-15 is day 20833 since 1970-01-01: offset 20833 × 50 mod 120 = 50.
    expect(ids("2027-01-15")).toEqual(
      items.slice(50, 100).map((item) => item.id),
    );
    // The next day starts 50 further on, at 100, and wraps to the first 30.
    expect(ids("2027-01-16")).toEqual(
      [...items.slice(100), ...items.slice(0, 30)].map((item) => item.id),
    );
  });

  it("covers the whole feed over consecutive days", () => {
    const seen = new Set<string>();
    for (let day = 15; day < 27; day += 1) {
      for (const id of ids(`2027-01-${String(day)}`)) seen.add(id);
    }
    expect(seen.size).toBe(120);
  });
});
