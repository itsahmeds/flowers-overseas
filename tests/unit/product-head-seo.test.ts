/**
 * The product page's `<head>` as a search engine reads it: one canonical and the hreflang cluster
 * (spec 009 §2 "Indexability, schema, sitemap, links", **AC-17**; T-17's unit and integration
 * half; TASK-132).
 *
 *  1. **One canonical per PDP**: absolute, lowercase, no trailing slash, parameter-free and the
 *     page's own (locale, destination, product) URL, also on the `?tier=` / `?date=` variants.
 *  2. **Phase 0 announces no alternates**: every PDP is `noindex`, so its cluster is empty.
 *  3. **The head cluster is the sitemap row's `xhtml:link` set** once a destination is
 *     operational: the same alternates, `x-default → /en`, no `en-150`, no alternate for a locale
 *     whose copy is unreviewed or whose slug is missing, and `validate-hreflang` passes over it.
 *
 * Asked on the indexing deployment (`production` on the canonical host), the one place the
 * environment gate does not already close every page. The operational destination is made with
 * the two reads mocked where the data enters, as in `seo-sitemap-products.test.ts`.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Metadata } from "next";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Phase 0 (nothing operational) unless a case says otherwise; `missingSlug` is `sku|locale`. */
const state = {
  operational: undefined as string | undefined,
  missingSlug: undefined as string | undefined,
};

vi.mock("../../src/modules/geo/index.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/modules/geo/index.ts")>();
  return {
    ...actual,
    corridorState: (iso2: string, locale: string) =>
      iso2 === state.operational ? "live" : actual.corridorState(iso2, locale),
  };
});

vi.mock("../../src/modules/catalog/read.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/modules/catalog/read.ts")>();
  return {
    ...actual,
    // Reviewed copy in English only: `de` and `pl` stay unreviewed, so they must not appear.
    isProductIndexable: async (
      ...args: Parameters<typeof actual.isProductIndexable>
    ) =>
      (args[2] === state.operational && args[1].startsWith("en")) ||
      (await actual.isProductIndexable(...args)),
  };
});

vi.mock("../../src/modules/catalog/slugs.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/modules/catalog/slugs.ts")>();
  return {
    ...actual,
    hasSlug: (...args: Parameters<typeof actual.hasSlug>) =>
      state.missingSlug === `${args[1]}|${args[2]}`
        ? false
        : actual.hasSlug(...args),
  };
});

vi.mock("next-intl/server", () => ({
  setRequestLocale: (): void => undefined,
  getTranslations: (): Promise<(key: string) => string> =>
    Promise.resolve((key: string) => key),
}));

const productRoute =
  await import("../../src/app/[locale]/-product/[segment]/[child]/[grandchild]/page.tsx");
const parameterRoute =
  await import("../../src/app/[locale]/%5Fquery/-product/[segment]/[child]/[grandchild]/page.tsx");
const { listProductPages } = await import("../../src/modules/catalog/index.ts");
const { CANONICAL_HOST, hreflangLanguages, productSitemapEntries } =
  await import("../../src/modules/seo/index.ts");
const { validateHreflangFile } =
  await import("../../scripts/seo/validate-hreflang.ts");

type ProductPageRecord =
  import("../../src/modules/catalog/index.ts").ProductPageRecord;

const ORIGIN = `https://${CANONICAL_HOST}`;
const INDEXING = { environment: "production", siteUrl: ORIGIN } as const;
const OPERATIONAL = "PL";
const SKU = "FO-BQ-001";

beforeEach(() => {
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", ORIGIN);
});

afterEach(() => {
  state.operational = undefined;
  state.missingSlug = undefined;
  vi.unstubAllEnvs();
});

/** The route params of a page of the existence set: `/{locale}/{country}/{product}/{slug}`. */
function paramsOf(page: ProductPageRecord) {
  const [, locale = "", segment = "", child = "", grandchild = ""] =
    page.path.split("/");
  return { locale, segment, child, grandchild };
}

function bareHead(page: ProductPageRecord): Promise<Metadata> {
  return productRoute.generateMetadata({
    params: Promise.resolve(paramsOf(page)),
  });
}

function parameterisedHead(
  page: ProductPageRecord,
  query: Record<string, string>,
): Promise<Metadata> {
  return parameterRoute.generateMetadata({
    params: Promise.resolve(paramsOf(page)),
    searchParams: Promise.resolve(query),
  });
}

/** The first page of the existence set for each (locale, destination) pair. */
async function onePagePerLocaleAndCountry(): Promise<ProductPageRecord[]> {
  const seen = new Set<string>();
  return (await listProductPages()).filter((page) => {
    const key = `${page.locale}|${page.countryIso}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function pageOf(
  locale: string,
  countryIso: string,
  sku: string,
): Promise<ProductPageRecord> {
  const page = (await listProductPages()).find(
    (candidate) =>
      candidate.locale === locale &&
      candidate.countryIso === countryIso &&
      candidate.sku === sku,
  );
  if (page === undefined) throw new Error(`${locale}/${countryIso}/${sku}`);
  return page;
}

/** Each case reads several product views; the sampled set takes a few seconds. */
const TIMEOUT_MS = 60_000;

describe(
  "AC-17: one self-referencing canonical per PDP",
  { timeout: TIMEOUT_MS },
  () => {
    it("is the page's own absolute, lowercase, parameter-free URL in every (locale, destination)", async () => {
      // One page per pair: the canonical is one code path over `view.path`, and the full set of
      // ~2 350 heads would take minutes.
      const pages = await onePagePerLocaleAndCountry();
      // Four locales × seven published destinations: no pair is skipped by an empty sample.
      expect(
        new Set(pages.map((page) => page.locale)).size,
      ).toBeGreaterThanOrEqual(4);
      expect(
        new Set(pages.map((page) => page.countryIso)).size,
      ).toBeGreaterThanOrEqual(7);

      for (const page of pages) {
        const canonical = (await bareHead(page)).alternates?.canonical;
        expect(canonical, page.path).toBe(`${ORIGIN}${page.path}`);
        expect(canonical, page.path).toBe(String(canonical).toLowerCase());
        expect(String(canonical), page.path).not.toMatch(/[?#]|\/$/u);
      }
    });

    it("stays the bare URL on every `?tier=` and `?date=` variant", async () => {
      const page = await pageOf("en", OPERATIONAL, SKU);
      for (const query of [
        { tier: "stems_15" },
        { date: "2026-12-10" },
        { tier: "stems_15", date: "2026-12-10", utm_source: "newsletter" },
      ]) {
        const head = await parameterisedHead(page, query);
        expect(head.alternates?.canonical, JSON.stringify(query)).toBe(
          `${ORIGIN}${page.path}`,
        );
      }
    });
  },
);

describe(
  "AC-17: Phase 0 announces no hreflang alternates",
  { timeout: TIMEOUT_MS },
  () => {
    it("prints no `languages` on any PDP, because every PDP is `noindex`", async () => {
      for (const page of await onePagePerLocaleAndCountry()) {
        const head = await bareHead(page);
        expect(head.robots, page.path).toBe("noindex,follow");
        expect(head.alternates?.languages, page.path).toBeUndefined();
      }
    });
  },
);

describe(
  "AC-17: the head cluster is the sitemap row's set",
  { timeout: TIMEOUT_MS },
  () => {
    it("prints exactly the sitemap row's alternates, with x-default → /en and no en-150", async () => {
      state.operational = OPERATIONAL;
      const en = await pageOf("en", OPERATIONAL, SKU);
      const enGb = await pageOf("en-gb", OPERATIONAL, SKU);
      const enUrl = `${ORIGIN}${en.path}`;
      const enGbUrl = `${ORIGIN}${enGb.path}`;

      for (const [locale, page] of [
        ["en", en],
        ["en-gb", enGb],
      ] as const) {
        const row = (await productSitemapEntries(locale, INDEXING)).find(
          (candidate) => candidate.loc === `${ORIGIN}${page.path}`,
        );
        const languages = (await bareHead(page)).alternates?.languages;
        expect(languages, locale).toEqual(
          hreflangLanguages(row?.alternates ?? []),
        );
        expect(languages, locale).toEqual({
          en: enUrl,
          "en-IE": enUrl,
          "en-NL": enUrl,
          "en-GB": enGbUrl,
          "x-default": enUrl,
        });
      }
    });

    it("names no alternate for an unreviewed locale, and the unreviewed page announces none", async () => {
      state.operational = OPERATIONAL;
      for (const locale of ["de", "pl"]) {
        const head = await bareHead(await pageOf(locale, OPERATIONAL, SKU));
        expect(head.robots, locale).toBe("noindex,follow");
        expect(head.alternates?.languages, locale).toBeUndefined();
      }
    });

    it("names no alternate for a locale in which the product has no slug", async () => {
      state.operational = OPERATIONAL;
      const en = await pageOf("en", OPERATIONAL, SKU);
      state.missingSlug = `${SKU}|en-gb`;
      const enUrl = `${ORIGIN}${en.path}`;
      expect((await bareHead(en)).alternates?.languages).toEqual({
        en: enUrl,
        "en-IE": enUrl,
        "en-NL": enUrl,
        "x-default": enUrl,
      });
    });

    it("prints none on a parameterised URL, which is in no sitemap", async () => {
      state.operational = OPERATIONAL;
      const page = await pageOf("en", OPERATIONAL, SKU);
      const head = await parameterisedHead(page, { tier: "stems_15" });
      expect(head.alternates?.languages).toBeUndefined();
    });

    it("passes `validate-hreflang` over every announced product cluster", async () => {
      state.operational = OPERATIONAL;
      const rows = [
        ...(await productSitemapEntries("en", INDEXING)),
        ...(await productSitemapEntries("en-gb", INDEXING)),
      ];
      expect(rows.length).toBeGreaterThan(0);
      const dir = mkdtempSync(join(tmpdir(), "fo-product-hreflang-"));
      try {
        const file = join(dir, "product-clusters.json");
        writeFileSync(
          file,
          JSON.stringify({
            pages: rows.map((row) => ({
              url: row.loc,
              alternates: row.alternates,
            })),
          }),
        );
        expect(validateHreflangFile(file, "product-clusters.json")).toEqual([]);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  },
);
