/**
 * Spec 011 AC-34, the visual half (T-34; TASK-216): baselines of every template AC-34 names, at
 * 390 and 1440 px, against the merged spec 011 boards (`docs/design/wireframes/for-florists-*`,
 * `florist-sign-in-*`, `florist-inbox-*`).
 *
 *  - The public pages (landing, walkthrough, apply empty and with errors, sent) on their real
 *    routes: the shot is `<main>`, the consent refusal recorded and no locale suggestion, as
 *    `./info-pages.spec.ts` does, so the site chrome's own suites keep the header and footer.
 *  - The florist pages are their own document with their own frame, so the shot is the whole
 *    page: sign-in on its real route, and the signed-in templates on the fixture surfaces
 *    (`/dev/components/spec-011/{surface}`), the routes' own views over the walkthrough's example
 *    order (`tests/a11y/spec-011.spec.ts` says why).
 *
 * The Linux set is rendered by the `visual:baselines` label (`docs/runbooks/visual-baselines.md`).
 */
import { fileURLToPath } from "node:url";

import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import {
  SPEC_011_SURFACES,
  spec011FixturePath,
} from "../../src/app/(dev)/dev/components/spec-011/surfaces.ts";
import { FLORIST_PATHS } from "@/config/florists";

const HEADER_STYLE = fileURLToPath(
  new URL("./static-header.css", import.meta.url),
);

const VIEWPORTS = [
  { name: "mobile", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1440, height: 900 } },
] as const;

const PUBLIC_TEMPLATES = [
  { name: "florists-landing", url: "/en/for-florists" },
  { name: "florists-walkthrough", url: "/en/for-florists/how-orders-work" },
  { name: "florists-apply", url: "/en/for-florists/apply" },
  { name: "florists-apply-sent", url: "/en/for-florists/apply/sent" },
] as const;

/** A recorded refusal, so the consent banner is not in the photograph (`./info-pages.spec.ts`). */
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

async function openPublic(
  page: Page,
  context: BrowserContext,
  baseURL: string | undefined,
  url: string,
): Promise<void> {
  await recordConsentRefusal(context, baseURL);
  // No locale-suggestion banner in the photograph (spec 003's `i18n-suggestion-banner`).
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "languages", {
      configurable: true,
      get: () => [],
    });
  });
  const response = await page.goto(url);
  expect(response?.status(), url).toBe(200);
  await expect(page.locator("main h1")).toBeVisible();
}

for (const { name: size, viewport } of VIEWPORTS) {
  test.describe(`spec 011 templates at ${String(viewport.width)} px`, () => {
    test.use({ viewport });

    for (const { name, url } of PUBLIC_TEMPLATES) {
      test(`${name}-${size}`, async ({ page, context, baseURL }) => {
        await openPublic(page, context, baseURL, url);
        await expect(page.locator("main")).toHaveScreenshot(
          `${name}-${size}.png`,
          { stylePath: HEADER_STYLE },
        );
      });
    }

    test(`florists-apply-errors-${size}`, async ({
      page,
      context,
      baseURL,
    }) => {
      await openPublic(page, context, baseURL, "/en/for-florists/apply");
      await page.locator("[data-fo-apply-form] button[type=submit]").click();
      await expect(page.locator("[data-fo-apply-error-summary]")).toBeVisible();
      await expect(page.locator("main")).toHaveScreenshot(
        `florists-apply-errors-${size}.png`,
        { stylePath: HEADER_STYLE },
      );
    });

    test(`florist-sign-in-${size}`, async ({ page }) => {
      const response = await page.goto(FLORIST_PATHS.signIn);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveScreenshot(`florist-sign-in-${size}.png`, {
        fullPage: true,
      });
    });

    for (const surface of SPEC_011_SURFACES) {
      test(`florist-${surface}-${size}`, async ({ page }) => {
        const path = spec011FixturePath(surface);
        const response = await page.goto(path);
        expect(
          response?.status(),
          `${path} must be served; is ENABLE_DEV_UI=true on the target?`,
        ).toBe(200);
        await expect(page).toHaveScreenshot(`florist-${surface}-${size}.png`, {
          fullPage: true,
        });
      });
    }
  });
}
