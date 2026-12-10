/**
 * Spec 008's listing gates over the **whole** existence set: all six page types in all four
 * listing locales (spec 008 §9 **AC-1**, **AC-12**, **AC-13**, **AC-16**, **AC-23**; §10 T-01, T-12
 * (served half), T-13, T-16 (served half), T-23 (JavaScript-off half); TASK-117).
 *
 * The per-type suites (`country-shop`, `country-category`, `country-occasion`, `hubs`,
 * `occasions-index`) prove each page on one or two URLs. This file asks the same questions of
 * every URL `generateStaticParams` emits, read from `tests/fixtures/shop/listing-urls.json`, which
 * `tests/unit/listing-url-fixture.test.ts` regenerates from `listingPages()` byte for byte.
 *
 *  - **T-01.** Every URL in the set answers 200 with no `Location`. The 404 shapes are derived
 *    from the set itself, per locale and per type: an unknown slug, a category below the floor and
 *    an occasion a destination does not observe (the cross product of the locale's destinations
 *    and slugs, minus the pages that exist), another locale's prefix on this locale's path (200
 *    only where that locale has the same path), an unknown locale and an uppercase variant all
 *    404 with no `Location`; a trailing slash is a permanent redirect to the bare URL (§14 A7).
 *  - **T-13.** Every page says `noindex,follow` (Phase 0 providers, a non-indexing deployment), no
 *    `<loc>` of any served sitemap names a listing URL, and `robots.txt` is the closed policy byte
 *    for byte.
 *  - **T-16.** Every page prints exactly one canonical, its own absolute URL; its hreflang cluster
 *    is empty or contains the page itself, names only pages of the set, and is the same list on
 *    every page it names (reciprocal). A locale the switcher hides prints no cluster. The sitemap
 *    half is `tests/integration/sitemap.test.ts`, and `pnpm seo:validate` reads the listing
 *    clusters from `tests/fixtures/seo/hreflang/listing-clusters.json`.
 *  - **T-12.** With spec 009's `product` id published, every product card on a served page is a
 *    link (`data-fo-product-card-kind="link"`, one `<a>`), and the first card's target answers
 *    200. The tile→link DOM diff is `tests/unit/listing-card-link-flip.test.tsx`.
 *  - **T-23.** With JavaScript disabled, one page of each type in each locale renders its grid,
 *    toolbar, pagination, prices and dates from the server HTML.
 *
 * Request-level cases run in the `e2e-desktop` project only: a GET has no viewport.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { type APIRequestContext, expect, test } from "@playwright/test";

import { shownLocales } from "../../src/modules/i18n/routing.ts";
import { skipsOnCaseInsensitiveHost } from "../support/case-insensitive-host.ts";
import type { ListingUrl } from "../support/link-crawl.ts";

const EXISTENCE_SET = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, "../fixtures/shop/listing-urls.json"),
    "utf8",
  ),
) as Readonly<Record<string, readonly ListingUrl[]>>;

const LOCALES = Object.keys(EXISTENCE_SET);

const PAGE_TYPES = [
  "countryShopRoot",
  "countryCategory",
  "countryOccasion",
  "categoryHub",
  "occasionHub",
  "occasionsIndex",
] as const;

const COUNTRY_SCOPED = new Set<string>([
  "countryShopRoot",
  "countryCategory",
  "countryOccasion",
]);

/** The closed `robots.txt` (`robotsTxt()` on a non-indexing deployment, spec 007 T-13). */
const CLOSED_ROBOTS = "User-Agent: *\nDisallow: /\n\n";

/** How many requests are in flight at once; the server is a single `next start`. */
const CONCURRENCY = 8;

const skipUnlessDesktop = (): void => {
  test.skip(
    test.info().project.name !== "e2e-desktop",
    "request-level gate: a GET has no viewport",
  );
};

const pathsOf = (locale: string): readonly string[] =>
  (EXISTENCE_SET[locale] ?? []).map((page) => page.path);

const pagesOfType = (locale: string, pageType: string): readonly string[] =>
  (EXISTENCE_SET[locale] ?? [])
    .filter((page) => page.pageType === pageType)
    .map((page) => page.path);

const segmentsOf = (path: string): readonly string[] =>
  path.split("/").slice(1);

/** Runs `task` over `items`, `CONCURRENCY` at a time, keeping the input order. */
async function inPool<T, R>(
  items: readonly T[],
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index] as T);
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return results;
}

interface Answer {
  readonly path: string;
  readonly status: number;
  readonly location: string | undefined;
  readonly robotsHeader: string | undefined;
  readonly html: string;
}

async function answer(
  request: APIRequestContext,
  path: string,
): Promise<Answer> {
  const response = await request.get(path, { maxRedirects: 0 });
  const status = response.status();
  return {
    path,
    status,
    location: response.headers()["location"],
    robotsHeader: response.headers()["x-robots-tag"],
    html: status === 200 ? await response.text() : "",
  };
}

const metaRobots = (html: string): string[] =>
  [
    ...html.matchAll(
      /<meta[^>]+name=["']robots["'][^>]+content=["']([^"']+)["'][^>]*>/giu,
    ),
  ].map((match) => match[1] ?? "");

const canonicals = (html: string): string[] =>
  [
    ...html.matchAll(
      /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["'][^>]*>/giu,
    ),
  ].map((match) => match[1] ?? "");

interface Alternate {
  readonly hreflang: string;
  readonly href: string;
}

/** The `<head>` hreflang cluster in document order (`tests/e2e/sitemap.spec.ts`'s reading). */
const headCluster = (html: string): Alternate[] =>
  [...html.matchAll(/<link[^>]+rel=["']alternate["'][^>]*>/giu)]
    .map((match) => match[0])
    .filter((tag) => /hreflang=/iu.test(tag))
    .map((tag) => ({
      hreflang: /hreflang="([^"]+)"/iu.exec(tag)?.[1] ?? "",
      href: /href="([^"]+)"/iu.exec(tag)?.[1] ?? "",
    }));

/**
 * The paths T-01 says must 404, derived from one locale's existence set: a slug that does not
 * exist, every (destination, category) and (destination, occasion) pair the set does not hold
 * (below the floor, or not observed there), an unknown locale prefix, and one path of each type
 * one segment short of an entity (`/en/poland/occasions`, which is no page).
 */
function notFoundPaths(locale: string): readonly string[] {
  const exists = new Set(pathsOf(locale));
  const shopRoots = pagesOfType(locale, "countryShopRoot");
  const [index] = pagesOfType(locale, "occasionsIndex");
  const occasionsSegment =
    index === undefined ? undefined : segmentsOf(index)[1];
  const shopSegment =
    shopRoots[0] === undefined ? undefined : segmentsOf(shopRoots[0])[2];
  const countries = shopRoots.map((path) => segmentsOf(path)[1] ?? "");
  const slugs = (types: readonly string[]): Set<string> =>
    new Set(
      types.flatMap((type) =>
        pagesOfType(locale, type).map((path) => segmentsOf(path).at(-1) ?? ""),
      ),
    );
  const categories = slugs(["countryCategory", "categoryHub"]);
  const occasions = slugs(["countryOccasion", "occasionHub"]);

  const missing: string[] = [];
  for (const country of countries) {
    for (const category of categories) {
      const path = `/${locale}/${country}/${shopSegment ?? ""}/${category}`;
      if (!exists.has(path)) missing.push(path);
    }
    for (const occasion of occasions) {
      const path = `/${locale}/${country}/${occasionsSegment ?? ""}/${occasion}`;
      if (!exists.has(path)) missing.push(path);
    }
  }
  for (const pageType of PAGE_TYPES) {
    const [first] = pagesOfType(locale, pageType);
    if (first === undefined) continue;
    // An unknown slug in the last segment, and an unknown locale in the first.
    missing.push(`${first}-x`);
    missing.push(`/xx${first.slice(locale.length + 1)}`);
    // An unknown destination in a country-scoped path.
    if (COUNTRY_SCOPED.has(pageType)) {
      const [, country = ""] = segmentsOf(first);
      missing.push(first.replace(`/${country}/`, `/${country}-x/`));
    }
  }
  return missing.filter((path) => !exists.has(path));
}

test.describe("T-01: exactly the existence set answers 200 (AC-1)", () => {
  test.describe.configure({ timeout: 300_000 });

  test("the fixture holds all six page types in every listing locale", () => {
    expect(LOCALES).toEqual(["en", "en-gb", "de", "pl"]);
    for (const locale of LOCALES) {
      const types = new Set(
        (EXISTENCE_SET[locale] ?? []).map((page) => page.pageType),
      );
      expect([...types].sort(), locale).toEqual([...PAGE_TYPES].sort());
    }
  });

  for (const locale of LOCALES) {
    test(`/${locale}: every listed page is 200, every derived non-page 404, none redirects`, async ({
      request,
    }) => {
      skipUnlessDesktop();
      const pages = await inPool(pathsOf(locale), (path) =>
        answer(request, path),
      );
      expect(
        pages
          .filter((page) => page.status !== 200 || page.location !== undefined)
          .map((page) => `${page.path} → ${String(page.status)}`),
      ).toEqual([]);

      const missing = notFoundPaths(locale);
      // The derivation found below-floor and unobserved pairs, so the 404 half is not vacuous.
      expect(missing.length, `${locale} derived 404 paths`).toBeGreaterThan(
        PAGE_TYPES.length * 2,
      );
      const answers = await inPool(missing, (path) => answer(request, path));
      expect(
        answers
          .filter((page) => page.status !== 404 || page.location !== undefined)
          .map((page) => `${page.path} → ${String(page.status)}`),
      ).toEqual([]);
    });

    test(`/${locale}: another locale's prefix on each type's path is 200 only where that locale has the path`, async ({
      request,
    }) => {
      skipUnlessDesktop();
      const crossed = PAGE_TYPES.flatMap((pageType) => {
        const [first] = pagesOfType(locale, pageType);
        if (first === undefined) return [];
        return LOCALES.filter((other) => other !== locale).map((other) => {
          const path = `/${other}${first.slice(locale.length + 1)}`;
          return { path, expected: pathsOf(other).includes(path) ? 200 : 404 };
        });
      });
      expect(crossed.some((entry) => entry.expected === 404)).toBe(true);
      const answers = await inPool(crossed, async (entry) => ({
        ...entry,
        got: (await answer(request, entry.path)).status,
      }));
      expect(
        answers
          .filter((entry) => entry.got !== entry.expected)
          .map(
            (entry) =>
              `${entry.path} → ${String(entry.got)}, expected ${String(entry.expected)}`,
          ),
      ).toEqual([]);
    });

    test(`/${locale}: a trailing slash redirects to the bare URL, for each type`, async ({
      request,
    }) => {
      skipUnlessDesktop();
      for (const pageType of PAGE_TYPES) {
        const [first = ""] = pagesOfType(locale, pageType);
        const response = await request.get(`${first}/`, { maxRedirects: 0 });
        expect([301, 308], `${first}/`).toContain(response.status());
        expect(response.headers()["location"], `${first}/`).toBe(first);
      }
    });

    test(`/${locale}: an uppercase variant of each type is 404 (ADR-0006)`, async ({
      request,
      baseURL,
    }) => {
      skipUnlessDesktop();
      // On a case-insensitive target the mis-cased request would overwrite the real page's
      // prerendered HTML (`tests/e2e/country-shop.spec.ts`), so it is not issued there.
      test.skip(
        skipsOnCaseInsensitiveHost(baseURL),
        "case-insensitive target filesystem",
      );
      for (const pageType of PAGE_TYPES) {
        const [first = ""] = pagesOfType(locale, pageType);
        const upper = first.replace(
          /\/([^/]+)$/u,
          (_, last: string) => `/${last.toUpperCase()}`,
        );
        const response = await request.get(upper, { maxRedirects: 0 });
        expect(response.status(), upper).toBe(404);
        expect(response.headers()["location"], upper).toBeUndefined();
      }
    });
  }
});

test.describe("T-13 and T-16: robots, canonical and the hreflang cluster on every page (AC-13, AC-16)", () => {
  test.describe.configure({ timeout: 600_000 });

  test("every listing page is noindex,follow with one self canonical and a reciprocal cluster", async ({
    request,
    baseURL,
  }) => {
    skipUnlessDesktop();
    const all = LOCALES.flatMap((locale) =>
      pathsOf(locale).map((path) => ({ locale, path })),
    );
    const served = await inPool(all, async ({ locale, path }) => ({
      locale,
      ...(await answer(request, path)),
    }));

    const absolute = (path: string): string =>
      new URL(path, baseURL).toString();
    const clusters = new Map<string, Alternate[]>();
    const wrong: string[] = [];
    for (const page of served) {
      if (page.status !== 200) {
        wrong.push(`${page.path}: status ${String(page.status)}`);
        continue;
      }
      // AC-13: exactly one directive, the engine's own literal.
      const robots = metaRobots(page.html);
      if (robots.length !== 1 || robots[0] !== "noindex,follow") {
        wrong.push(`${page.path}: robots ${JSON.stringify(robots)}`);
      }
      if (
        page.robotsHeader !== undefined &&
        !page.robotsHeader.includes("noindex")
      ) {
        wrong.push(`${page.path}: X-Robots-Tag ${page.robotsHeader}`);
      }
      // AC-16: one canonical, the page's own absolute, lowercase, parameter-free URL.
      const found = canonicals(page.html);
      if (found.length !== 1 || found[0] !== absolute(page.path)) {
        wrong.push(`${page.path}: canonical ${JSON.stringify(found)}`);
      }
      clusters.set(absolute(page.path), headCluster(page.html));
    }
    expect(wrong).toEqual([]);

    const shown = new Set(shownLocales().map((locale) => locale.code));
    let clustered = 0;
    for (const page of served) {
      const self = absolute(page.path);
      const cluster = clusters.get(self) ?? [];
      if (!shown.has(page.locale)) {
        // A locale the switcher hides is out of hreflang (spec 003 §14 A-founder-2026-10-14c).
        if (cluster.length > 0)
          wrong.push(`${page.path}: hidden locale has a cluster`);
        continue;
      }
      if (cluster.length === 0) continue;
      clustered += 1;
      const tags = cluster.map((alternate) => alternate.hreflang);
      if (new Set(tags).size !== tags.length) {
        wrong.push(`${page.path}: repeated hreflang ${tags.join(",")}`);
      }
      if (!cluster.some((alternate) => alternate.href === self)) {
        wrong.push(`${page.path}: its cluster does not name it`);
      }
      for (const { href } of cluster) {
        const there = clusters.get(href);
        if (there === undefined) {
          wrong.push(`${page.path}: alternate ${href} is not a listing page`);
        } else if (JSON.stringify(there) !== JSON.stringify(cluster)) {
          wrong.push(`${page.path}: ${href} prints a different cluster`);
        }
      }
    }
    expect(wrong).toEqual([]);
    // The control. `alternatesFor()` builds a cluster over an https origin only (spec 007; the
    // `deployment.siteUrl.startsWith("https:")` guard in every listing route, and
    // `src/modules/seo/canonical.ts`'s "unlike `alternatesFor()`"). Over https, clusters were
    // printed and compared, so the loop above is not vacuous. Over CI's `http://localhost` origin
    // the one value is zero: a page that printed a cluster there would be the regression.
    const https = new URL(baseURL ?? "http://localhost").protocol === "https:";
    expect(clustered > 0, `${String(clustered)} pages printed a cluster`).toBe(
      https,
    );
  });

  test("no served sitemap names a listing URL, and robots.txt is the closed policy", async ({
    request,
    baseURL,
  }) => {
    skipUnlessDesktop();
    const listing = new Set(LOCALES.flatMap((locale) => pathsOf(locale)));
    const locs = (xml: string): string[] =>
      [...xml.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
        (match) => new URL((match[1] ?? "").trim()).pathname,
      );

    const index = await request.get("/sitemap.xml", { maxRedirects: 0 });
    expect(index.status()).toBe(200);
    const announced: string[] = [];
    const queue = locs(await index.text());
    while (queue.length > 0) {
      const path = queue.shift() ?? "";
      const response = await request.get(new URL(path, baseURL).toString(), {
        maxRedirects: 0,
      });
      expect(response.status(), path).toBe(200);
      const xml = await response.text();
      if (xml.includes("<sitemapindex")) queue.push(...locs(xml));
      else announced.push(...locs(xml));
    }
    expect(announced.filter((path) => listing.has(path))).toEqual([]);

    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toBe(CLOSED_ROBOTS);
  });
});

test.describe("T-12: with the product id published, every card is a link to a page (AC-12)", () => {
  for (const locale of LOCALES) {
    test(`/${locale}: each type's cards are links, and the first one answers 200`, async ({
      request,
    }) => {
      skipUnlessDesktop();
      for (const pageType of PAGE_TYPES.filter(
        (type) => type !== "occasionsIndex",
      )) {
        const [path = ""] = pagesOfType(locale, pageType);
        const { html } = await answer(request, path);
        const cards = [
          ...html.matchAll(
            /<article\b[^>]*data-fo-product-card="[^"]*"[^>]*>/gu,
          ),
        ].map((match) => match[0]);
        expect(cards.length, path).toBeGreaterThan(0);
        expect(
          cards.filter(
            (card) => !card.includes('data-fo-product-card-kind="link"'),
          ),
          path,
        ).toEqual([]);
        const target =
          /<article\b[^>]*data-fo-product-card="[^"]*"[^>]*>\s*<a\b[^>]*href="([^"]+)"/u.exec(
            html,
          )?.[1];
        expect(target, path).toBeDefined();
        const linked = await request.get(target ?? "", { maxRedirects: 0 });
        expect(linked.status(), `${path} → ${target ?? ""}`).toBe(200);
      }
    });
  }
});

/**
 * The occasion hub T-23 opens: a **dated** one, whose page carries the per-country dates table. An
 * evergreen hub (Birthday, the first in the set) has no date to compute and prints "Any day of the
 * year" in the table's place (spec 008 §14 A1, AC-89; the `cm:2026-10-24a` block of
 * `docs/design/wireframes/occasion-hub-desktop.dc.html`: "table for a dated occasion, 'Any day of
 * the year' for an evergreen one"), so it has no caption to find.
 */
const DATED_OCCASION_HUB: Readonly<Record<string, string>> = {
  en: "/en/occasions/mothers-day",
  "en-gb": "/en-gb/occasions/mothers-day",
  de: "/de/anlaesse/muttertag",
  pl: "/pl/okazje/dzien-matki",
};

test.describe("T-23: grid, toolbar, pagination, prices and dates render with JavaScript off (AC-23)", () => {
  for (const locale of LOCALES) {
    test(`/${locale}: one page of each type, server HTML only`, async ({
      browser,
    }) => {
      skipUnlessDesktop();
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();
      for (const pageType of PAGE_TYPES) {
        const [first = ""] = pagesOfType(locale, pageType);
        const path =
          pageType === "occasionHub"
            ? (DATED_OCCASION_HUB[locale] ?? "")
            : first;
        expect(pagesOfType(locale, pageType), path).toContain(path);
        const response = await page.goto(path);
        expect(response?.status(), path).toBe(200);
        const main = page.locator("main");
        if (pageType === "occasionsIndex") {
          await expect(
            main.locator("a[data-fo-occasion]").first(),
            path,
          ).toBeVisible();
          await expect(main.locator("table caption"), path).toBeVisible();
          continue;
        }
        const cards = main.locator("[data-fo-product-card]");
        await expect(cards.first(), path).toBeVisible();
        if (COUNTRY_SCOPED.has(pageType)) {
          // Every card priced: the server printed the money, no script fetched it.
          await expect(
            main.locator('[data-fo-product-card-money="none"]'),
            path,
          ).toHaveCount(0);
          await expect(cards.first(), path).toContainText(/\d/u);
          // The sort form, and its submit button from `<noscript>`.
          const form = main.locator("form[data-fo-sort-form]");
          await expect(form, path).toHaveCount(1);
          await expect(
            form.locator('button[type="submit"]'),
            path,
          ).toBeVisible();
        } else {
          await expect(
            main.locator('[data-fo-product-card-money="priced"]'),
            path,
          ).toHaveCount(0);
        }
        if (pageType === "countryShopRoot" || pageType === "occasionHub") {
          // The dates: the shop root's calendar and the hub's per-country table.
          await expect(
            main.locator("table caption").first(),
            path,
          ).toBeVisible();
        }
        if (pageType === "countryShopRoot") {
          // A shop root holds the whole catalogue there, so it pages; the links are real `<a>`s.
          await expect(
            main.locator('nav[data-fo-pagination] a[href*="page=2"]').first(),
            path,
          ).toBeAttached();
        }
      }
      await context.close();
    });
  }
});
