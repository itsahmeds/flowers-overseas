/**
 * **T-20 / AC-20** — the product page link crawl (spec 009 §2 "Indexability, schema, sitemap,
 * links", §9 AC-20, §10 T-20; TASK-131).
 *
 * > "An e2e crawl of every `<a href>` on every PDP in every locale finds zero links to a non-200
 * > URL and zero links to an unpublished link id; BFS depth from every locale home to every PDP
 * > is ≤4."
 *
 * `shop-reachability.spec.ts`'s shape, one page type down, and for its reason: a link check
 * passes vacuously on an orphan, so the criterion that carries the weight is reachability, stated
 * in the direction silence cannot satisfy.
 *
 *  1. **Reachability.** From each locale home, breadth-first over rendered `<a href>`s, every
 *     product page in that locale's existence set (`tests/fixtures/shop/product-urls.json`,
 *     regenerated from `listProductPages()` by `tests/unit/product-url-fixture.test.ts`) is
 *     reached at **depth ≤4**. Pages at depth 0 to 3 are fetched and walked; a link on a depth-3
 *     page is the fourth click and reaches its target without being walked. That covers the
 *     country shop roots' cards (`/review 135` hole 7, carried here): a root is one click from
 *     the home's destination links, and its cards are the next.
 *  2. **Every `<a href>` on every PDP answers 200**, fetched with `maxRedirects: 0`. Every PDP of
 *     the existence set has its links read, reached by the walk or not.
 *  3. **No `<a href>` on a PDP points into an unpublished link id's URL space**, and none points
 *     at a product page outside the existence set (a page the router would 404 or that a publish
 *     has not yet emitted).
 *
 * Request-only, so it runs on the desktop project alone: the mobile project would fetch the same
 * bytes again.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { type APIRequestContext, expect, test } from "@playwright/test";

// By path and not through the barrel (`tests/support/link-crawl.ts` explains).
import { LOCALES } from "../../src/config/locales.ts";
import { localePath } from "../../src/modules/i18n/routing.ts";
import {
  type ListingUrl,
  getPage,
  hrefsIn,
  unpublishedPaths,
} from "../support/link-crawl.ts";

function fixture<T>(name: string): Readonly<Record<string, T>> {
  return JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, `../fixtures/shop/${name}`),
      "utf8",
    ),
  ) as Readonly<Record<string, T>>;
}

/** The PDP existence set per locale (AC-3), and the listing set the unpublished check needs. */
const PRODUCT_PAGES = fixture<readonly string[]>("product-urls.json");
const LISTING_PAGES = fixture<readonly ListingUrl[]>("listing-urls.json");

/** AC-20's bound: three clicks to a shop page, the fourth to its product. */
const MAX_DEPTH = 4;

const locales = Object.keys(PRODUCT_PAGES);

/**
 * `/{locale}/{country}/{product}/{slug}`: the shape of a product page URL in this locale.
 *
 * The country chooser's product address, `/{locale}/{chooseSegment}/{product}/{slug}`, has the
 * same four segments, and it is not a product page: it is the product page's "change destination"
 * link, `?from=` the page's own country (spec 004 §14 A-founder-2026-10-24a item 3, spec 009's
 * pointer; TASK-392, `productChooserHref()`). Its second segment is the locale's chooser segment
 * where a product page has a country slug, so it is told apart by that segment; its 200 is still
 * checked with every other target below.
 */
function isProductShaped(locale: string, path: string): boolean {
  const segment = localePath(locale, "product").split("/")[2] ?? "";
  const chooser = LOCALES.find((entry) => entry.code === locale)?.chooseSegment;
  const parts = path.split("?")[0]?.split("/") ?? [];
  return (
    parts.length === 5 &&
    parts[1] === locale &&
    parts[2] !== chooser &&
    parts[3] === segment
  );
}

interface CrawlResult {
  /** Every in-locale path the walk reached, with the shallowest depth (≤ `MAX_DEPTH`). */
  readonly depthOf: ReadonlyMap<string, number>;
  /** Every PDP whose `<a href>`s were read. */
  readonly read: ReadonlySet<string>;
  /** Every non-200 path a PDP links, or a PDP that did not answer 200, with where it was drawn. */
  readonly broken: readonly string[];
  /** Every PDP link into an unpublished id's URL space or to a product page that does not exist. */
  readonly unpublished: readonly string[];
}

async function crawl(
  request: APIRequestContext,
  locale: string,
): Promise<CrawlResult> {
  const products = new Set(PRODUCT_PAGES[locale] ?? []);
  const forbidden = unpublishedPaths(locale, LISTING_PAGES[locale] ?? []);
  const home = `/${locale}`;
  const inLocale = (path: string): boolean =>
    path === home || path.startsWith(`${home}/`);
  const depthOf = new Map<string, number>([[home, 0]]);
  const read = new Set<string>();
  const broken: string[] = [];
  const unpublished: string[] = [];
  /** Every same-origin target a PDP links, with the first PDP that drew it. */
  const linkedFrom = new Map<string, string>();
  const status = new Map<string, number>();

  /** The same-origin paths a document links, fragment removed. */
  function pathsOn(html: string): string[] {
    return hrefsIn(html)
      .filter((href) => href.startsWith("/"))
      .map((href) => href.split("#")[0] ?? href);
  }

  /** Criteria 2 and 3's reading of one PDP: its targets are queued for a status check. */
  function readProduct(path: string, html: string): void {
    read.add(path);
    for (const target of pathsOn(html)) {
      if (forbidden.has(target)) unpublished.push(`${path} → ${target}`);
      if (isProductShaped(locale, target) && !products.has(target)) {
        unpublished.push(`${path} → ${target} (no such product page)`);
      }
      if (!linkedFrom.has(target)) linkedFrom.set(target, path);
    }
  }

  // 1. The walk: pages at depth 0 to `MAX_DEPTH - 1` are fetched; their links reach depth + 1.
  let frontier: string[] = [home];
  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const path of frontier) {
      const page = await getPage(request, path);
      status.set(path, page.status);
      if (page.status !== 200) continue;
      if (products.has(path)) readProduct(path, page.html);
      for (const target of pathsOn(page.html)) {
        if (!inLocale(target) || depthOf.has(target)) continue;
        depthOf.set(target, depth + 1);
        if (depth + 1 < MAX_DEPTH) next.push(target);
      }
    }
    frontier = next;
  }

  // 2. Every PDP the walk did not fetch: fetched for its own status, and its links read.
  for (const path of products) {
    if (read.has(path)) continue;
    const page = await getPage(request, path);
    status.set(path, page.status);
    if (page.status !== 200) {
      broken.push(`${path} → ${String(page.status)}`);
      continue;
    }
    readProduct(path, page.html);
  }

  // 3. Every target a PDP links: one status check each, never following a redirect.
  for (const [target, from] of linkedFrom) {
    const known = status.get(target);
    const answered = known ?? (await getPage(request, target)).status;
    status.set(target, answered);
    if (answered !== 200) {
      broken.push(`${from} → ${target} → ${String(answered)}`);
    }
  }

  return { depthOf, read, broken, unpublished };
}

test.describe("AC-20: every product page is reachable, and links at nothing that is not", () => {
  // Generous: a locale reads the links of every one of its product pages (588 on 2026-11-28).
  test.describe.configure({ timeout: 900_000 });

  for (const locale of locales) {
    test(`/${locale}: every product page is ≤${String(MAX_DEPTH)} clicks from the locale home`, async ({
      request,
    }, testInfo) => {
      test.skip(
        testInfo.project.name !== "e2e-desktop",
        "request-only: the desktop project fetches the same bytes",
      );
      const expected = PRODUCT_PAGES[locale] ?? [];
      // The corpus has to have something in it, or every list below is vacuously empty.
      expect(expected.length, `${locale} has product pages`).toBeGreaterThan(0);

      const result = await crawl(request, locale);

      const unreachable = expected.filter(
        (path) => (result.depthOf.get(path) ?? Infinity) > MAX_DEPTH,
      );
      // Soft, so one run names every finding: a broken link usually also orphans its target.
      expect
        .soft(
          unreachable,
          `product pages beyond ${String(MAX_DEPTH)} clicks of /${locale}`,
        )
        .toEqual([]);
      expect
        .soft(result.broken, `non-200 links on /${locale} product pages`)
        .toEqual([]);
      expect
        .soft(
          result.unpublished,
          `unpublished targets on /${locale} product pages`,
        )
        .toEqual([]);
      // The lists above are about the pages whose links were read: every PDP, reached or not.
      expect
        .soft(
          expected.filter((path) => !result.read.has(path)),
          `product pages whose links were not read, /${locale}`,
        )
        .toEqual([]);
    });
  }
});
