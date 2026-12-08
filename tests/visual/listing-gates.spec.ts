/**
 * The listing baselines the per-type files did not take (spec 008 AC-26, T-27; TASK-117): the
 * occasions index, the sixth page type, at both artboard widths, and the empty state a served page
 * has, a category hub with no core product (spec 008 §14 A-orchestrator-2026-11-04a, AC-94), at
 * both widths. The `/ar-XB` shop root is in `pseudo-rtl.spec.ts`, the one RTL project.
 *
 * `main` only, header unstuck, the rows and cards computed from today's date out of the layout
 * (`./dated-blocks.css`), photographs settled: the same rules as `country-shop.spec.ts`.
 */
import { fileURLToPath } from "node:url";

import { type BrowserContext, expect, test } from "@playwright/test";

import { settleImages } from "../support/settle-images.ts";

/** A recorded refusal, so the consent banner is not in the photograph (`country-shop.spec.ts`). */
async function recordConsentRefusal(
  context: BrowserContext,
  baseURL: string | undefined,
): Promise<void> {
  await context.addCookies([
    {
      name: "fo_consent",
      value: encodeURIComponent(
        JSON.stringify({
          v: 1,
          a: false,
          m: false,
          ts: "2026-09-09T00:00:00.000Z",
          cid: "6f1e6e6a-1d3a-4b5e-9c2f-8f0a1b2c3d4e",
        }),
      ),
      url: baseURL ?? "http://localhost:3000",
    },
  ]);
}

const DATES_STYLE = fileURLToPath(
  new URL("./dated-blocks.css", import.meta.url),
);
const HEADER_STYLE = fileURLToPath(
  new URL("./static-header.css", import.meta.url),
);

const VIEWPORTS = [
  { suffix: "desktop", viewport: { width: 1440, height: 900 } },
  { suffix: "mobile", viewport: { width: 390, height: 844 } },
] as const;

const PAGES = [
  { name: "occasions-index", url: "/en/occasions", cards: "some" },
  { name: "category-hub-empty", url: "/en/flowers/tulips", cards: "none" },
] as const;

for (const { name, url, cards } of PAGES) {
  for (const { suffix, viewport } of VIEWPORTS) {
    test(`${url} at ${String(viewport.width)}px matches ${name}-${suffix}`, async ({
      page,
      context,
      baseURL,
    }) => {
      await recordConsentRefusal(context, baseURL);
      await page.setViewportSize(viewport);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "languages", {
          configurable: true,
          get: () => [],
        });
      });
      const response = await page.goto(url);
      expect(response?.status(), url).toBe(200);
      // The state is proven before it is photographed: the empty hub has no card at all.
      if (cards === "none") {
        await expect(page.locator("main [data-fo-product-card]")).toHaveCount(
          0,
        );
      }
      await settleImages(page);
      await expect(page.locator("main")).toHaveScreenshot(
        `${name}-${suffix}.png`,
        { stylePath: [DATES_STYLE, HEADER_STYLE] },
      );
    });
  }
}
