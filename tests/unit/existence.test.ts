/**
 * The existence manifest and "the database AND the manifest" (spec 012b §2.3, AC-5, AC-6;
 * TASK-295, TASK-296): `src/lib/existence.ts` (hash, public paths, the manifest, the running
 * manifest's seam) and `src/modules/catalog/existence.ts` (the publish diff), then the grids'
 * half: a product whose page the running build did not emit is in no listing grid, no search
 * result and no product page set until a publish, and without a manifest nothing changes.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  emittedRoutePaths,
  readDataAsOf,
} from "../../scripts/existence-manifest";
import { loadExistenceManifest } from "../../src/lib/existence-load";

import {
  ExistenceManifestSchema,
  databaseOnly,
  existenceHashOf,
  existenceManifestOf,
  manifestAdmits,
  manifestInForce,
  publicPathOf,
  resetExistenceManifest,
  installExistenceManifest,
} from "../../src/lib/existence";
import {
  listingExists,
  listingPages,
  listingView,
  listProductPages,
  productPageAdmitted,
  productPageExists,
} from "../../src/modules/catalog";
import {
  diffAgainst,
  isStructuralPath,
} from "../../src/modules/catalog/existence";
import { corridorPageExists, listCorridorPages } from "../../src/modules/geo";
import { localePath } from "../../src/modules/i18n";
import { catalogSearchSource } from "../../src/modules/search/source";

/**
 * The driver `readDataAsOf` connects with, replaced by a recorder (TASK-647): no unit test opens a
 * socket. `connected` lists every URL a connection was opened for, `ended` counts the closes, and
 * `fail` makes the query reject the way an unreachable database does.
 */
const driver = vi.hoisted(() => ({
  connected: [] as string[],
  ended: 0,
  fail: null as Error | null,
  now: "2026-12-11T08:00:00.000000Z",
}));

vi.mock("postgres", () => ({
  default: (url: string) => {
    driver.connected.push(url);
    const sql = () =>
      driver.fail === null
        ? Promise.resolve([{ now: driver.now }])
        : Promise.reject(driver.fail);
    return Object.assign(sql, {
      end: () => {
        driver.ended += 1;
        return Promise.resolve();
      },
    });
  },
}));

/** Two corridor pages, spelled by the one builder (`/en/send-flowers-to/poland`, …). */
const CORRIDOR_EN = localePath("en", "destinations", "poland");
const CORRIDOR_DE = localePath("de", "destinations", "polen");

afterEach(() => {
  resetExistenceManifest();
});

/** A manifest of exactly `urls`, as the build writes it. */
function manifestOf(urls: readonly string[]) {
  return existenceManifestOf(urls, "2026-11-02T10:00:00.000000Z");
}

describe("existenceHashOf", () => {
  it("is the SHA-256 of the sorted, de-duplicated paths joined by newlines", () => {
    // printf '/a\n/b' | shasum -a 256
    const expected =
      "920e1136383360910a2165ba206599598de8a189ac35cf7666aaedb717000e76";
    expect(existenceHashOf(["/b", "/a"])).toBe(expected);
    expect(existenceHashOf(["/a", "/b", "/a"])).toBe(expected);
  });

  it("of no URL is the SHA-256 of the empty string", () => {
    expect(existenceHashOf([])).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });
});

describe("publicPathOf", () => {
  it("keeps a page of the [locale] tree as it is", () => {
    expect(publicPathOf("/en/destinations/poland")).toBe(
      "/en/destinations/poland",
    );
    expect(publicPathOf("/de")).toBe("/de");
  });

  it("maps the internal product route back to the product's public address", () => {
    expect(publicPathOf("/en/-product/poland/product/amber-hour")).toBe(
      "/en/poland/product/amber-hour",
    );
  });

  it("drops an internal product route of the wrong depth", () => {
    expect(publicPathOf("/en/-product/poland/product")).toBeUndefined();
    expect(
      publicPathOf("/en/-product/poland/product/amber-hour/extra"),
    ).toBeUndefined();
  });

  it("QA-28: maps the internal reviews route back to each locale's reviews page", () => {
    expect(publicPathOf("/en/-reviews")).toBe("/en/reviews");
    expect(publicPathOf("/en-gb/-reviews")).toBe("/en-gb/reviews");
    expect(publicPathOf("/de/-reviews")).toBe("/de/bewertungen");
    expect(publicPathOf("/pl/-reviews")).toBe("/pl/opinie");
    expect(publicPathOf("/en/-reviews/first")).toBeUndefined();
  });

  it("drops a path outside the [locale] tree and a rewrite target", () => {
    expect(publicPathOf("/api/health")).toBeUndefined();
    expect(publicPathOf("/xx/destinations")).toBeUndefined();
    expect(publicPathOf("/")).toBeUndefined();
    expect(publicPathOf("/en/_tier/amber")).toBeUndefined();
    expect(publicPathOf("/en/poland/%5Fdate")).toBeUndefined();
  });
});

/**
 * TASK-615 (CF-1): `scripts/build.ts` writes the manifest from its own process, which has no env
 * file loaded, while `next build` loads `.env.local` and prerenders the pseudo-locales when
 * `ENABLE_PSEUDO_LOCALES` is on there. The writer must keep every locale the build routed, or the
 * running manifest refuses `/ar-XB/poland/flowers` and its `?page=2` answers 404.
 */
describe("the manifest writer with the flag unset in its own process (TASK-615)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function writerModule() {
    vi.stubEnv("ENABLE_PSEUDO_LOCALES", "");
    vi.resetModules();
    return import("../../src/lib/existence");
  }

  it("keeps the pseudo-locale listing path next build emitted", async () => {
    const writer = await writerModule();
    const manifest = writer.existenceManifestOf(
      ["/ar-XB/poland/flowers", "/en/poland/flowers"],
      null,
    );
    expect(manifest.urls).toContain("/ar-XB/poland/flowers");
  });

  it("maps the pseudo-locale's internal reviews route to its public page", async () => {
    const writer = await writerModule();
    expect(writer.publicPathOf("/en-XA/-reviews")).toBe("/en-XA/reviews");
  });
});

describe("readDataAsOf, the build's data-as-of stamp (spec 012b AC-38; spec 040 AC-8, TASK-647)", () => {
  beforeEach(() => {
    driver.connected = [];
    driver.ended = 0;
    driver.fail = null;
  });

  /** The CI \`container\` job's build login: a sentinel on a host that can never resolve. */
  const CI_SENTINEL =
    "postgres://app_build:fo-ci-sentinel-48660511371@db.invalid:5432/fo";

  it("answers null and opens no connection for the container job's .invalid placeholder", async () => {
    await expect(readDataAsOf(CI_SENTINEL)).resolves.toBeNull();
    expect(driver.connected).toEqual([]);
  });

  it("treats every spelling of a .invalid host as the placeholder (RFC 6761 §6.4)", async () => {
    for (const url of [
      "postgresql://app_build:x@DB.INVALID:5432/fo",
      "postgres://app_build:x@invalid/fo",
      "postgres://app_build:x@db.invalid./fo",
    ]) {
      await expect(readDataAsOf(url)).resolves.toBeNull();
    }
    expect(driver.connected).toEqual([]);
  });

  it("reads the database's now() through a real build login, as staging and production do", async () => {
    const url =
      "postgres://app_build:pw@ep-x.eu-central-1.aws.neon.tech:5432/fo";
    await expect(readDataAsOf(url)).resolves.toBe(driver.now);
    expect(driver.connected).toEqual([url]);
    expect(driver.ended).toBe(1);
  });

  it("still connects for a host that only contains 'invalid' without ending in it", async () => {
    for (const url of [
      "postgres://u:p@invalid.example.com/fo",
      "postgres://u:p@db.invalid.neon.tech/fo",
      "postgres://u:p@dbinvalid/fo",
    ]) {
      await expect(readDataAsOf(url)).resolves.toBe(driver.now);
    }
    expect(driver.connected).toHaveLength(3);
  });

  it("fails the build when a real build login's database is unreachable (no silent null)", async () => {
    driver.fail = new Error(
      "getaddrinfo ENOTFOUND ep-x.eu-central-1.aws.neon.tech",
    );
    await expect(
      readDataAsOf(
        "postgres://app_build:pw@ep-x.eu-central-1.aws.neon.tech/fo",
      ),
    ).rejects.toThrow("ENOTFOUND");
    expect(driver.ended).toBe(1);
  });

  it("answers null without a build login", async () => {
    await expect(readDataAsOf(undefined)).resolves.toBeNull();
    await expect(readDataAsOf("")).resolves.toBeNull();
    expect(driver.connected).toEqual([]);
  });
});

describe("emittedRoutePaths (QA-28)", () => {
  /** The statuses a build stored in its `.meta` files: none for a page, 404 for `notFound()`. */
  const STATUS: Record<string, number> = {
    "/en/blumen-fuer-firmen/gesendet": 404,
    "/de/blumen-fuer-firmen/gesendet": 404,
    "/en/poland/flower-subscription": 404,
  };
  const statusOf = (path: string): number | undefined => STATUS[path];

  it("keeps the routes prerendered as pages and drops the ones prerendered as a 404", () => {
    expect(
      emittedRoutePaths(
        {
          routes: {
            "/en/corporate-flowers/sent": {},
            "/en/blumen-fuer-firmen/gesendet": {},
            "/de/blumen-fuer-firmen/gesendet": {},
            "/en/poland/flower-subscription": {},
            "/en": {},
          },
        },
        statusOf,
      ),
    ).toEqual(["/en/corporate-flowers/sent", "/en"]);
  });

  it("reads a manifest with no routes as none, and refuses one that is not a manifest", () => {
    expect(emittedRoutePaths({}, statusOf)).toEqual([]);
    expect(() => emittedRoutePaths({ routes: [] }, statusOf)).toThrow();
  });
});

describe("existenceManifestOf and its schema", () => {
  it("is the sorted, unique public paths, with dataAsOf and the hash of exactly that list", () => {
    const manifest = existenceManifestOf(
      [
        "/en/-product/poland/product/amber-hour",
        "/en/destinations/poland",
        "/api/health",
        "/en/destinations/poland",
      ],
      "2026-11-02T10:00:00.000000Z",
    );
    expect(manifest).toStrictEqual({
      version: 1,
      urls: ["/en/destinations/poland", "/en/poland/product/amber-hour"],
      dataAsOf: "2026-11-02T10:00:00.000000Z",
      existenceHash: existenceHashOf([
        "/en/destinations/poland",
        "/en/poland/product/amber-hour",
      ]),
    });
    expect(ExistenceManifestSchema.safeParse(manifest).success).toBe(true);
  });

  it("refuses a manifest whose hash is not its URL list's, and an unknown key", () => {
    const manifest = manifestOf(["/en/destinations/poland"]);
    expect(
      ExistenceManifestSchema.safeParse({
        ...manifest,
        urls: ["/en/destinations/germany"],
      }).success,
    ).toBe(false);
    expect(
      ExistenceManifestSchema.safeParse({ ...manifest, extra: true }).success,
    ).toBe(false);
  });

  it("accepts a build without a database (dataAsOf null)", () => {
    expect(
      ExistenceManifestSchema.safeParse(existenceManifestOf(["/en"], null))
        .success,
    ).toBe(true);
  });
});

describe("the boot's load of the manifest (instrumentation.ts)", () => {
  function serverDir(body?: string): string {
    const dir = mkdtempSync(join(tmpdir(), "fo-existence-"));
    if (body !== undefined) {
      mkdirSync(join(dir, ".next"));
      writeFileSync(join(dir, ".next", "existence-manifest.json"), body);
    }
    return dir;
  }

  it("puts the build's manifest in place, so the render path reads memory", () => {
    const manifest = manifestOf(["/en/destinations/poland"]);
    const dir = serverDir(JSON.stringify(manifest));
    try {
      expect(loadExistenceManifest(dir)).toEqual(manifest);
      expect(manifestInForce()).toBe(true);
      expect(manifestAdmits("/en/destinations/germany")).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("with no file (a laptop, next dev) leaves no manifest, which admits everything", () => {
    const dir = serverDir();
    try {
      expect(loadExistenceManifest(dir)).toBeNull();
      expect(manifestInForce()).toBe(false);
      expect(manifestAdmits("/en/destinations/germany")).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a manifest whose hash is not its URL list's", () => {
    const manifest = manifestOf(["/en/destinations/poland"]);
    const dir = serverDir(
      JSON.stringify({ ...manifest, urls: ["/en/destinations/germany"] }),
    );
    try {
      expect(() => loadExistenceManifest(dir)).toThrow();
      expect(manifestInForce()).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the running manifest", () => {
  it("without one, admits every path and is not in force", () => {
    installExistenceManifest(null);
    expect(manifestInForce()).toBe(false);
    expect(manifestAdmits("/en/anything/at/all")).toBe(true);
  });

  it("with one, admits exactly its URLs", () => {
    installExistenceManifest(manifestOf(["/en/destinations/poland"]));
    expect(manifestInForce()).toBe(true);
    expect(manifestAdmits("/en/destinations/poland")).toBe(true);
    expect(manifestAdmits("/en/destinations/germany")).toBe(false);
  });

  it("inside databaseOnly(), admits everything and is not in force, for that context only", async () => {
    installExistenceManifest(manifestOf(["/en/destinations/poland"]));
    const inside = await databaseOnly(() =>
      Promise.resolve([
        manifestInForce(),
        manifestAdmits("/en/destinations/germany"),
      ]),
    );
    expect(inside).toStrictEqual([false, true]);
    expect(manifestAdmits("/en/destinations/germany")).toBe(false);
  });
});

describe("isStructuralPath", () => {
  it("is true for a corridor page, a listing and a product page, false for the rest", () => {
    expect(isStructuralPath(CORRIDOR_EN)).toBe(true);
    expect(isStructuralPath(localePath("en", "shopCategory", "roses"))).toBe(
      true,
    );
    expect(isStructuralPath("/en/poland/product/amber-hour")).toBe(true);
    expect(isStructuralPath("/en")).toBe(false);
    expect(isStructuralPath(localePath("en", "destinations"))).toBe(false);
    expect(isStructuralPath("/api/health")).toBe(false);
  });
});

describe("diffAgainst (AC-6's list)", () => {
  const running = [
    CORRIDOR_DE,
    "/en",
    CORRIDOR_EN,
    "/en/poland/product/amber-hour",
  ].sort();

  it("removes a corridor page the database dropped", () => {
    const diff = diffAgainst(
      { urls: running },
      new Set([CORRIDOR_EN, "/en/poland/product/amber-hour"]),
    );
    expect(diff.removed).toStrictEqual([CORRIDOR_DE]);
    expect(diff.byLocale.map((row) => row.locale)).toStrictEqual(["de"]);
  });

  it("adds what the database has and the build lacks, removes only structural URLs the database dropped", () => {
    const next = new Set([
      CORRIDOR_DE,
      CORRIDOR_EN,
      "/en/poland/product/new-bouquet",
    ]);
    const diff = diffAgainst({ urls: running }, next);
    expect(diff.added).toStrictEqual(["/en/poland/product/new-bouquet"]);
    // `/en` is code, not data: absent from `next`, it is never removed.
    expect(diff.removed).toStrictEqual(["/en/poland/product/amber-hour"]);
    expect(diff.byLocale).toStrictEqual([
      {
        locale: "en",
        added: ["/en/poland/product/new-bouquet"],
        removed: ["/en/poland/product/amber-hour"],
      },
    ]);
    expect(diff.expectedHash).toBe(
      existenceHashOf([
        CORRIDOR_DE,
        "/en",
        CORRIDOR_EN,
        "/en/poland/product/new-bouquet",
      ]),
    );
  });

  it("is empty, with the running hash, when the database agrees with the build", () => {
    const diff = diffAgainst(
      { urls: running },
      new Set(running.filter((url) => url !== "/en")),
    );
    expect(diff.added).toStrictEqual([]);
    expect(diff.removed).toStrictEqual([]);
    expect(diff.byLocale).toStrictEqual([]);
    expect(diff.expectedHash).toBe(existenceHashOf(running));
  });
});

describe("AC-5, the grids' half: a product the build did not emit is in no grid", () => {
  const LOCALE = "en-gb";

  async function shopRoot() {
    const view = await listingView(
      { locale: LOCALE, pageType: "countryShopRoot", country: "poland" },
      { page: 1 },
    );
    if (view === undefined) throw new Error("no Poland shop root in en-gb");
    return view;
  }

  /** Every URL the build would emit for products and listings, minus `without`. */
  async function builtWithout(without: string): Promise<string[]> {
    const products = (await listProductPages()).map((page) => page.path);
    const listings = (await listingPages()).map((page) => page.path);
    expect(products).toContain(without);
    return [...products, ...listings].filter((url) => url !== without);
  }

  it("without a manifest, the first card's product is listed and admitted", async () => {
    const first = (await shopRoot()).items[0]?.productId;
    expect(first).toBeDefined();
    expect(productPageAdmitted(first ?? "", "PL", LOCALE)).toBe(true);
  });

  it("with a manifest that lacks its Poland page in en-gb, it leaves the grid, search and the product set", async () => {
    const before = await shopRoot();
    const sku = before.items[0]?.productId ?? "";
    const record = (await listProductPages(LOCALE)).find(
      (page) => page.sku === sku && page.countryIso === "PL",
    );
    if (record === undefined) throw new Error(`no en-gb PL page for ${sku}`);

    installExistenceManifest(manifestOf(await builtWithout(record.path)));

    expect(productPageAdmitted(sku, "PL", LOCALE)).toBe(false);
    const after = await shopRoot();
    expect(after.items.map((item) => item.productId)).not.toContain(sku);
    expect(
      (await listProductPages(LOCALE)).map((page) => page.path),
    ).not.toContain(record.path);
    expect(
      await productPageExists({ sku, countryIso: "PL", locale: LOCALE }),
    ).toBe(false);
    const results = await catalogSearchSource().products(LOCALE, "PL");
    expect(results.map((product) => product.sku)).not.toContain(sku);
    // Every other product of the first page stays.
    expect(after.items.map((item) => item.productId)).toEqual(
      expect.arrayContaining(
        before.items.slice(1).map((item) => item.productId),
      ),
    );
  });

  it("with the database-only scope, the same product is listed again (the next build's view)", async () => {
    const sku = (await shopRoot()).items[0]?.productId ?? "";
    const record = (await listProductPages(LOCALE)).find(
      (page) => page.sku === sku && page.countryIso === "PL",
    );
    if (record === undefined) throw new Error(`no en-gb PL page for ${sku}`);
    installExistenceManifest(manifestOf(await builtWithout(record.path)));
    const inside = await databaseOnly(async () =>
      (await shopRoot()).items.map((item) => item.productId),
    );
    expect(inside).toContain(sku);
  });
});

describe("AC-5, the resolver's half: a listing or corridor page the build did not emit does not exist", () => {
  it("the Poland shop root in en-gb exists without a manifest and not with one that lacks it", async () => {
    const identity = {
      pageType: "countryShopRoot",
      locale: "en-gb",
      countryIso: "PL",
    } as const;
    expect(await listingExists(identity)).toBe(true);
    const root = (await listingPages()).find(
      (page) =>
        page.locale === "en-gb" &&
        page.pageType === "countryShopRoot" &&
        page.countryIso === "PL",
    );
    if (root === undefined) throw new Error("no en-gb PL shop root");
    const others = (await listingPages())
      .map((page) => page.path)
      .filter((path) => path !== root.path);
    installExistenceManifest(manifestOf(others));
    expect(await listingExists(identity)).toBe(false);
    installExistenceManifest(manifestOf([...others, root.path]));
    expect(await listingExists(identity)).toBe(true);
  });

  it("a corridor page exists only while the running manifest has its URL", () => {
    const page = listCorridorPages()[0];
    if (page === undefined) throw new Error("no corridor page");
    const path = localePath(page.locale, "destinations", page.slug);
    expect(corridorPageExists(page.iso2, page.locale)).toBe(true);
    installExistenceManifest(manifestOf(["/en"]));
    expect(corridorPageExists(page.iso2, page.locale)).toBe(false);
    installExistenceManifest(manifestOf(["/en", path]));
    expect(corridorPageExists(page.iso2, page.locale)).toBe(true);
  });
});
