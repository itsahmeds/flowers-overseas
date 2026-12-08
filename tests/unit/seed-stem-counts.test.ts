/**
 * QA-09 (`docs/audits/qa-2026-12-08.md`; TASK-534): catalogue copy names only stem counts on sale.
 * `copy/stem-count-offered` in `pnpm seed:check` (`seed/stem-counts.ts`). The tier data is the
 * source of truth; the copy follows it.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  checkSeedDataset,
  productsInCategory,
  readSeedTree,
} from "../../seed/check.ts";
import type { SeedCopy } from "../../seed/schema/copy.ts";
import {
  offeredStemCounts,
  stemCountProblems,
  stemCountsNamedIn,
} from "../../seed/stem-counts.ts";
import { CATEGORIES } from "../../src/config/catalogue/categories.data.ts";
import { PRODUCTS } from "../../src/config/catalogue/products.data.ts";
import { PRODUCT_TIER_GROUPS } from "../../src/config/catalogue/tiers.data.ts";

const repoRoot = resolve(import.meta.dirname, "../..");

const offered = offeredStemCounts({
  products: PRODUCTS,
  tierGroups: PRODUCT_TIER_GROUPS,
  categories: CATEGORIES,
  productsInCategory,
});

/** Amber Hour's `en` description as main carried it before TASK-534 (12/18/24 roses). */
const AMBER_HOUR_BEFORE =
  "Orange roses hand-tied with eucalyptus and a few sprigs of seasonal foliage, wrapped in kraft paper. Eighteen stems as standard, with twelve and twenty-four stem sizes on the same page. Warm rather than loud, so it reads as well for a birthday as for a thank you.";

function copyRow(overrides: Partial<SeedCopy>): SeedCopy {
  return {
    entity: "product",
    key: "FO-BQ-001",
    locale: "en",
    name: "Amber Hour",
    translationStatus: "human",
    reviewed: false,
    sourceHash: "0".repeat(64),
    ...overrides,
  } as SeedCopy;
}

function readCopyRows(locale: string, entity: string): readonly SeedCopy[] {
  const file = JSON.parse(
    readFileSync(
      resolve(repoRoot, `seed/data/copy/${locale}/${entity}.json`),
      "utf8",
    ),
  ) as { rows: SeedCopy[] };
  return file.rows;
}

describe("stemCountsNamedIn", () => {
  it("reads English number words, compounds included", () => {
    expect(
      stemCountsNamedIn(
        "Fifteen stems as standard, with eleven and twenty-one stem sizes.",
        "en",
      ),
    ).toEqual([15, 11, 21]);
  });

  it("reads German compounds without reading `acht` inside `achtzehn`", () => {
    expect(
      stemCountsNamedIn(
        "Achtzehn Stiele als Standard, dazu zwölf und vierundzwanzig.",
        "de",
      ),
    ).toEqual([18, 12, 24]);
  });

  it("reads Polish nominative and genitive compounds", () => {
    expect(
      stemCountsNamedIn(
        "Osiemnaście łodyg, od dwunastu do dwudziestu czterech łodyg.",
        "pl",
      ),
    ).toEqual([18, 12, 24]);
  });

  it("reads a digit beside a stem noun", () => {
    expect(stemCountsNamedIn("Now with 18 stems.", "en")).toEqual([18]);
  });

  it("ignores composition, dates and another language's homograph", () => {
    expect(
      stemCountsNamedIn(
        "Two shades, three or four heads to a stem, sent on 8 March or the twenty-third of April.",
        "en",
      ),
    ).toEqual([]);
    // Polish "ten" is "this", not 10.
    expect(stemCountsNamedIn("bo taki jest ten kwiat", "pl")).toEqual([]);
  });
});

describe("offeredStemCounts", () => {
  it("gives a product its own tiers", () => {
    expect(offered.get("product:FO-BQ-001")).toEqual([11, 15, 21]);
  });

  it("gives a hub the counts of every product it lists", () => {
    // Roses include Quiet Blush (FO-BQ-004) at 5/7/9 beside the 11/15/21 rose bouquets.
    expect(offered.get("category:roses")).toEqual([5, 7, 9, 11, 15, 21]);
  });

  it("does not check an entity sold by size, not by stem", () => {
    expect(offered.has("product:FO-AR-001")).toBe(false);
  });
});

describe("copy/stem-count-offered (QA-09)", () => {
  it("names each count the product is not sold in, field by field", () => {
    const problems = stemCountProblems(
      [copyRow({ descriptionMd: AMBER_HOUR_BEFORE })],
      offered,
    );
    expect(
      problems.map(({ field, named }) => `${field}:${String(named)}`),
    ).toEqual(["descriptionMd:18", "descriptionMd:12", "descriptionMd:24"]);
  });

  it("passes copy that names the tiers on sale", () => {
    expect(
      stemCountProblems(
        [
          copyRow({
            descriptionMd: AMBER_HOUR_BEFORE.replace("Eighteen", "Fifteen")
              .replace("twelve", "eleven")
              .replace("twenty-four", "twenty-one"),
          }),
        ],
        offered,
      ),
    ).toEqual([]);
  });

  it("holds for every committed copy row in every locale", () => {
    const rows = ["en", "en-gb", "de", "pl"].flatMap((locale) =>
      ["products", "categories", "occasions"].flatMap((entity) =>
        readCopyRows(locale, entity),
      ),
    );
    expect(rows.length).toBeGreaterThan(400);
    expect(stemCountProblems(rows, offered)).toEqual([]);
  });

  it("fails `seed:check` naming the file, key, locale and field", async () => {
    const path = "copy/en/products.json";
    const file = JSON.parse(
      readFileSync(resolve(repoRoot, "seed/data", path), "utf8"),
    ) as { rows: SeedCopy[] };
    const rows = file.rows.map((row) =>
      row.key === "FO-BQ-001"
        ? { ...row, seoDescription: "Eighteen orange roses with eucalyptus." }
        : row,
    );
    const tree = await readSeedTree(
      repoRoot,
      new Map([[path, { ...file, rows }]]),
    );
    const problems = checkSeedDataset(tree).filter(
      (problem) => problem.rule === "stem-count-offered",
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({
      family: "copy",
      file: "seed/data/copy/en/products.json",
      key: "product:FO-BQ-001 (en)",
    });
    expect(problems[0]?.message).toContain("`seoDescription` names 18 stems");
  }, 120_000);
});
