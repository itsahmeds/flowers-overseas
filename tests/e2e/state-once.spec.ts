/**
 * Spec 043 AC-9's served half (T-09 e2e; TASK-291), as spec 051 changed it: the home's
 * Destinations block and the destinations hub list the 28, whose states differ, so neither has a
 * caption and each chip or row says its own state once, in `en` and `en-gb` at 1440 × 900 and
 * 390 × 844 (`tests/unit/ui-home-gated.test.tsx`, `tests/unit/hub-first-screens.test.tsx`).
 */
import { expect, test } from "@playwright/test";

import { localePath } from "@/modules/i18n/routing";

const STATE = "Ordering opens soon";
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

// Spec 051 A-orchestrator-2026-12-11a item 1 (TASK-662): the hub lists the 28 and its states
// differ (the seven "Ordering opens soon", the 21 "Waiting list open"), so it has no caption and
// each row says its own state once, at both widths (one row per destination, same HTML).
for (const locale of ["en", "en-gb"] as const) {
  const path = localePath(locale, "destinations");
  for (const viewport of VIEWPORTS) {
    test(`${path} says each row's own state once at ${String(viewport.width)}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      await page.goto(path);
      const block = page.locator("[data-fo-destinations-hub]");
      const text = (await block.textContent()) ?? "";
      expect(text.split(STATE)).toHaveLength(8);
      expect(text.split("Waiting list open")).toHaveLength(22);
      await expect(block.locator("[data-fo-hub-state-caption]")).toHaveCount(0);
      await expect(
        block.locator('[data-fo-hub-destination="AT"] [data-fo-hub-state]'),
      ).toBeVisible();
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
