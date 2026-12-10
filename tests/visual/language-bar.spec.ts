/**
 * The language bar's visual baselines (spec 003 AC-30 as A-founder-2026-10-19d amends it: "the bar's
 * task adds the bar's"; `docs/design/wireframes/language-bar-{desktop,mobile}.dc.html` §1 and §2;
 * TASK-636).
 *
 * A first visit whose browser asks for German, on `/en`, so the bar offers Deutsch. Each image is
 * the top of the viewport, where the bar lies over the notice strip and the header, at the
 * artboards' widths: 1440 × 900 (desktop §1), 390 × 844 (mobile §1), and 1440 × 900 with keyboard
 * focus on the close (desktop §2, the shared ring inset 4 px).
 */
import { expect, test } from "@playwright/test";

const BAR = "[data-fo-language-popup]";

/** The band the artboards frame: the bar and the chrome it lies over. */
const TOP = 160;

const CASES = [
  { name: "language-bar-desktop", viewport: { width: 1440, height: 900 } },
  { name: "language-bar-mobile", viewport: { width: 390, height: 844 } },
] as const;

test.use({ storageState: { cookies: [], origins: [] } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "languages", {
      configurable: true,
      get: () => ["de-DE", "de"],
    });
  });
});

for (const { name, viewport } of CASES) {
  test(`/en at ${String(viewport.width)}px with the bar open matches ${name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto("/en");
    await expect(page.locator(BAR)).toBeVisible();
    await expect(page).toHaveScreenshot(`${name}.png`, {
      clip: { x: 0, y: 0, width: viewport.width, height: TOP },
    });
  });
}

test("/en at 1440px with the close focused matches language-bar-desktop-focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/en");
  const close = page.locator(`${BAR} [data-fo-language-popup-close]`);
  await expect(close).toBeVisible();
  // The keyboard's way there: the skip link, the bar's link, then the close.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await expect(page).toHaveScreenshot("language-bar-desktop-focus.png", {
    clip: { x: 0, y: 0, width: 1440, height: TOP },
  });
});
