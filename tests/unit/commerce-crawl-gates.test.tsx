/**
 * The commerce crawl gates, unit half (spec 004 §14 A-founder-2026-10-24a items 1 to 3, "SEO" and
 * "Rendering"; **AC-74**, **AC-75**, **AC-76**, **AC-87** as amended by A-founder-2026-11-08a,
 * **AC-91**'s source scan; T-80, T-81, T-82, T-93, T-97; TASK-397).
 *
 * One sweep over every country-less page the commerce structure draws, in `en` and `en-gb`, with
 * today's data **and** with the two-open fixture: the out-of-context header (mega menu, selector,
 * search), the home's product sections, every category hub and occasion hub, the occasions index,
 * the destinations hub and the chooser. Each page is rendered from the real view model and the
 * real messages, server HTML only (JavaScript off by construction), and read with the same
 * readers the e2e half reads the built site with (`tests/support/commerce-crawl.ts`).
 *
 * The two-open fixture is spec 004's: two shop countries open (the first two of today's shop set,
 * so no country is named here), one core product with no florist left in the second, and one
 * non-core product sold only in the first (its local special). It replaces the committed
 * `ShopData` under every caller (`coreRange()`, the menu, the home, the hubs, the chooser), the way
 * a data flip in the admin would, with no change under `src/`.
 *
 * What only the built site can show (the served bodies across user agents, cookies and headers,
 * `Vary` and `Set-Cookie`, sitemaps, info pages, the 404, search results) is
 * `tests/e2e/commerce-crawl-gates.spec.ts`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { COUNTRIES } from "../../src/config/countries.ts";
import { type LocaleCode, localeConfig } from "../../src/config/locales.ts";
import type * as ShopModule from "../../src/modules/catalog/shop.ts";
import type { ShopData } from "../../src/modules/catalog/shop.ts";

import {
  COMMERCE_LOCALES,
  MONEY,
  amountsIn,
  anchorsIn,
  chooserRest,
  formActionsIn,
  formsIn,
  occurrences,
  textOf,
} from "../support/commerce-crawl.ts";

/** The `ShopData` every caller reads; the tests switch it between today's and the fixture. */
const shop = vi.hoisted(() => ({ data: undefined as unknown as ShopData }));

vi.mock("../../src/modules/catalog/shop.ts", async (importOriginal) => {
  const real = await importOriginal<typeof ShopModule>();
  shop.data = real.committedShopData;
  const switchable: ShopData = {
    countries: () => shop.data.countries(),
    orderingOpen: (iso2) => shop.data.orderingOpen(iso2),
    shopRootExists: (iso2, locale) => shop.data.shopRootExists(iso2, locale),
    products: () => shop.data.products(),
    demoSaleable: (sku, iso2) => shop.data.demoSaleable(sku, iso2),
    liveSaleable: (sku, iso2) => shop.data.liveSaleable(sku, iso2),
  };
  return {
    ...real,
    committedShopData: switchable,
    shopSet: (locale: LocaleCode, data = switchable) =>
      real.shopSet(locale, data),
    shopCountries: (locale: LocaleCode, data = switchable) =>
      real.shopCountries(locale, data),
    coreRange: (locale: LocaleCode, data = switchable) =>
      real.coreRange(locale, data),
    coreSaleableIn: (locale: LocaleCode, iso2: string, data = switchable) =>
      real.coreSaleableIn(locale, iso2, data),
    isCore: (sku: string, data = switchable) => real.isCore(sku, data),
    localSpecialSkus: (
      locale: LocaleCode,
      iso2: string,
      skus: readonly string[],
      data = switchable,
    ) => real.localSpecialSkus(locale, iso2, skus, data),
  };
});

// After the mock: every import below reads the switchable data.
const catalog = await import("../../src/modules/catalog/index.ts");
const { loadMessages } = await import("../../src/modules/i18n/index.ts");
const { MESSAGE_NAMESPACES } =
  await import("../../src/modules/i18n/messages.ts");
const { SiteHeader } =
  await import("../../src/modules/ui/layout/SiteHeader.tsx");
const { HomeHero } = await import("../../src/modules/ui/home/HomeHero.tsx");
const { HomeSelection } =
  await import("../../src/modules/ui/home/HomeSelection.tsx");
const { HomeOccasionTabs } =
  await import("../../src/modules/ui/home/HomeOccasionTabs.tsx");
const { HomePriceWords } =
  await import("../../src/modules/ui/home/HomePriceWords.tsx");
const { HomeComingUp } =
  await import("../../src/modules/ui/home/HomeComingUp.tsx");
const { homeItemListEntries } =
  await import("../../src/modules/ui/home/home-view.ts");
const { listingItemListEntries } =
  await import("../../src/modules/catalog/listingSchema.ts");
const { DestinationsHubPage } =
  await import("../../src/modules/geo/ui/DestinationsHubPage.tsx");
const { CountryShopRootPage } =
  await import("../../src/modules/catalog/ui/CountryShopRootPage.tsx");
const { itemList } = await import("../../src/modules/seo/index.ts");
const { searchPath } = await import("../../src/modules/search/page.ts");
const { CheckoutStartSchema } =
  await import("../../src/modules/checkout/schemas.ts");

const ROOT = join(import.meta.dirname, "..", "..");
const NOW = new Date("2026-10-25T09:00:00Z");
const FROM = "2026-10-01";
const SCHEMA = { baseUrl: "https://flowersoverseas.com" };

function message(locale: LocaleCode, key: string): string {
  let node: unknown = loadMessages(locale, MESSAGE_NAMESPACES);
  for (const part of key.split(".")) {
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== "string") throw new Error(`no message ${key}`);
  return node;
}

function render(node: ReactElement, locale: LocaleCode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider
      locale={locale}
      messages={loadMessages(locale, MESSAGE_NAMESPACES)}
      timeZone="UTC"
    >
      {node}
    </NextIntlClientProvider>,
  );
}

/** One country-less page as the gates read it: its path, header and `<main>`, its JSON-LD. */
interface Page {
  readonly locale: LocaleCode;
  readonly path: string;
  readonly header: string;
  readonly main: string;
  readonly jsonLd: readonly unknown[];
  /** Pages whose first screen states the no-money line (the home and the listings). */
  readonly statesNoMoney: boolean;
}

async function headerFor(
  locale: LocaleCode,
  segments: readonly string[],
): Promise<string> {
  const destination = await catalog.pageDestination(locale, segments);
  const megaMenu = await catalog.megaMenuModel(locale, destination ?? null, {
    now: NOW,
  });
  const selector = await catalog.headerSelectorModel(
    locale,
    segments,
    megaMenu.context,
  );
  return render(
    <SiteHeader locale={locale} megaMenu={megaMenu} selector={selector} />,
    locale,
  );
}

/** Every country-less page of the commerce structure in `locale`, with the data in force. */
async function countryLessPages(locale: LocaleCode): Promise<Page[]> {
  const pages: Page[] = [];
  const add = async (
    path: string,
    main: string,
    jsonLd: readonly unknown[],
    statesNoMoney: boolean,
  ): Promise<void> => {
    const segments = path.split("/").filter(Boolean).slice(1);
    pages.push({
      locale,
      path,
      header: await headerFor(locale, segments),
      main,
      jsonLd,
      statesNoMoney,
    });
  };

  const home = await catalog.homeView(locale, { now: NOW });
  await add(
    `/${locale}`,
    render(
      <>
        <HomeHero locale={locale} picker={home.picker} notOpen={home.notOpen} />
        <HomeSelection selection={home.selection} />
        <HomeOccasionTabs occasions={home.occasions} />
        <HomePriceWords bands={home.priceBands} />
        <HomeComingUp comingUp={home.comingUp} />
      </>,
      locale,
    ),
    homeItemListEntries(home).map((entries) => itemList(entries, SCHEMA)),
    true,
  );

  for (const record of await catalog.listingPages(locale)) {
    if (
      record.pageType !== "categoryHub" &&
      record.pageType !== "occasionHub" &&
      record.pageType !== "occasionsIndex"
    ) {
      continue;
    }
    const view = await catalog.listingView(
      {
        locale,
        pageType: record.pageType,
        ...(record.slug === undefined ? {} : { entity: record.slug }),
      },
      { from: FROM },
    );
    if (view === undefined) throw new Error(`${record.path} must render`);
    const Page =
      record.pageType === "categoryHub"
        ? catalog.CategoryHubPage
        : record.pageType === "occasionHub"
          ? catalog.OccasionHubPage
          : catalog.OccasionsIndexPage;
    await add(
      record.path,
      render(<Page view={view} />, locale),
      [itemList(listingItemListEntries(view), SCHEMA)],
      record.pageType !== "occasionsIndex",
    );
  }

  await add(
    `/${locale}/${localeConfig(locale).pathSegments.destinations}`,
    render(<DestinationsHubPage locale={locale} />, locale),
    [],
    false,
  );

  const chooser = await catalog.chooserPageView(
    locale,
    { locale, kind: "home" },
    { kind: "ask" },
    { remembered: undefined, chips: 6, now: NOW },
  );
  await add(
    `/${locale}/${localeConfig(locale).chooseSegment}`,
    render(<catalog.ChooserPage view={chooser} />, locale),
    [],
    false,
  );
  return pages;
}

/** The product ids of the cards in a page's markup. */
function cardIds(html: string): string[] {
  return [...html.matchAll(/data-fo-product-card="([^"]+)"/gu)].map(
    (match) => match[1] ?? "",
  );
}

/** The kinds of page a link may only reach through the chooser (item 3's "priced page"). */
const PRICED_KINDS = new Set([
  "countryShopRoot",
  "countryCategory",
  "countryOccasion",
  "product",
  "plan",
]);

/** The country-less pages (item 2) and the guides: every link to them is a plain link. */
const PLAIN_KINDS = new Set([
  "categoryHub",
  "occasionHub",
  "occasionsIndex",
  "destinationsHub",
  "infoPage",
  "corridor",
  "blogIndex",
  "blogPost",
]);

/** The names a country goes by in a locale: the site's own, for "a link that names its country". */
function countryNames(locale: LocaleCode, iso2: string): readonly string[] {
  const country = COUNTRIES.find((row) => row.iso2 === iso2);
  return country === undefined
    ? []
    : [catalog.countryDisplayName(country, locale)];
}

/** A country's shop root in `en`, as the route renders it. */
async function shopRootHtml(iso2: string): Promise<string> {
  const roots = (await catalog.listingPages("en")).filter(
    (record) =>
      record.pageType === "countryShopRoot" && record.countryIso === iso2,
  );
  const view = await catalog.listingView(
    {
      locale: "en",
      pageType: "countryShopRoot",
      country: roots[0]?.countrySlug,
    },
    { from: FROM },
  );
  if (view === undefined) throw new Error(`${iso2}'s shop root must render`);
  return render(<CountryShopRootPage view={view} />, "en");
}

type Data = "today" | "two-open";
const PAGES = new Map<Data, Page[]>();
const RANGE = new Map<Data, Map<LocaleCode, ReadonlySet<string>>>();

/** The two-open fixture's choices, read from today's data (never a literal). */
let fixture: {
  readonly first: string;
  readonly second: string;
  readonly lost: string;
  readonly special: string;
};

async function sweep(data: Data): Promise<void> {
  const pages: Page[] = [];
  const ranges = new Map<LocaleCode, ReadonlySet<string>>();
  for (const locale of COMMERCE_LOCALES) {
    ranges.set(
      locale,
      new Set((await catalog.coreRange(locale)).map((entry) => entry.sku)),
    );
    pages.push(...(await countryLessPages(locale)));
  }
  PAGES.set(data, pages);
  RANGE.set(data, ranges);
}

beforeAll(async () => {
  const today = shop.data;
  await sweep("today");

  const [first, second] = await catalog.shopCountries("en");
  if (first === undefined || second === undefined) {
    throw new Error("the two-open fixture needs two shop countries today");
  }
  const core = await catalog.coreRange("en");
  const lost = core[0]?.sku;
  // The special: the first non-core card on the first country's shop root today, so the gate
  // can find it on that page once the fixture makes it saleable there alone.
  const ranked = new Set(
    (await today.products())
      .filter(
        (product) =>
          product.coreRank !== undefined && product.coreRank !== null,
      )
      .map((product) => product.sku),
  );
  const special = cardIds(await shopRootHtml(first)).find(
    (sku) => !ranked.has(sku),
  );
  if (lost === undefined || special === undefined) {
    throw new Error("the two-open fixture needs a core and a non-core product");
  }
  fixture = { first, second, lost, special };

  shop.data = {
    ...today,
    orderingOpen: (iso2) => iso2 === first || iso2 === second,
    liveSaleable: async (sku, iso2) => {
      if (iso2 !== first && iso2 !== second) return false;
      if (iso2 === second && (sku === lost || sku === special)) return false;
      return today.demoSaleable(sku, iso2);
    },
  };
  await sweep("two-open");
}, 240_000);

const DATA: readonly Data[] = ["today", "two-open"];

describe("the sweep", () => {
  it("covers the home, both hub kinds, the indexes and the chooser in both locales, with both data sets", () => {
    for (const data of DATA) {
      const pages = PAGES.get(data) ?? [];
      for (const locale of COMMERCE_LOCALES) {
        const mine = pages.filter((page) => page.locale === locale);
        // The home, the destinations hub, the chooser, the occasions index and the hubs.
        expect(mine.length, `${data} ${locale}`).toBeGreaterThan(20);
        expect(
          mine.filter((page) => cardIds(page.main).length > 0).length,
          `${data} ${locale}: pages with cards`,
        ).toBeGreaterThan(10);
      }
    }
  });
});

describe("AC-74: country-less pages show only core products (T-80)", () => {
  it.each(DATA)(
    "%s: every card on every country-less page, the menu's featured cards included, is in coreRange()",
    (data) => {
      for (const page of PAGES.get(data) ?? []) {
        const range = RANGE.get(data)?.get(page.locale) ?? new Set();
        for (const id of [...cardIds(page.header), ...cardIds(page.main)]) {
          expect(range.has(id), `${data} ${page.path}: ${id}`).toBe(true);
        }
      }
    },
  );

  it("two-open: the core product with no florist in one country and the local special are on no country-less page", () => {
    const pages = PAGES.get("two-open") ?? [];
    for (const page of pages) {
      const ids = [...cardIds(page.header), ...cardIds(page.main)];
      expect(ids, page.path).not.toContain(fixture.lost);
      expect(ids, page.path).not.toContain(fixture.special);
    }
    // Today the lost product is shown: the fixture, not the gate, removed it.
    const today = PAGES.get("today") ?? [];
    expect(
      today.some((page) => cardIds(page.main).includes(fixture.lost)),
    ).toBe(true);
  });

  it("two-open: the local special is on its own country's shop root with shop.card.localSpecial", async () => {
    const html = await shopRootHtml(fixture.first);
    const start = html.indexOf(`data-fo-product-card="${fixture.special}"`);
    expect(start).toBeGreaterThan(-1);
    const card = html.slice(start, html.indexOf("</article>", start));
    const country = COUNTRIES.find((row) => row.iso2 === fixture.first);
    if (country === undefined) throw new Error("registry");
    expect(textOf(card)).toContain(
      message("en", "shop.card.localSpecial").replace(
        "{country}",
        catalog.countryDisplayName(country, "en"),
      ),
    );
  });
});

describe("AC-75: no price before a country (T-81)", () => {
  it.each(DATA)(
    "%s: no money, currency, inclusive label or equivalents in the header or <main>",
    (data) => {
      for (const page of PAGES.get(data) ?? []) {
        const inclusive = message(page.locale, "catalog.price.inclusive");
        for (const [region, html] of [
          ["header", page.header],
          ["main", page.main],
        ] as const) {
          const words = textOf(html);
          expect(MONEY.exec(words)?.[0], `${page.path} ${region}`).toBe(
            undefined,
          );
          expect(words, `${page.path} ${region}`).not.toContain(inclusive);
          expect(html, `${page.path} ${region}`).not.toMatch(
            /data-fo-(?:price-equivalents|from-price|slots)\b|data-fo-product-card-money="(?!none")/u,
          );
        }
      }
    },
  );

  it.each(DATA)(
    "%s: every card's price box asks for a country and its action line says where to send",
    (data) => {
      for (const page of PAGES.get(data) ?? []) {
        const choose = message(page.locale, "shop.price.choose");
        const action = message(page.locale, "shop.cta.chooseCountry");
        for (const html of [page.header, page.main]) {
          for (const part of html.split("data-fo-product-card=").slice(1)) {
            const card = textOf(part.slice(0, part.indexOf("</article>")));
            expect(card, page.path).toContain(choose);
            if (html === page.main) expect(card, page.path).toContain(action);
          }
        }
      }
    },
  );

  it.each(DATA)(
    "%s: shop.hub.noMoney exactly once on the home and every hub, never twice anywhere",
    (data) => {
      for (const page of PAGES.get(data) ?? []) {
        const count = occurrences(
          textOf(page.header + page.main),
          message(page.locale, "shop.hub.noMoney"),
        );
        if (page.statesNoMoney) expect(count, page.path).toBe(1);
        else expect(count, page.path).toBeLessThanOrEqual(1);
      }
    },
  );

  it.each(DATA)("%s: no JSON-LD or ItemList carries an amount", (data) => {
    for (const page of PAGES.get(data) ?? []) {
      expect(amountsIn(page.jsonLd), page.path).toEqual([]);
    }
  });

  it("AC-53 re-run: no home card holds money, 'all in', the inclusive text or an equivalents line", () => {
    for (const data of DATA) {
      for (const page of (PAGES.get(data) ?? []).filter(
        (p) => p.path === `/${p.locale}`,
      )) {
        for (const part of page.main.split("data-fo-product-card=").slice(1)) {
          const card = textOf(part.slice(0, part.indexOf("</article>")));
          expect(MONEY.test(card), page.path).toBe(false);
          expect(card, page.path).not.toMatch(/\ball[\s-]in\b/iu);
          expect(card, page.path).not.toContain(
            message(page.locale, "catalog.price.inclusive"),
          );
        }
      }
    }
  });
});

describe("AC-76: every priced link goes through the chooser (T-82)", () => {
  it.each(DATA)(
    "%s: priced targets are nofollow chooser paths with a valid next and no query; links naming their country go direct",
    async (data) => {
      let chooserLinks = 0;
      let named = 0;
      for (const page of PAGES.get(data) ?? []) {
        for (const anchor of anchorsIn(page.header + page.main)) {
          const where = `${page.path} -> ${anchor.href}`;
          if (!anchor.href.startsWith("/")) continue;
          const rest = chooserRest(page.locale, anchor.href);
          if (rest !== undefined) {
            chooserLinks += 1;
            expect(anchor.href, where).not.toMatch(/[?#]/u);
            expect(anchor.rel, where).toContain("nofollow");
            const next = rest.join("/");
            const parsed = catalog.parseChooserNext(page.locale, next);
            // A `next` that fell back to the shop root was not one of item 3's shapes.
            expect(parsed.kind === "home" ? next : "valid", where).toMatch(
              /^(?:valid|)$/u,
            );
            continue;
          }
          const [path] = anchor.href.split(/[?#]/u);
          const segments = (path ?? "").split("/").filter(Boolean);
          if (segments[0] !== page.locale) continue;
          const match = await catalog.resolveLocalePath(
            page.locale,
            segments.slice(1),
          );
          if (PLAIN_KINDS.has(match.kind)) {
            // A country-less page or a country's guide: a plain link (hubs keep their inbound links).
            expect(anchor.rel, where).not.toContain("nofollow");
            continue;
          }
          if (!PRICED_KINDS.has(match.kind)) continue;
          // A direct link to a priced page must name its country, and never be a product page.
          expect(match.kind, where).not.toBe("product");
          const iso2 = "iso2" in match ? match.iso2 : "";
          const names = countryNames(page.locale, iso2);
          expect(
            names.some((name) => anchor.text.includes(name)),
            `${where} must name ${names.join("/")} (text: ${anchor.text})`,
          ).toBe(true);
          named += 1;
        }
      }
      expect(chooserLinks, data).toBeGreaterThan(100);
      expect(named, data).toBeGreaterThan(0);
    },
  );
});

describe("AC-87: no basket, checkout or add-to-basket form without a country (T-93, as amended)", () => {
  /** Where a country-less form or control may never post. */
  function isPurchaseTarget(locale: LocaleCode, target: string): boolean {
    const [path] = target.split(/[?#]/u);
    const segments = (path ?? "").split("/").filter(Boolean);
    if (segments[0] === "api") {
      return ["send", "checkout", "basket"].includes(segments[1] ?? "");
    }
    return (
      segments[0] === locale &&
      ["basket", "checkout"].includes(segments[1] ?? "")
    );
  }

  it.each(DATA)(
    "%s: no form or form action posts to the basket, the checkout or an add-to-basket endpoint",
    (data) => {
      for (const page of PAGES.get(data) ?? []) {
        const html = page.header + page.main;
        for (const form of formsIn(html)) {
          expect(
            isPurchaseTarget(page.locale, form.action),
            `${page.path} form ${form.action}`,
          ).toBe(false);
        }
        for (const action of formActionsIn(html)) {
          expect(
            isPurchaseTarget(page.locale, action),
            `${page.path} formaction ${action}`,
          ).toBe(false);
        }
      }
    },
  );

  it.each(DATA)(
    "%s: the header search posts (GET) straight to the search path with q and no `to`",
    (data) => {
      for (const page of PAGES.get(data) ?? []) {
        const search = formsIn(page.header).filter((form) =>
          form.fields.includes("q"),
        );
        expect(search.length, page.path).toBeGreaterThan(0);
        for (const form of search) {
          expect(form.method, page.path).toBe("get");
          expect(chooserRest(page.locale, form.action), page.path).toBe(
            undefined,
          );
          expect(form.action, page.path).toBe(searchPath(page.locale));
          expect(form.fields, page.path).not.toContain("to");
        }
      }
    },
  );
});

describe("AC-87: a basket or checkout line lacking a country is refused (spec 010 §5.2, re-run)", () => {
  it("the start post (`then=basket` adds to the basket) needs a destination of the registry", async () => {
    const [iso2] = await catalog.shopCountries("en");
    const [core] = await catalog.coreRange("en");
    const line = {
      locale: "en",
      countryIso: iso2,
      sku: core?.sku,
      tierKey: "m",
      expectedTotalMinor: "4590",
      expectedCurrency: "EUR",
      then: "basket",
    };
    expect(CheckoutStartSchema.safeParse(line).success).toBe(true);
    expect(
      CheckoutStartSchema.safeParse({ ...line, countryIso: undefined }).success,
    ).toBe(false);
    expect(
      CheckoutStartSchema.safeParse({ ...line, countryIso: "" }).success,
    ).toBe(false);
  });
});

/** Every source file under `dir`, with its path relative to the repo. */
function sources(dir: string): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      out.push(...sources(full));
    } else if (/\.(?:ts|tsx)$/u.test(name)) {
      out.push({
        path: relative(ROOT, full),
        text: readFileSync(full, "utf8"),
      });
    }
  }
  return out;
}

/** Code only: block and line comments removed, so a sentence about a header is not a read. */
function code(text: string): string {
  return text
    .replaceAll(/\/\*[\s\S]*?\*\//gu, "")
    .replaceAll(/(^|[^:"'`])\/\/.*$/gmu, "$1");
}

describe("AC-91: the same HTML for everyone (T-97's source scans)", () => {
  const ALL = sources(join(ROOT, "src"));

  it("no code reads the user agent to render", () => {
    const READ =
      /\.get\(\s*["'`]user-agent["'`]\s*\)|\buserAgent\(\s*\w|navigator\.userAgent|\buserAgentFromString\b/iu;
    expect(
      ALL.filter((file) => READ.test(code(file.text))).map((f) => f.path),
    ).toEqual([]);
  });

  /**
   * The routes rendered per request by design, which are not cached: the chooser (uncached,
   * `no-store`), search results, the account, the basket and checkout, tracking, reviews by token,
   * the query-string twins of the listings (`%5Fquery`, `-product`, `-reviews`), the API, and the
   * two link routes outside a route group: an invite code and the waitlist email's confirm and
   * stop page (TASK-590, `noindex`, its `?t=` read per request).
   */
  const DYNAMIC =
    /^src\/app\/\[locale\]\/(?:@header\/)?(?:\(account\)|\(checkout\)|\(review\)|\(track\)|-choose|-search|%5Fquery|-product|-reviews|invite|waitlist)\//u;

  it("each link route outside a route group is rendered per request (`force-dynamic`)", () => {
    const links = ALL.filter((file) =>
      /^src\/app\/\[locale\]\/(?:invite|waitlist)\/.*\/(?:page\.tsx|route\.ts)$/u.test(
        file.path,
      ),
    );
    expect(links.map((file) => file.path).sort()).toEqual([
      "src/app/[locale]/invite/[code]/route.ts",
      "src/app/[locale]/waitlist/[act]/page.tsx",
    ]);
    for (const file of links) {
      expect(code(file.text), file.path).toMatch(
        /^export const dynamic = "force-dynamic";$/mu,
      );
    }
  });

  it("no prebuilt route under [locale] reads cookies(), headers() or searchParams", () => {
    const readers = ALL.filter(
      (file) =>
        file.path.startsWith("src/app/[locale]/") &&
        !DYNAMIC.test(file.path) &&
        /\b(?:cookies|headers)\(\)|\bsearchParams\b|\bdraftMode\(\)/u.test(
          code(file.text),
        ),
    ).map((file) => file.path);
    expect(readers).toEqual([]);
  });

  it("the country-less read path (catalog, home, menu, header) reads no request", () => {
    const readers = ALL.filter(
      (file) =>
        /^src\/modules\/(?:catalog|ui\/home|ui\/layout|geo)\//u.test(
          file.path,
        ) &&
        /from ["']next\/headers["']|\bcf-ipcountry\b|accept-language/iu.test(
          code(file.text),
        ),
    ).map((file) => file.path);
    expect(readers).toEqual([]);
  });
});
