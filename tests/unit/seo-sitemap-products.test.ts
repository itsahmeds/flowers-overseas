/**
 * Spec 009's product sitemap child, `/sitemaps/{locale}/products.xml`, as decisions (spec 009 §2,
 * **AC-19**; T-19's unit half; TASK-131).
 *
 *  1. **Phase 0 is empty.** No destination is operational, so every PDP is `noindex,follow`, the
 *     child has no row, the locale index does not list it and the document is a 404.
 *  2. **Membership is the bare URL's own verdict.** With Poland operational and its products
 *     indexable (the two reads mocked where the data enters, as in
 *     `catalog-product-view-wiring.test.ts`), the rows are exactly Poland's product pages in the
 *     existence set, and no other destination's.
 *  3. **The `xhtml:link` set names only indexable locales**, with `x-default → /en`.
 *  4. **`<lastmod>` is dated data**: the message catalogue and the price data (retail row in force,
 *     FX snapshot), never the clock.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

/** What the two mocked reads answer; Phase 0 (nothing operational) unless a case says otherwise. */
const state = { operational: undefined as string | undefined };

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
    // Phase 0 has no reviewed product copy; an operational destination's products are made
    // indexable here so membership has something to decide (the predicate stays spec 005's).
    isProductIndexable: async (
      ...args: Parameters<typeof actual.isProductIndexable>
    ) =>
      (args[2] === state.operational && args[1].startsWith("en")) ||
      (await actual.isProductIndexable(...args)),
  };
});

const { FX_SNAPSHOT_AS_OF } =
  await import("../../src/config/catalogue/fx.data.ts");
const { listProductPages, productDatedSources } =
  await import("../../src/modules/catalog/index.ts");
const { catalogueUpdatedAt } = await import("../../src/modules/i18n/index.ts");
const {
  CANONICAL_HOST,
  localeSitemapChildren,
  productSitemapEntries,
  sitemapChildDocument,
} = await import("../../src/modules/seo/index.ts");

type Deployment = Parameters<typeof productSitemapEntries>[1];

const ORIGIN = `https://${CANONICAL_HOST}`;
const INDEXING: Deployment = { environment: "production", siteUrl: ORIGIN };
const PREVIEW: Deployment = {
  environment: "preview",
  siteUrl: "https://fo-preview.up.railway.app",
};
const LOCALES = ["en", "en-gb", "de", "pl"] as const;
const OPERATIONAL = "PL";
const SKU = "FO-BQ-001";

/** The newest open-ended retail row of one product in Poland, read from the price file on disk. */
function newestRetailRow(sku: string): string {
  const parsed = JSON.parse(
    readFileSync(
      resolve(import.meta.dirname, "../../seed/data/prices/PL.json"),
      "utf8",
    ),
  ) as {
    rows: {
      sku: string;
      surchargeKind: string | null;
      activeFrom: string;
      activeTo: string | null;
    }[];
  };
  return (
    parsed.rows
      .filter(
        (row) =>
          row.sku === sku &&
          row.surchargeKind === null &&
          row.activeTo === null,
      )
      .map((row) => row.activeFrom)
      .sort()
      .at(-1) ?? ""
  );
}

const DAY_MS = 86_400_000;

function at(daysAfterSnapshot: number): void {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(
    new Date(`${FX_SNAPSHOT_AS_OF}T12:00:00Z`).getTime() +
      daysAfterSnapshot * DAY_MS,
  );
}

afterEach(() => {
  state.operational = undefined;
  vi.useRealTimers();
});

/** Each locale index builds every child; four locales on two deployments take a few seconds. */
const TREE_TIMEOUT_MS = 30_000;

describe(
  "Phase 0: products.xml is empty and absent (AC-19)",
  { timeout: TREE_TIMEOUT_MS },
  () => {
    it("announces no product row in any locale, on the indexing deployment or off it", async () => {
      // The existence set is not empty, so the silence below is the verdict's, not the data's.
      expect((await listProductPages("en")).length).toBeGreaterThan(0);
      for (const locale of LOCALES) {
        for (const deployment of [INDEXING, PREVIEW]) {
          expect(await productSitemapEntries(locale, deployment)).toEqual([]);
          expect(
            await sitemapChildDocument(locale, "products", deployment),
          ).toBeUndefined();
          expect(await localeSitemapChildren(locale, deployment)).not.toContain(
            `${ORIGIN}/sitemaps/${locale}/products.xml`,
          );
        }
      }
    });

    it("refuses an unknown or unrouted locale without throwing", async () => {
      expect(await productSitemapEntries("fr", INDEXING)).toEqual([]);
      expect(await productSitemapEntries("EN", INDEXING)).toEqual([]);
    });
  },
);

describe(
  "a destination going operational is a data flip (AC-19)",
  { timeout: TREE_TIMEOUT_MS },
  () => {
    it("lists exactly that destination's product pages, in existence-set order", async () => {
      state.operational = OPERATIONAL;
      const expected = (await listProductPages("en"))
        .filter((page) => page.countryIso === OPERATIONAL)
        .map((page) => `${ORIGIN}${page.path}`);
      expect(expected.length).toBeGreaterThan(0);

      const rows = await productSitemapEntries("en", INDEXING);
      expect(rows.map((row) => row.loc)).toEqual(expected);
    });

    it("prints only absolute, lowercase, parameter-free URLs with no trailing slash", async () => {
      state.operational = OPERATIONAL;
      for (const row of await productSitemapEntries("en-gb", INDEXING)) {
        expect(row.loc.startsWith(`${ORIGIN}/en-gb/`)).toBe(true);
        expect(row.loc).toBe(row.loc.toLowerCase());
        expect(row.loc).not.toContain("?");
        expect(row.loc.endsWith("/")).toBe(false);
      }
    });

    it("stays out of the preview deployment and the non-indexable locales", async () => {
      state.operational = OPERATIONAL;
      expect(await productSitemapEntries("en", PREVIEW)).toEqual([]);
      expect(await productSitemapEntries("de", INDEXING)).toEqual([]);
      expect(await productSitemapEntries("pl", INDEXING)).toEqual([]);
    });

    it("is listed in the locale index once it has rows, and serves a <urlset>", async () => {
      state.operational = OPERATIONAL;
      expect(await localeSitemapChildren("en", INDEXING)).toContain(
        `${ORIGIN}/sitemaps/en/products.xml`,
      );
      const document = await sitemapChildDocument("en", "products", INDEXING);
      expect(document).toContain("<urlset");
      expect(document).not.toContain("noindex");
    });
  },
);

describe("the hreflang set on a product row (AC-19 'full xhtml:link set')", () => {
  it("carries the English cluster with x-default → /en, and no noindex locale", async () => {
    state.operational = OPERATIONAL;
    const [row] = await productSitemapEntries("en", INDEXING);
    expect(row?.alternates.map((alternate) => alternate.hreflang)).toEqual([
      "en",
      "en-IE",
      "en-NL",
      "en-GB",
      "x-default",
    ]);
    expect(
      row?.alternates.find((alternate) => alternate.hreflang === "x-default")
        ?.href,
    ).toBe(row?.loc);
    // Reciprocity: the `en-gb` twin carries the same set.
    const twin = (await productSitemapEntries("en-gb", INDEXING)).find(
      (candidate) =>
        candidate.alternates.some((alternate) => alternate.href === row?.loc),
    );
    expect(twin?.alternates).toEqual(row?.alternates);
  });
});

describe("<lastmod>: dated data, never the clock (AC-19)", () => {
  it("dates a PDP's prices at the FX snapshot while the converted amount is shown", async () => {
    at(1);
    expect(FX_SNAPSHOT_AS_OF > newestRetailRow(SKU)).toBe(true);
    expect(
      await productDatedSources({
        locale: "en",
        countryIso: OPERATIONAL,
        sku: SKU,
      }),
    ).toEqual({ prices: FX_SNAPSHOT_AS_OF });
  });

  it("dates a PDP's prices at the retail row in force while the FX rate is stale", async () => {
    at(60);
    expect(
      await productDatedSources({
        locale: "en",
        countryIso: OPERATIONAL,
        sku: SKU,
      }),
    ).toEqual({ prices: newestRetailRow(SKU) });
  });

  it("prints the newer of the message catalogue and the price data on the row", async () => {
    at(1);
    state.operational = OPERATIONAL;
    const page = (await listProductPages("en")).find(
      (candidate) =>
        candidate.sku === SKU && candidate.countryIso === OPERATIONAL,
    );
    const row = (await productSitemapEntries("en", INDEXING)).find(
      (entry) => entry.loc === `${ORIGIN}${page?.path ?? "-"}`,
    );
    expect(row).toBeDefined();
    const expected = [catalogueUpdatedAt("en"), FX_SNAPSHOT_AS_OF]
      .filter((value): value is string => value !== undefined)
      .sort()
      .at(-1);
    expect(row?.lastmod).toBe(expected);
  });
});
