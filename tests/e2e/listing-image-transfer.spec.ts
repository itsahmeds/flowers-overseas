/**
 * A listing's first paint fetches its first screen of photographs and no more (spec 004 AC-24,
 * spec 008 AC-24 "initial image transfer is ≤204 800 B per page"; `lighthouserc.json`'s
 * `resource-summary:image:size`; TASK-650, sweep finding LH-4).
 *
 * CI's Lighthouse run measured 260 KB of images on `/en/poland/flowers` and `/en-gb/poland/flowers`:
 * 23 card photographs, 21 of them `loading="lazy"` and still fetched, because the browser's own
 * lazy distance there reaches about four phone screens down the grid. The grid's cards after the
 * first twelve now have a `content-visibility: auto` photograph box (`EAGER_PHOTO_CARDS` in
 * `src/modules/ui/shop/ListingGrid.tsx`, `DEFERRED_CARD_PHOTO_CLASS` in `ProductCard.tsx`; the
 * markup half is `tests/unit/product-card-deferred-photo.test.tsx`), so their photographs wait
 * until the box nears the viewport.
 *
 * Measured the way Lighthouse measures: its mobile screen (412 × 823 at 1.75), no scroll, every
 * image response counted by `content-type` whatever its origin. Scrolling is not part of first
 * paint, and `tests/e2e/media-budgets.spec.ts` keeps the whole-page cases.
 */
import { expect, test } from "@playwright/test";

/** Spec 004 AC-24, spec 006 §2.5, spec 008 AC-24: initial image transfer per page. */
const INITIAL_IMAGE_BUDGET_BYTES = 204_800;

/** `ListingGrid`'s `EAGER_PHOTO_CARDS`: the cards whose photographs load with the page. */
const EAGER_PHOTO_CARDS = 12;

/** The two listings LH-4 found over the budget. */
const LISTINGS = ["/en/poland/flowers", "/en-gb/poland/flowers"] as const;

// Lighthouse's mobile emulation in `lighthouserc.json` (`screenEmulation`).
test.use({
  viewport: { width: 412, height: 823 },
  deviceScaleFactor: 1.75,
  isMobile: true,
  hasTouch: true,
});

for (const path of LISTINGS) {
  test(`${path}: first paint fetches no more than 204 800 B of images`, async ({
    page,
  }) => {
    const byUrl = new Map<string, number>();
    page.on("response", (response) => {
      const type = response.headers()["content-type"] ?? "";
      if (!type.startsWith("image/")) return;
      void response
        .body()
        .then((body) => byUrl.set(response.url(), body.byteLength))
        .catch(() => {
          // A body the browser discarded was never decoded; there is nothing to count.
        });
    });

    const response = await page.goto(path, { waitUntil: "networkidle" });
    expect(response?.status(), path).toBe(200);

    // The page is showing photographs: a grid of placeholders would meet any budget.
    const cards = page.locator("[data-fo-listing-grid] picture img");
    expect(
      await cards.count(),
      `${path} renders card photographs`,
    ).toBeGreaterThan(12);

    let total = 0;
    for (const bytes of byUrl.values()) total += bytes;
    const breakdown = [...byUrl.entries()]
      .sort(([, left], [, right]) => right - left)
      .map(([url, bytes]) => `${url} ${String(bytes)} B`)
      .join("\n");
    expect(
      total,
      `${path}: ${String(total)} B of images in ${String(byUrl.size)} responses\n${breakdown}`,
    ).toBeLessThanOrEqual(INITIAL_IMAGE_BUDGET_BYTES);
  });

  test(`${path}: no photograph after the first twelve cards is requested before a scroll`, async ({
    page,
  }) => {
    const response = await page.goto(path, { waitUntil: "networkidle" });
    expect(response?.status(), path).toBe(200);

    const later = await page.evaluate((eager) => {
      const items = [
        ...document.querySelectorAll<HTMLElement>(
          "[data-fo-listing-grid] > li[data-fo-item]",
        ),
      ].filter((item) => Number(item.dataset["foItem"]) >= eager);
      // `currentSrc` stays "" on a lazy image whose fetch has not started, and reading it lays
      // nothing out.
      return {
        cards: items.length,
        requested: items
          .map((item) => item.querySelector("img")?.currentSrc ?? "")
          .filter((source) => source !== ""),
      };
    }, EAGER_PHOTO_CARDS);

    // The control: the page has cards after the twelfth, or the assertion below is empty.
    expect(later.cards, `${path} has more than twelve cards`).toBeGreaterThan(
      0,
    );
    expect(later.requested, path).toEqual([]);
  });
}
