/**
 * **T-29 / AC-28** (spec 008 §9 L298, §10 L332, §2 "Docs", §7, §8; TASK-118): the shop pages'
 * documents are current.
 *
 *  - `docs/runbooks/shop-pages.md` exists, is indexed, covers the four things §2 names, and its
 *    numbers and its step-summary table are the code's own (the floor, the page size, the columns
 *    `existenceSummaryMarkdown()` prints);
 *  - `docs/architecture.md` §2 names the listing route files and §3 the module surfaces, and every
 *    path it names exists;
 *  - `docs/compliance/ropa.md` records the "no new processing" note;
 *  - spec 005 §14 and spec 006 §14 record the two amendment requests of spec 008 §5.1, and what
 *    each record names exists (the three slug functions on the barrel, the rule ids in
 *    `seed/check.ts`);
 *  - the glossary's shop-pages sections name real message keys and quote the shipped `de` and
 *    `pl` values.
 *
 * `pnpm codebase:map --check`, `pnpm i18n:check` and `pnpm specs:index --check` are run as their
 * own gates (CI's spine), not re-run from here.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  existenceSummaryMarkdown,
  hasSlug,
  resolveSlug,
  slugFor,
} from "../../src/modules/catalog";
// Internal on purpose (the barrel keeps the two numbers off its surface); read where they live.
import {
  LISTING_PAGE_SIZE,
  PRODUCT_COUNT_FLOOR,
} from "../../src/modules/catalog/listing.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const read = (path: string): string =>
  readFileSync(resolve(ROOT, path), "utf8");

/** The text from `heading` up to the next heading of the same level. */
function section(text: string, heading: string): string {
  const start = text.indexOf(heading);
  expect(start, `missing heading: ${heading}`).toBeGreaterThan(-1);
  const level = /^#+/u.exec(heading)?.[0] ?? "##";
  const end = text.indexOf(`\n${level} `, start + heading.length);
  return text.slice(start, end === -1 ? undefined : end);
}

/** The cells of a Markdown table's first column, header and divider excluded. */
function firstColumn(table: string): string[] {
  return table
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| ---"))
    .slice(1)
    .map((line) => (line.split("|")[1] ?? "").trim());
}

/** A message value by dotted key, or `undefined`. */
function message(locale: string, key: string): unknown {
  let node: unknown = JSON.parse(read(`messages/${locale}.json`));
  for (const part of key.split(".")) {
    node =
      typeof node === "object" && node !== null
        ? (node as Record<string, unknown>)[part]
        : undefined;
  }
  return node;
}

describe("T-29 / AC-28: docs/runbooks/shop-pages.md", () => {
  const runbook = read("docs/runbooks/shop-pages.md");

  it("is listed in the runbook index", () => {
    expect(read("docs/runbooks/README.md")).toContain(
      "| [shop-pages](shop-pages.md) |",
    );
  });

  it("covers what spec 008 §2 names, and the checks §8 and §11 record in it", () => {
    const headings = runbook
      .split("\n")
      .filter((line) => line.startsWith("## "));
    expect(headings).toEqual([
      "## 1. How a category becomes a page",
      "## 2. How a country's shop goes live",
      "## 3. Reading an existence-rule failure",
      "## 4. The counts in the CI step summary",
      "## 5. Sort, pages and parameters",
      "## 6. Owed before a country goes live",
      "## 7. Pitfalls",
      "## 8. Related",
    ]);
    const owed = section(runbook, "## 6. Owed before a country goes live");
    expect(owed).toContain("VoiceOver pass on the country shop root");
    expect(owed).toContain("`/seo-audit` run over the listing set");
  });

  it("states the floor and the page size the code uses", () => {
    expect(PRODUCT_COUNT_FLOOR).toBe(6);
    expect(LISTING_PAGE_SIZE).toBe(24);
    const becomes = section(runbook, "## 1. How a category becomes a page");
    expect(becomes).toContain(
      `at least **${String(PRODUCT_COUNT_FLOOR)}** products`,
    );
    expect(section(runbook, "## 5. Sort, pages and parameters")).toContain(
      `${String(LISTING_PAGE_SIZE)} products per page`,
    );
  });

  it("explains every column of the step summary the build prints, and no other", () => {
    const header = existenceSummaryMarkdown([])
      .split("\n")
      .find((line) => line.startsWith("| Locale |"));
    const printed = (header ?? "")
      .split("|")
      .map((cell) => cell.trim())
      .filter((cell) => cell !== "" && cell !== "Locale");
    expect(printed).toHaveLength(8);

    const explained = firstColumn(
      section(runbook, "## 4. The counts in the CI step summary"),
    ).flatMap((cell) => cell.split(" / "));
    expect(explained).toEqual(printed);
  });

  it("carries the APFS casing warning parked by TASK-110/111", () => {
    const pitfalls = section(runbook, "## 7. Pitfalls");
    expect(pitfalls).toContain(
      "Never curl a mis-cased URL against a local `pnpm start`",
    );
    expect(pitfalls).toContain("`.next/server/app/`");
  });
});

describe("T-29 / AC-28: docs/architecture.md lists the listing routes and module surfaces", () => {
  const architecture = read("docs/architecture.md");

  it("§2 names each listing route file, and each exists", () => {
    const layout = section(architecture, "## 2. Repository layout");
    for (const route of [
      "src/app/[locale]/[segment]/page.tsx",
      "src/app/[locale]/[segment]/[child]/page.tsx",
      "src/app/[locale]/[segment]/[child]/[grandchild]/page.tsx",
      "src/app/[locale]/%5Fquery/[segment]/[child]/page.tsx",
      "src/app/[locale]/country-shop-root.tsx",
      "src/app/[locale]/country-listing.tsx",
    ]) {
      expect(layout, route).toContain(`\`${route}\``);
      expect(existsSync(resolve(ROOT, route)), route).toBe(true);
    }
    expect(layout).toContain("**occasions index** (`OccasionsIndexPage`");
    expect(layout).toContain("**country category**");
    expect(layout).toContain("**parameter routes**");
  });

  it("§3 names the module surfaces, and each file exists", () => {
    const listing = section(architecture, "### The listing pages (spec 008)");
    for (const file of [
      "listing.ts",
      "slugs.ts",
      "routes.ts",
      "params.ts",
      "listingSchema.ts",
    ]) {
      expect(listing, file).toContain(`\`${file}\``);
      expect(existsSync(resolve(ROOT, "src/modules/catalog", file))).toBe(true);
    }
    for (const page of [
      "CountryShopRootPage",
      "CountryCategoryPage",
      "CountryOccasionPage",
      "CategoryHubPage",
      "OccasionHubPage",
      "OccasionsIndexPage",
    ]) {
      expect(listing, page).toContain(`\`${page}\``);
      expect(
        existsSync(resolve(ROOT, `src/modules/catalog/ui/${page}.tsx`)),
      ).toBe(true);
    }
    for (const component of [
      "ProductCard",
      "ListingGrid",
      "ListingToolbar",
      "Pagination",
      "ListingEmpty",
      "FromPriceChip",
      "CategoryChipRow",
    ]) {
      expect(listing, component).toContain(`\`${component}\``);
      expect(
        existsSync(resolve(ROOT, `src/modules/ui/shop/${component}.tsx`)),
      ).toBe(true);
    }
  });
});

describe("T-29 / AC-28: the RoPA records spec 008's absence of processing", () => {
  it("has the note, and it adds no row", () => {
    const ropa = read("docs/compliance/ropa.md");
    const note = ropa
      .split("\n")
      .find((line) => line.startsWith("**Spec 008 ("));
    expect(note).toBeDefined();
    expect(note).toContain("no new processing.**");
    expect(note).toContain("Spec 008 adds no row.");
  });
});

describe("T-29 / AC-28: spec 008 §5.1's two amendment requests are recorded", () => {
  it("spec 005 §14 A8 records slugs.ts, and its three functions are on the barrel", () => {
    const amendments = section(
      read("specs/005-catalogue-pricing-module.md"),
      "## 14. Amendments",
    );
    const record = section(amendments, "**A8 — `src/modules/catalog/slugs.ts`");
    expect(record).toContain("spec 008 §5.1 amendment request 1");
    for (const name of ["slugFor", "resolveSlug", "hasSlug"]) {
      expect(record, name).toContain(`\`${name}(`);
    }
    expect(slugFor("category", "roses", "de")).toBe("rosen");
    expect(resolveSlug("de", "category", "rosen")).toBe("roses");
    expect(hasSlug("category", "roses", "pl")).toBe(true);
  });

  it("spec 006 §14 A12 records the seed:check rules, and each rule id is in seed/check.ts", () => {
    const amendments = section(
      read("specs/006-seed-catalogue-import-imagery-pipeline.md"),
      "## 14. Amendments",
    );
    const record = section(amendments, "**A12 — `seed:check` gains spec 008");
    expect(record).toContain("spec 008 §5.1 amendment request 2");
    const check = read("seed/check.ts");
    const rules = [
      "slug-missing",
      "intro-word-range",
      "intro-distinct",
      "intro-banned-word",
      "intro-price-literal",
    ];
    for (const rule of rules) {
      expect(record, rule).toContain(`\`${rule}\``);
      expect(check, rule).toContain(`"${rule}"`);
    }
  });
});

describe("T-29 / AC-28: the glossary carries the shop pages' vocabulary (spec 008 §7)", () => {
  it("en §9 names message keys that exist", () => {
    const shop = section(
      read("content/i18n/glossary.en.md"),
      "## 9. Shop pages (spec 008)",
    );
    const keys = [...shop.matchAll(/\(`([a-zA-Z.]+)`\)/gu)].map(
      ([, key]) => key ?? "",
    );
    expect(keys.length).toBeGreaterThanOrEqual(5);
    for (const key of keys.filter((one) => !one.endsWith("."))) {
      expect(typeof message("en", key), key).toBe("string");
    }
  });

  it.each([
    ["de", "## 5. Shop pages (spec 008)"],
    ["pl", "## 6. Shop pages (spec 008)"],
  ])("%s quotes the shipped words", (locale, heading) => {
    const shop = section(read(`content/i18n/glossary.${locale}.md`), heading);
    for (const key of [
      "shop.sort.default",
      "catalog.price.inclusive",
      "catalog.price.from",
      "shop.price.choose",
      "destinations.state.guideNotDelivering",
    ]) {
      const value = message(locale, key);
      expect(typeof value, key).toBe("string");
      expect(shop, `${locale} ${key}`).toContain(`**${String(value)}**`);
    }
  });
});
