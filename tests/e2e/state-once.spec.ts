/**
 * Spec 043 AC-9's served half (T-09 e2e; TASK-291): with today's data, the home's Destinations
 * block and the destinations hub say "Ordering opens soon" exactly once, as the block's caption,
 * visible, in `en` and `en-gb` at 1440 × 900 and 390 × 844. The mixed-state half (one per row, no
 * caption) needs a fixture the build cannot take, so it is the unit half's
 * (`tests/unit/ui-home-gated.test.tsx`, `tests/unit/hub-first-screens.test.tsx`).
 */
import { expect, test } from "@playwright/test";

import { localePath } from "@/modules/i18n/routing";

const STATE = "Ordering opens soon";
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

const BLOCKS = (["en", "en-gb"] as const).flatMap((locale) => [
  {
    path: localePath(locale, "destinations"),
    block: "[data-fo-destinations-hub]",
    caption: "[data-fo-hub-state-caption]",
  },
]);

for (const { path, block, caption } of BLOCKS) {
  for (const viewport of VIEWPORTS) {
    test(`${path} says the shared state once at ${String(viewport.width)}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(path);
      const text = (await page.locator(block).textContent()) ?? "";
      expect(text.split(STATE)).toHaveLength(2);
      await expect(page.locator(`${block} ${caption}`)).toHaveText(STATE);
      await expect(page.locator(`${block} ${caption}`)).toBeVisible();
    });
  }
}

// Spec 051 Q4 (TASK-658): the home's block lists the 28, and its states differ (the seven
// "Ordering opens soon", the 21 "Waiting list open"), so it has no caption and each chip says
// its own state once.
for (const locale of ["en", "en-gb"] as const) {
  for (const viewport of VIEWPORTS) {
    test(`/${locale} says each chip's own state once at ${String(viewport.width)}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(`/${locale}`);
      const block = page.locator("[data-fo-destinations]");
      const text = (await block.textContent()) ?? "";
      expect(text.split(STATE)).toHaveLength(8);
      expect(text.split("Waiting list open")).toHaveLength(22);
      await expect(block.locator("[data-fo-destinations-state]")).toHaveCount(
        0,
      );
    });
  }
}
