/**
 * T-97's unit layer (spec 008 §14 A-orchestrator-2026-12-10l, AC-96, AC-6 as read there; spec 004
 * §14 A-orchestrator-2026-12-10l; spec 043 §14 A-orchestrator-2026-12-10n's quiet line; TASK-628;
 * `docs/design/system/components.dc.html` and the `d1210` blocks of the country listing boards).
 *
 * On `/en-gb/poland/flowers`, `/en-gb/poland/flowers/roses`, `/en-gb/poland/occasions/mothers-day`
 * and the related row of `/en-gb/poland/product/amber-hour`, as server HTML:
 *  - each priced grid has exactly one `[data-fo-grid-prices]` element, reading
 *    `shop.grid.pricesInclude` word for word, before its first card;
 *  - no card's **visible** text holds `catalog.price.inclusive`, and each card's price element
 *    holds it as visually hidden text (`sr-only`), so a screen reader still hears it per card;
 *  - each card's visible price is `formatMoney` of its projection, inside "from";
 *  - the listings' quiet line has no prices part, so the statement is printed once.
 *
 * Red with the visible qualifier restored on a card, with the grid line removed or moved after the
 * grid, with the hidden span removed, and with the quiet line's prices part restored. The browser
 * half (390 and 1440, JavaScript off, inside the first viewport) is
 * `tests/e2e/listing-first-screen.spec.ts`.
 */
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import {
  ListingBreadcrumb,
  type ListingView,
  listingView,
  productView,
} from "../../src/modules/catalog";
import { CountryCategoryPage } from "../../src/modules/catalog/ui/CountryCategoryPage.tsx";
import { CountryOccasionPage } from "../../src/modules/catalog/ui/CountryOccasionPage.tsx";
import { CountryShopRootPage } from "../../src/modules/catalog/ui/CountryShopRootPage.tsx";
import { withActivePartnersProvider } from "../../src/modules/geo/partners.ts";
import {
  type MessageNamespace,
  formatMoney,
  loadMessages,
} from "../../src/modules/i18n";
import { ProductPage } from "../../src/modules/ui/product/ProductPage.tsx";
import { textOf } from "../support/listing-honesty";

const NAMESPACES = Object.keys(en) as MessageNamespace[];
const LOCALE = "en-gb";
const FROM = "2026-10-14";

const GRID_LINE = en.shop.grid.pricesInclude;
const INCLUSIVE = en.catalog.price.inclusive;
const QUIET_PRICES = en.nav.utility.pricesInclude;

function render(node: ReactElement): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={LOCALE}
      messages={loadMessages(LOCALE, NAMESPACES)}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

function readable(html: string): string {
  return textOf(html)
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

/** `html` with every visually hidden element's text removed: what a sighted reader sees. */
function visible(html: string): string {
  return readable(
    html.replaceAll(/<span class="sr-only"[^>]*>[^<]*<\/span>/gu, ""),
  );
}

/** Each `[data-fo-grid-prices]` element, as its offset in `html` and its text. */
function gridLines(html: string): { at: number; text: string }[] {
  return [
    ...html.matchAll(
      /<([a-z]+)[^>]*data-fo-grid-prices[^>]*>([\s\S]*?)<\/\1>/gu,
    ),
  ].map((match) => ({
    at: match.index,
    text: readable(match[2] ?? "")
      .replaceAll("·", "")
      .trim(),
  }));
}

/** Every card's markup, from its `<article>` to the next card (or the end). */
function cards(html: string): { at: number; markup: string }[] {
  const starts = [...html.matchAll(/<article[^>]*data-fo-product-card="/gu)];
  return starts.map((match, index) => ({
    at: match.index,
    markup: html.slice(match.index, starts[index + 1]?.index ?? html.length),
  }));
}

/** The price element of one card: the `data-fo-price` span to its equivalents or its end. */
function priceOf(card: string): string {
  const at = card.indexOf("data-fo-price=");
  return at < 0 ? "" : card.slice(at, card.indexOf("data-fo-card-countdown"));
}

async function listing(
  pageType: "countryShopRoot" | "countryCategory" | "countryOccasion",
  entity: string | undefined,
  page = 1,
): Promise<ListingView> {
  const result = await listingView(
    {
      locale: LOCALE,
      pageType,
      country: "poland",
      ...(entity === undefined ? {} : { entity }),
    },
    { from: FROM, page, productLinks: true },
  );
  if (result === undefined) throw new Error(`${pageType} ${entity ?? ""}`);
  return result;
}

const shopRoot = await listing("countryShopRoot", undefined);
const roses = await listing("countryCategory", "roses");
const mothersDay = await listing("countryOccasion", "mothers-day");
const shopRootPage2 = await listing("countryShopRoot", undefined, 2);

const LISTINGS = [
  {
    name: "/en-gb/poland/flowers",
    view: shopRoot,
    html: render(<CountryShopRootPage view={shopRoot} />),
  },
  {
    name: "/en-gb/poland/flowers/roses",
    view: roses,
    html: render(<CountryCategoryPage view={roses} />),
  },
  {
    name: "/en-gb/poland/occasions/mothers-day",
    view: mothersDay,
    html: render(<CountryOccasionPage view={mothersDay} />),
  },
  {
    name: "/en-gb/poland/flowers?page=2",
    view: shopRootPage2,
    html: render(<CountryShopRootPage view={shopRootPage2} />),
  },
] as const;

const amber = await withActivePartnersProvider(
  { hasActivePartners: (iso2: string) => iso2 === "PL" },
  () =>
    productView(
      { locale: LOCALE, countryIso: "PL", sku: "FO-BQ-001" },
      { parameterised: false, productLinks: true },
    ),
);
if (amber === undefined) throw new Error("amber-hour must be a page");
const productHtml = render(
  <ProductPage
    breadcrumb={<ListingBreadcrumb crumbs={amber.breadcrumb} />}
    view={amber}
  />,
);
const relatedHtml = productHtml.slice(
  productHtml.indexOf("data-fo-pdp-related"),
);

describe("AC-96: the VAT and delivery line once per priced grid, above its first card", () => {
  for (const { name, html } of LISTINGS) {
    it(name, () => {
      const lines = gridLines(html);
      expect(lines.map((line) => line.text)).toStrictEqual([GRID_LINE]);
      const first = cards(html)[0];
      expect(first, "a priced first card").toBeDefined();
      expect(lines[0]?.at).toBeLessThan(first?.at ?? -1);
    });
  }

  it("/en-gb/poland/product/amber-hour's related row", () => {
    expect(amber.related.length).toBeGreaterThan(0);
    const lines = gridLines(relatedHtml);
    expect(lines.map((line) => line.text)).toStrictEqual([GRID_LINE]);
    expect(lines[0]?.at).toBeLessThan(cards(relatedHtml)[0]?.at ?? -1);
    // Above the row only: the page's own price keeps its visible inclusive words (spec 009
    // AC-21), and no second grid line appears anywhere else on the page.
    expect(gridLines(productHtml)).toHaveLength(1);
  });
});

describe("AC-6 as read by A-orchestrator-2026-12-10l: each card's price alone, the statement hidden in its price element", () => {
  const surfaces = [
    ...LISTINGS.map(({ name, view, html }) => ({
      name,
      html,
      items: view.items,
    })),
    {
      name: "amber-hour related row",
      html: relatedHtml,
      items: amber.related,
    },
  ];
  for (const { name, html, items } of surfaces) {
    it(name, () => {
      const all = cards(html);
      expect(all.length).toBe(items.length);
      for (const [index, card] of all.entries()) {
        const item = items[index];
        if (item === undefined || !("price" in item)) {
          throw new Error(`${name}: card ${String(index)} has no price`);
        }
        const price = priceOf(card.markup);
        // Visible: the amount inside "from", and no inclusive words.
        expect(visible(card.markup), item.productId).not.toContain(INCLUSIVE);
        expect(visible(price)).toContain(
          formatMoney(item.price, LOCALE).replaceAll(/\s+/gu, " "),
        );
        // Hidden, inside the price element: the statement for a screen reader.
        expect(
          price.match(/<span class="sr-only"[^>]*>([^<]*)<\/span>/u)?.[1],
          item.productId,
        ).toBe(` ${INCLUSIVE}`);
      }
    });
  }
});

describe("spec 043 A-orchestrator-2026-12-10n: the quiet line drops its prices part where the grid line prints", () => {
  for (const { name, html } of LISTINGS) {
    it(name, () => {
      expect(html).not.toContain('data-fo-listing-status-part="prices"');
      expect(visible(html).split(QUIET_PRICES)).toHaveLength(1);
      // The statement is printed once on the page's main text, by the grid line.
      expect(visible(html).split(GRID_LINE)).toHaveLength(2);
    });
  }
});
