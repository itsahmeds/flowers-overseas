/**
 * axe over spec 008's whole matrix: six page types, populated and empty, in four locales and
 * `/ar-XB` (spec 008 **AC-26**, T-26; TASK-117).
 *
 * The per-type files (`country-shop`, `country-category`, `country-occasion`, `hubs`) audit Poland
 * in English and a few `de`/`pl` cells. This file takes **one page of each type in each locale**
 * from the committed existence set (`tests/fixtures/shop/listing-urls.json`), the same page under
 * `/ar-XB`, and the **empty state** a served page has: a category hub with no core product, which
 * renders no grid (spec 008 §14 A-orchestrator-2026-11-04a, AC-94; `/en/flowers/tulips`, named in
 * `tests/unit/catalog-empty-hubs.test.tsx`). The country empty state (no deliverable product) has
 * no URL on the corpus and is audited on `/dev/components` by `tests/a11y/dev-components.spec.ts`.
 *
 * Each cell first proves its state (cards present, or none), so a populated page cannot stand in
 * for an empty one. Zero serious or critical violations, with no exception list.
 *
 * Last, T-26's "keyboard-only sort and pagination traversal recorded": from the top of a shop root,
 * Tab alone reaches the sort control and a pagination link.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

import { atRest } from "../support/at-rest.ts";

interface ListingUrl {
  readonly pageType: string;
  readonly path: string;
}

const EXISTENCE_SET = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, "../fixtures/shop/listing-urls.json"),
    "utf8",
  ),
) as Readonly<Record<string, readonly ListingUrl[]>>;

const BLOCKING = new Set(["serious", "critical"]);

/** One page of each type in each locale, in the fixture's order. */
const POPULATED = Object.entries(EXISTENCE_SET).flatMap(([, pages]) => {
  const seen = new Set<string>();
  return pages.filter((page) => {
    if (seen.has(page.pageType)) return false;
    seen.add(page.pageType);
    return true;
  });
});

/** The same English pages under the right-to-left pseudo-locale. */
const PSEUDO = POPULATED.filter((page) => page.path.startsWith("/en/")).map(
  (page) => ({ ...page, path: page.path.replace(/^\/en\//u, "/ar-XB/") }),
);

/** The tulips category hub in every listing locale and `/ar-XB`: no core product, no grid. */
const EMPTY = [
  "/en/flowers/tulips",
  "/en-gb/flowers/tulips",
  "/de/blumen/tulpen",
  "/pl/kwiaty/tulipany",
  "/ar-XB/flowers/tulips",
] as const;

async function audit(
  page: Page,
): Promise<{ id: string; impact: string | null | undefined }[]> {
  await atRest(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((violation) => BLOCKING.has(violation.impact ?? ""))
    .map((violation) => ({ id: violation.id, impact: violation.impact }));
}

test("the matrix holds six types in each of the four locales", () => {
  expect(POPULATED).toHaveLength(24);
  expect(PSEUDO).toHaveLength(6);
});

for (const { pageType, path } of [...POPULATED, ...PSEUDO]) {
  test(`${pageType} ${path} (populated) has no serious or critical violations`, async ({
    page,
  }) => {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    if (pageType === "occasionsIndex") {
      await expect(
        page.locator("main a[data-fo-occasion]").first(),
      ).toBeVisible();
    } else {
      await expect(
        page.locator("main [data-fo-product-card]").first(),
      ).toBeVisible();
    }
    expect(await audit(page), path).toEqual([]);
  });
}

for (const path of EMPTY) {
  test(`categoryHub ${path} (empty) has no serious or critical violations`, async ({
    page,
  }) => {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator("main h1")).toHaveCount(1);
    await expect(page.locator("main [data-fo-product-card]")).toHaveCount(0);
    expect(await audit(page), path).toEqual([]);
  });
}

test("Tab alone reaches the sort control and a pagination link on a shop root", async ({
  page,
}) => {
  const [shopRoot] = POPULATED;
  const path = shopRoot?.path ?? "";
  await page.goto(path);
  const reached = { sort: false, pagination: false };
  for (
    let press = 0;
    press < 600 && !(reached.sort && reached.pagination);
    press += 1
  ) {
    await page.keyboard.press("Tab");
    const where = await page.evaluate(() => {
      const active = document.activeElement;
      if (active === null) return { sort: false, pagination: false };
      return {
        sort: active.closest("form[data-fo-sort-form]") !== null,
        pagination:
          active.tagName === "A" &&
          active.closest("nav[data-fo-pagination]") !== null,
      };
    });
    reached.sort ||= where.sort;
    reached.pagination ||= where.pagination;
  }
  expect(reached, path).toEqual({ sort: true, pagination: true });
});
