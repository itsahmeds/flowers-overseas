/**
 * The product page never scrolls sideways at 390 px, before or after its photographs load (TASK-541;
 * spec 004's layout, AC-43's "the page itself never scrolls sideways"; spec 042's gallery).
 *
 * Found by TASK-539: until the gallery's photographs arrived, the page scrolled to 752 px. An
 * unloaded `<img>` lays out its alt text, the phone strip's items cannot wrap, so the strip's
 * min-content width is the sum of every photograph's alt text; the page grid's implicit `auto`
 * column below `md` grew to it. A slow or failed image does the same to a buyer.
 *
 * Every locale, two products with more than one photograph, with every image request aborted
 * (the alt-text state) and with images allowed and settled. Red on `main` with images blocked.
 * The viewport is set per case, so the cases run in the desktop project only.
 */
import { type Page, expect, test } from "@playwright/test";

import { settleImages } from "../support/settle-images.ts";

const PRODUCTS = [
  "/en/poland/product/amber-hour",
  "/en-gb/poland/product/amber-hour",
  "/de/polen/produkt/amber-hour",
  "/pl/polska/produkt/amber-hour",
  "/en/poland/product/small-kindness",
  "/en-gb/poland/product/small-kindness",
  "/de/polen/produkt/small-kindness",
  "/pl/polska/produkt/small-kindness",
] as const;

test.beforeEach(async ({ isMobile, page }) => {
  test.skip(isMobile, "the viewport is set per case");
  await page.setViewportSize({ width: 390, height: 844 });
});

async function open(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  // The case is only meaningful where the strip holds more than one photograph.
  expect(
    await page.locator("[data-fo-gallery-image]").count(),
    `${path} photographs`,
  ).toBeGreaterThan(1);
}

async function scrollWidth(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth);
}

test("no product page scrolls sideways at 390 with its images blocked, in every locale", async ({
  page,
}) => {
  await page.route("**/*", (route) =>
    route.request().resourceType() === "image"
      ? route.abort()
      : route.continue(),
  );
  for (const path of PRODUCTS) {
    await open(page, path);
    // Every photograph is a broken image showing its alt text, the state under test.
    const loaded = await page
      .locator("[data-fo-gallery-image] img")
      .evaluateAll(
        (images) =>
          images.filter((image) => (image as HTMLImageElement).naturalWidth > 0)
            .length,
      );
    expect(loaded, `${path} loaded photographs`).toBe(0);
    expect
      .soft(await scrollWidth(page), `${path} scrollWidth`)
      .toBeLessThanOrEqual(390);
  }
});

test("no product page scrolls sideways at 390 once its images load, in every locale", async ({
  page,
}) => {
  for (const path of PRODUCTS) {
    await open(page, path);
    await settleImages(page, "[data-fo-pdp-gallery]");
    expect
      .soft(await scrollWidth(page), `${path} scrollWidth`)
      .toBeLessThanOrEqual(390);
  }
});
