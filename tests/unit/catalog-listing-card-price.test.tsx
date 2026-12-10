/**
 * The listing pages say each card's price once (spec 004 §14 A-founder-2026-10-19b clauses 1 to 4;
 * spec 008 AC-6, A2, A16 (a) as amended, T-06 and T-07 amended; TASK-285).
 *
 * Every country-scoped page type and both hubs, rendered from `listingView()` with the real
 * messages and one fixed clock **inside** the committed snapshot's window (`fx.data.ts`, `as_of`
 * 2026-09-08): the one state in which the pages used to print an equivalents line under every card,
 * so the state in which its absence means something (CI serves a stale snapshot, where no line
 * would print anyway). On each page:
 *
 *  - every card's price element is `catalog.price.from` around `formatMoney(view.items[i].price)`,
 *    the locale's `catalog.price.inclusive` and the equivalents line, in grid order (spec 008
 *    AC-6 as amended; spec 004 §14 A-founder-2026-10-24a items 7 and 8; TASK-389), and that
 *    amount is the product page's smallest size (the card says "from" the exact price there);
 *  - at a fresh rate every card carries exactly one equivalents line, which never names the
 *    card's own currency; at a stale rate (the fallback) none does (item 7 (d));
 *  - the grid's example label is **one** element, displayed at every width, before the grid: on the
 *    count line's row of a country listing, on the heading row of a hub; every card's own label
 *    is in the HTML and hidden;
 *  - a hub card carries no price element and no `shop.card.noPrice`; `shop.hub.noMoney` is said once.
 */
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  type ListingView,
  listingView,
  productView,
} from "../../src/modules/catalog";
import { CategoryHubPage } from "../../src/modules/catalog/ui/CategoryHubPage.tsx";
import { CountryCategoryPage } from "../../src/modules/catalog/ui/CountryCategoryPage.tsx";
import { CountryOccasionPage } from "../../src/modules/catalog/ui/CountryOccasionPage.tsx";
import { CountryShopRootPage } from "../../src/modules/catalog/ui/CountryShopRootPage.tsx";
import { OccasionHubPage } from "../../src/modules/catalog/ui/OccasionHubPage.tsx";
import { formatMoney, loadMessages } from "../../src/modules/i18n";
import {
  type PriceEquivalentsView,
  equivalentsMessageValues,
} from "../../src/modules/ui";

/** Inside the 48-hour window of the 2026-09-08 snapshot. */
const FRESH = new Date("2026-09-09T12:00:00Z");
/** Past it: every rate is withheld and a converted price falls back to the destination's. */
const STALE = new Date("2026-09-11T00:00:01Z");
/** The window start for dated rows, fixed so nothing below depends on today. */
const FROM = "2026-09-09";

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
  "destinations",
  "home",
  "occasionsIndex",
] as const;

function render(node: ReactElement, locale: string): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, [...NAMESPACES])}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

type Identity = Parameters<typeof listingView>[0];

async function view(identity: Identity, now: Date): Promise<ListingView> {
  const resolved = await listingView(identity, { from: FROM, now });
  if (resolved === undefined) {
    throw new Error(`${JSON.stringify(identity)} must resolve`);
  }
  return resolved;
}

const LINE = "data-fo-price-equivalents";

/** The markup of each product card, one string per card, in grid order. */
function cards(html: string): string[] {
  return html.split("data-fo-product-card=").slice(1);
}

function occurrences(haystack: string, needle: string): number {
  return haystack.split(needle).length - 1;
}

function decode(html: string): string {
  return html
    .replaceAll("&amp;", "&")
    .replaceAll("&#x27;", "'")
    .replaceAll("&quot;", '"');
}

/** Every card's price element text, tags stripped, in document order. */
function priceTexts(html: string): string[] {
  const out: string[] = [];
  const opener = /<span[^>]*data-fo-price="card"[^>]*>/gu;
  for (let open = opener.exec(html); open !== null; open = opener.exec(html)) {
    const tag = /<(\/?)span\b[^>]*>/gu;
    tag.lastIndex = open.index;
    let depth = 0;
    let end = open.index;
    for (let match = tag.exec(html); match !== null; match = tag.exec(html)) {
      depth += match[1] === "/" ? -1 : 1;
      end = tag.lastIndex;
      if (depth === 0) break;
    }
    out.push(decode(html.slice(open.index, end).replace(/<[^>]+>/gu, "")));
  }
  return out;
}

function prices(locale: string): {
  inclusive: string;
  from: string;
  equivalents: string;
} {
  const catalog = loadMessages(locale, ["catalog"])["catalog"] as {
    price: { inclusive: string; from: string; equivalents: string };
  };
  return catalog.price;
}

function inclusive(locale: string): string {
  return prices(locale).inclusive;
}

/** The card's "from {price}" text in `locale` (`catalog.price.from`). */
function fromText(
  money: Parameters<typeof formatMoney>[0],
  locale: Parameters<typeof formatMoney>[1],
): string {
  return prices(locale).from.replace("{price}", formatMoney(money, locale));
}

/** The equivalents line's text in `locale` (`catalog.price.equivalents`), or "" when absent. */
function equivalentsText(
  line: PriceEquivalentsView | null,
  locale: Parameters<typeof formatMoney>[1],
): string {
  if (line === null) return "";
  const values = equivalentsMessageValues(line, locale);
  return prices(locale)
    .equivalents.replace("{amounts}", values.amounts)
    .replace("{date}", values.date);
}

/** The shop root's country slug in each locale. */
const POLAND = {
  en: "poland",
  "en-gb": "poland",
  de: "polen",
  pl: "polska",
} as const;

/** Every country-scoped page type over Poland, in the locales it is checked in. */
const COUNTRY_PAGES = [
  ...(["en", "en-gb", "de", "pl"] as const).map((locale) => ({
    name: `${locale} shop root`,
    locale,
    identity: {
      locale,
      pageType: "countryShopRoot",
      country: POLAND[locale],
    },
    page: (v: ListingView) => <CountryShopRootPage view={v} />,
  })),
  ...(["en", "en-gb"] as const).flatMap((locale) => [
    {
      name: `${locale} country category`,
      locale,
      identity: {
        locale,
        pageType: "countryCategory",
        country: "poland",
        entity: "roses",
      },
      page: (v: ListingView) => <CountryCategoryPage view={v} />,
    },
    {
      name: `${locale} country occasion`,
      locale,
      identity: {
        locale,
        pageType: "countryOccasion",
        country: "poland",
        entity: "mothers-day",
      },
      page: (v: ListingView) => <CountryOccasionPage view={v} />,
    },
  ]),
];

const HUB_PAGES = [
  {
    name: "the category hub",
    identity: { locale: "en", pageType: "categoryHub", entity: "roses" },
    page: (v: ListingView) => <CategoryHubPage view={v} />,
  },
  {
    name: "the occasion hub",
    identity: { locale: "en", pageType: "occasionHub", entity: "birthday" },
    page: (v: ListingView) => <OccasionHubPage view={v} />,
  },
] as const;

describe('country listings at a fresh rate: "from" the exact price, the inclusive words and one equivalents line per card', () => {
  it.each(COUNTRY_PAGES)("$name", async ({ identity, page, locale }) => {
    const v = await view(identity as Identity, FRESH);
    const html = render(page(v), locale);
    expect(cards(html)).toHaveLength(v.items.length);
    expect(v.items.length).toBeGreaterThan(0);
    expect(priceTexts(html)).toEqual(
      v.items.map(
        (item) =>
          // The inclusive words follow a space, in the visually hidden span (spec 008 §14
          // A-orchestrator-2026-12-10l; TASK-628).
          `${fromText(item.price, locale)} ${inclusive(locale)}${equivalentsText(item.equivalents, locale)}`,
      ),
    );
    // Item 7 (b): one line under every card's price, three other currencies, never its own.
    expect(occurrences(html, LINE)).toBe(v.items.length);
    for (const item of v.items) {
      expect(item.equivalents, item.productId).not.toBeNull();
      const codes = item.equivalents?.amounts.map((a) => a.currency) ?? [];
      expect(codes).toHaveLength(3);
      expect(codes).not.toContain(item.price.currency);
    }
    expect(html).not.toContain("data-fo-fx-fallback");
  });

  it.each(["en", "en-gb", "de", "pl"] as const)(
    "%s shop root: each card's price is the product page's smallest size, in the same currency",
    async (locale) => {
      const v = await view(
        { locale, pageType: "countryShopRoot", country: POLAND[locale] },
        FRESH,
      );
      for (const item of v.items) {
        const pdp = await productView(
          { locale, countryIso: "PL", sku: item.productId },
          { parameterised: false, now: FRESH },
        );
        if (pdp === undefined) throw new Error(`${item.productId}: no view`);
        // "from" the smallest size's exact all-in price (spec 004 item 8; `fromPriceProjection`):
        // the cheapest tier the product page sells, in the currency it charges.
        const smallest = pdp.tiers.reduce((low, tier) =>
          tier.price.amountMinor < low.price.amountMinor ? tier : low,
        );
        expect(item.price, item.productId).toEqual(smallest.price);
      }
    },
  );
});

describe("the grid's example label: one element, displayed at every width (clause 3; spec 043 AC-53 places it under the country grids)", () => {
  it.each(COUNTRY_PAGES)(
    "$name: under the grid, before the pager",
    async ({ identity, page, locale }) => {
      const v = await view(identity as Identity, FRESH);
      const html = render(page(v), locale);
      expect(occurrences(html, "data-fo-grid-provenance=")).toBe(1);
      const at = html.indexOf("data-fo-grid-provenance=");
      const label = html.slice(html.lastIndexOf("<div", at), at + 60);
      // An all-example grid (every committed photograph is an example): no `md:hidden`.
      expect(label).toContain('data-fo-grid-provenance="all"');
      expect(label).not.toContain("md:hidden");
      // Inside the note under the grid: after the last card, before the pager (spec 043
      // §14 A-founder-2026-10-22 item 6, revised 2026-10-24).
      const foot = html.indexOf("data-fo-listing-foot");
      expect(foot).toBeGreaterThan(html.lastIndexOf("data-fo-product-card="));
      expect(at).toBeGreaterThan(foot);
      const pager = html.indexOf("data-fo-pagination=");
      if (pager > -1) expect(at).toBeLessThan(pager);
      // Every grid card's own label is in the HTML and hidden at every width: with the
      // occasion's lead figure gone (item 7) no card shows its own.
      const own = cards(html).map(
        (part) => /data-fo-card-provenance="([^"]+)"/u.exec(part)?.[1],
      );
      expect(own).toEqual(
        v.items.map((item) =>
          item.photo.kind !== "asset" ? undefined : "hidden",
        ),
      );
    },
  );

  it.each(HUB_PAGES)(
    "$name: on the grid's heading row",
    async ({ identity, page }) => {
      const v = await view(identity as Identity, FRESH);
      const html = render(page(v), "en");
      expect(occurrences(html, "data-fo-grid-provenance=")).toBe(1);
      const at = html.indexOf("data-fo-grid-provenance=");
      expect(html.slice(at, at + 40)).toContain('"all"');
      // On the count line's row, above the grid (the products-first boards' `.cm-tool`).
      expect(at).toBeGreaterThan(html.indexOf("data-fo-hub-count="));
      expect(at).toBeLessThan(html.indexOf("data-fo-product-card="));
      for (const part of cards(html)) {
        expect(part).toContain('data-fo-card-provenance="hidden"');
      }
    },
  );
});

describe("a destination-less hub: no price on any card, and the reason said once (clause 4, spec 008 AC-7)", () => {
  it.each(HUB_PAGES)("$name", async ({ identity, page }) => {
    const v = await view(identity as Identity, FRESH);
    const html = render(page(v), "en");
    expect(cards(html).length).toBeGreaterThan(0);
    expect(occurrences(html, LINE)).toBe(0);
    expect(html).not.toContain('data-fo-price="card"');
    // Each hub card's text is its name, `shop.price.choose`, `shop.cta.chooseCountry` and its
    // (hidden) example label, and nothing else (spec 008 AC-6's country-less form; TASK-388).
    const media = loadMessages("en", ["media"])["media"] as {
      provenance: { aiExample: string };
    };
    const ask = loadMessages("en", ["shop"])["shop"] as {
      price: { choose: string };
      cta: { chooseCountry: string };
    };
    cards(html).forEach((part, index) => {
      const card = part.slice(0, part.indexOf("</article>"));
      expect(
        decode(card.slice(card.indexOf(">") + 1).replace(/<[^>]+>/gu, ""))
          .replace(media.provenance.aiExample, "")
          .trim(),
      ).toBe(
        `${v.hubItems[index]?.name}${ask.price.choose}${ask.cta.chooseCountry}`,
      );
    });
    expect(decode(html)).not.toContain(
      "No price here. The price depends on the destination.",
    );
    const shop = loadMessages("en", ["shop"])["shop"] as {
      hub: { noMoney: string };
    };
    expect(occurrences(decode(html), shop.hub.noMoney)).toBe(1);
  });
});

describe("a stale rate: still one price per card, and the page says which currency it quotes (A21 clause 6 (d))", () => {
  it.each(COUNTRY_PAGES.filter(({ locale }) => locale === "en"))(
    "$name",
    async ({ identity, page }) => {
      const v = await view(identity as Identity, STALE);
      const html = render(page(v), "en");
      expect(priceTexts(html)).toEqual(
        v.items.map(
          (item) => `${fromText(item.price, "en")} ${inclusive("en")}`,
        ),
      );
      // The fallback price carries `fxReasonKey`, which hides the line (item 7 (d)).
      expect(occurrences(html, LINE)).toBe(0);
      for (const item of v.items) expect(item.equivalents).toBeNull();
      expect(occurrences(html, "data-fo-fx-fallback")).toBe(1);
    },
  );
});
