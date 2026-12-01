/**
 * The commerce crawl gates against the built site (spec 004 §14 A-founder-2026-10-24a items 1 to
 * 3, "SEO" and "Rendering"; **AC-75**, **AC-76**, **AC-87** as amended by A-founder-2026-11-08a,
 * **AC-91**; the served halves of T-81, T-82, T-93 and T-97; TASK-397).
 *
 * JavaScript off by construction: every document is one `GET` that follows no redirect, read with
 * `tests/support/commerce-crawl.ts`, the readers the unit half (`commerce-crawl-gates.test.tsx`,
 * which also holds AC-74's two-open fixture and the source scans) reads rendered views with.
 *
 *  - **AC-75 / T-81.** Every country-less page in `en` and `en-gb` (the home, every hub, the
 *    occasions index, the destinations hub, the info pages, country-less search, the 404): no
 *    money in the header or `<main>`, no `catalog.price.inclusive`, `shop.hub.noMoney` exactly once
 *    on the home and every hub (never twice anywhere), no amount in JSON-LD, `<meta>`, Open Graph
 *    or the title, and no amount in any sitemap.
 *  - **AC-76 / T-82.** Every `<a href>` on those pages: a priced target (any path under a shop
 *    country's segment: shop root, country category and occasion, product, plan) is a `nofollow`
 *    chooser path with no query string, unless the link names its country; a product page never
 *    directly; links to hubs and indexes are plain.
 *  - **AC-87 / T-93.** No form or `formaction` posts to the basket, the checkout or an
 *    add-to-basket endpoint; the header search is a GET to the search path with `q` and no `to`.
 *  - **AC-91 / T-97.** The commerce routes and the chooser: no `Set-Cookie`, no `Vary`, the body
 *    byte-identical with Googlebot's and a desktop Chrome user agent and with and without every
 *    site cookie, `Accept-Language` and `cf-ipcountry` (the chooser differs only by the
 *    remembered country's "Continue" button, so it is compared with `fo_dest` absent); each cached
 *    route is prerendered in the build's manifest.
 *
 * Countries are data: the shop countries' segments come from `listing-urls.json`, their names
 * from the registry and the messages. The documents do not depend on the device, so the file runs
 * once, in `e2e-desktop`.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { type APIRequestContext, expect, test } from "@playwright/test";

import { COUNTRIES } from "../../src/config/countries.ts";
import { type LocaleCode, localeConfig } from "../../src/config/locales.ts";
// By path and not through the barrel (`tests/support/link-crawl.ts` says why).
import { localePath } from "../../src/modules/i18n/routing.ts";

import {
  COMMERCE_LOCALES,
  MONEY,
  amountsIn,
  anchorsIn,
  chooserRest,
  formActionsIn,
  firstElement,
  formsIn,
  headTexts,
  headerAndMain,
  jsonLdIn,
  occurrences,
  textOf,
} from "../support/commerce-crawl.ts";

const ROOT = join(import.meta.dirname, "..", "..");

interface ListingUrl {
  readonly pageType: string;
  readonly path: string;
}

const LISTINGS = JSON.parse(
  readFileSync(join(ROOT, "tests/fixtures/shop/listing-urls.json"), "utf8"),
) as Readonly<Record<string, readonly ListingUrl[]>>;

function catalogue(locale: string): unknown {
  return JSON.parse(
    readFileSync(join(ROOT, `messages/${locale}.json`), "utf8"),
  );
}

const MESSAGES: Readonly<Record<string, unknown>> = Object.fromEntries(
  COMMERCE_LOCALES.map((locale) => [locale, catalogue(locale)]),
);

/** A message by dotted key, the locale's own catalogue first, then `en` (en-gb inherits). */
function message(locale: string, key: string): string {
  for (const catalogue of [MESSAGES[locale], MESSAGES["en"]]) {
    let node: unknown = catalogue;
    for (const part of key.split(".")) {
      node = (node as Record<string, unknown> | undefined)?.[part];
    }
    if (typeof node === "string") return node;
  }
  throw new Error(`no message ${key} in ${locale}`);
}

/** Every registry country's name in a locale: a link that names one names its country. */
function countryNames(locale: string): readonly string[] {
  return COUNTRIES.flatMap((country) => {
    try {
      return [message(locale, country.nameKey)];
    } catch {
      return [];
    }
  });
}

/** The shop countries' first path segments in a locale (their shop roots' second segment). */
function countrySegments(locale: string): ReadonlySet<string> {
  return new Set(
    (LISTINGS[locale] ?? [])
      .filter((row) => row.pageType === "countryShopRoot")
      .map((row) => row.path.split("/")[2] ?? ""),
  );
}

interface CountryLessPage {
  readonly path: string;
  readonly status: number;
  /** The home and every hub state the no-money line once (item 2). */
  readonly statesNoMoney: boolean;
}

function countryLessPages(locale: LocaleCode): readonly CountryLessPage[] {
  const hubs = (LISTINGS[locale] ?? []).filter((row) =>
    ["categoryHub", "occasionHub", "occasionsIndex"].includes(row.pageType),
  );
  return [
    { path: `/${locale}`, status: 200, statesNoMoney: true },
    ...hubs.map((row) => ({
      path: row.path,
      status: 200,
      statesNoMoney: row.pageType !== "occasionsIndex",
    })),
    ...(["destinations", "howItWorks", "help", "delivery"] as const).map(
      (key) => ({
        path: localePath(locale, key),
        status: 200,
        statesNoMoney: false,
      }),
    ),
    { path: localePath(locale, "search"), status: 200, statesNoMoney: false },
    {
      path: `${localePath(locale, "search")}?q=roses`,
      status: 200,
      statesNoMoney: false,
    },
    {
      path: `/${locale}/no-such-page-tasks-397`,
      status: 404,
      statesNoMoney: false,
    },
  ];
}

async function documentOf(
  request: APIRequestContext,
  path: string,
): Promise<{ status: number; html: string }> {
  const response = await request.get(path, { maxRedirects: 0 });
  return { status: response.status(), html: await response.text() };
}

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "e2e-desktop",
    "the documents do not depend on the device",
  );
});

for (const locale of COMMERCE_LOCALES) {
  test.describe(`country-less pages in ${locale} (AC-75, AC-76, AC-87)`, () => {
    for (const page of countryLessPages(locale)) {
      test(`${page.path}`, async ({ request }) => {
        const { status, html } = await documentOf(request, page.path);
        // An info page a later spec has not published yet is not a page to scan.
        test.skip(
          status === 404 && page.status === 200 && !page.statesNoMoney,
          `${page.path} is not published`,
        );
        expect(status, page.path).toBe(page.status);
        // The 404 is the notice document: no site header, so its whole body is scanned.
        const notFound = page.status === 404;
        const regions = headerAndMain(html);
        const header = regions.header;
        const main = notFound ? firstElement(html, "body") : regions.main;
        if (!notFound) expect(header, `${page.path}: the banner`).not.toBe("");
        expect(main, `${page.path}: <main>`).not.toBe("");

        // AC-75: no money in the header or <main>; the line once where the page states it.
        const inclusive = message(locale, "catalog.price.inclusive");
        for (const [region, part] of [
          ["header", header],
          ["main", main],
        ] as const) {
          const words = textOf(part);
          expect(MONEY.exec(words)?.[0], `${page.path} ${region}`).toBe(
            undefined,
          );
          expect(words, `${page.path} ${region}`).not.toContain(inclusive);
          expect(part, `${page.path} ${region}`).not.toMatch(
            /data-fo-(?:price-equivalents|from-price|slots)\b|data-fo-product-card-money="(?!none")/u,
          );
        }
        const noMoney = occurrences(
          textOf(header + main),
          message(locale, "shop.hub.noMoney"),
        );
        if (page.statesNoMoney) expect(noMoney, page.path).toBe(1);
        else expect(noMoney, page.path).toBeLessThanOrEqual(1);
        expect(amountsIn(jsonLdIn(html)), page.path).toEqual([]);
        for (const value of headTexts(html)) {
          expect(MONEY.exec(value)?.[0], `${page.path} head: ${value}`).toBe(
            undefined,
          );
        }

        // AC-76: priced targets through the chooser, unless the link names its country.
        const segments = countrySegments(locale);
        const names = countryNames(locale);
        const product = localeConfig(locale).pathSegments.product;
        for (const anchor of anchorsIn(header + main)) {
          const where = `${page.path} -> ${anchor.href}`;
          if (!anchor.href.startsWith(`/${locale}`)) continue;
          if (chooserRest(locale, anchor.href) !== undefined) {
            expect(anchor.href, where).not.toMatch(/[?#]/u);
            expect(anchor.rel, where).toContain("nofollow");
            continue;
          }
          const parts = (anchor.href.split(/[?#]/u)[0] ?? "").split("/");
          if (!segments.has(parts[2] ?? "")) continue;
          expect(parts[3], `${where}: a product page, directly`).not.toBe(
            product,
          );
          expect(
            names.some((name) => anchor.text.includes(name)),
            `${where} must name its country (text: ${anchor.text})`,
          ).toBe(true);
        }

        // AC-87: nothing posts to the basket, the checkout or an add-to-basket endpoint.
        const purchase = (target: string): boolean => {
          const path = (target.split(/[?#]/u)[0] ?? "").split("/");
          return path[1] === "api"
            ? ["send", "checkout", "basket"].includes(path[2] ?? "")
            : path[1] === locale &&
                ["basket", "checkout"].includes(path[2] ?? "");
        };
        for (const form of formsIn(header + main)) {
          expect(
            purchase(form.action),
            `${page.path} form ${form.action}`,
          ).toBe(false);
        }
        for (const action of formActionsIn(header + main)) {
          expect(purchase(action), `${page.path} formaction ${action}`).toBe(
            false,
          );
        }
        const search = formsIn(header).filter((form) =>
          form.fields.includes("q"),
        );
        if (!notFound) {
          expect(
            search.length,
            `${page.path}: the header search`,
          ).toBeGreaterThan(0);
        }
        for (const form of search) {
          expect(form.method, page.path).toBe("get");
          expect(form.action, page.path).toBe(localePath(locale, "search"));
          expect(form.fields, page.path).not.toContain("to");
        }
      });
    }
  });
}

test("AC-75: no sitemap carries an amount", async ({ request }) => {
  const index = await documentOf(request, "/sitemap.xml");
  expect(index.status).toBe(200);
  const children = [...index.html.matchAll(/<loc>([^<]+)<\/loc>/gu)].map(
    (match) => new URL(match[1] ?? "").pathname,
  );
  const documents = [
    index.html,
    ...(await Promise.all(
      children
        .filter((path) => path.endsWith(".xml"))
        .map(async (path) => (await documentOf(request, path)).html),
    )),
  ];
  for (const xml of documents) {
    expect(xml).not.toMatch(/<(?:\w+:)?price\b|priceCurrency/iu);
    expect(MONEY.exec(textOf(xml))?.[0]).toBe(undefined);
  }
});

/* -------------------------------------------------------------------------- */
/* AC-91 / T-97                                                                */
/* -------------------------------------------------------------------------- */

const GOOGLEBOT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/** The chooser's first shop-country button: a country a visitor could have remembered. */
async function firstShopIso2(request: APIRequestContext): Promise<string> {
  const { html } = await documentOf(
    request,
    `/en/${localeConfig("en").chooseSegment}`,
  );
  const chip = /\sdata-fo-choose-chip="([^"]+)"/u.exec(html);
  return (chip?.[1] ?? "").toLowerCase();
}

function variants(
  dest: string,
  withDest: boolean,
): readonly { name: string; headers: Record<string, string> }[] {
  return [
    { name: "Chrome, nothing set", headers: { "User-Agent": CHROME } },
    { name: "Googlebot", headers: { "User-Agent": GOOGLEBOT } },
    {
      name: "every site cookie",
      headers: {
        "User-Agent": CHROME,
        cookie: [
          "fo_locale=de",
          "fo_currency=PLN",
          "fo_consent=%7B%22v%22%3A1%2C%22a%22%3Afalse%7D",
          ...(withDest ? [`fo_dest=${dest}`] : []),
        ].join("; "),
      },
    },
    {
      name: "Accept-Language and cf-ipcountry",
      headers: {
        "User-Agent": CHROME,
        "Accept-Language": "de-DE,de;q=0.9",
        "cf-ipcountry": dest.toUpperCase(),
      },
    },
  ];
}

/** The cached commerce routes of each kind, from the fixture, plus the uncached chooser. */
function cachedRoutes(): readonly string[] {
  return COMMERCE_LOCALES.flatMap((locale) => {
    const rows = LISTINGS[locale] ?? [];
    const firstOf = (type: string): string[] => {
      const row = rows.find((r) => r.pageType === type);
      return row === undefined ? [] : [row.path];
    };
    return [
      `/${locale}`,
      ...firstOf("categoryHub"),
      ...firstOf("occasionHub"),
      ...firstOf("occasionsIndex"),
      ...firstOf("countryShopRoot"),
      ...firstOf("countryCategory"),
      ...firstOf("countryOccasion"),
      localePath(locale, "destinations"),
    ];
  });
}

function manifestRoutes(): ReadonlySet<string> | undefined {
  const file = join(ROOT, ".next", "prerender-manifest.json");
  if (!existsSync(file)) return undefined;
  return new Set(
    Object.keys(
      (
        JSON.parse(readFileSync(file, "utf8")) as {
          routes?: Record<string, unknown>;
        }
      ).routes ?? {},
    ),
  );
}

test.describe("the same HTML for everyone, bots included (AC-91, T-97)", () => {
  const chooser = COMMERCE_LOCALES.map(
    (locale) => `/${locale}/${localeConfig(locale).chooseSegment}`,
  );

  for (const path of [...cachedRoutes(), ...chooser]) {
    const cached = !chooser.includes(path);
    test(`${path}: one body, no Vary, no Set-Cookie`, async ({ request }) => {
      const bodies: string[] = [];
      const dest = await firstShopIso2(request);
      expect(dest, "a shop country on the chooser").not.toBe("");
      // The chooser shows the remembered country's "Continue" first, so `fo_dest` stays off it.
      const permutations = variants(dest, cached);
      for (const variant of permutations) {
        const response = await request.get(path, {
          headers: variant.headers,
          maxRedirects: 0,
        });
        expect(response.status(), `${path} ${variant.name}`).toBe(200);
        // Next's own `Vary` names its RSC request headers; none may name what a visitor sends.
        const vary = (response.headers()["vary"] ?? "").toLowerCase();
        for (const forbidden of [
          "cookie",
          "user-agent",
          "accept-language",
          "cf-ipcountry",
        ]) {
          expect(vary, `${path} ${variant.name}: Vary`).not.toContain(
            forbidden,
          );
        }
        if (cached) {
          expect(
            response.headers()["set-cookie"],
            `${path} ${variant.name}`,
          ).toBeUndefined();
        }
        bodies.push(await response.text());
      }
      for (const [index, body] of bodies.entries()) {
        expect(body, `${path}: ${permutations[index]?.name}`).toBe(bodies[0]);
      }
    });
  }

  test("every cached commerce route is prerendered in the build", () => {
    const routes = manifestRoutes();
    test.skip(routes === undefined, "needs the build's prerender manifest");
    expect(cachedRoutes().filter((path) => !routes?.has(path))).toEqual([]);
  });
});
