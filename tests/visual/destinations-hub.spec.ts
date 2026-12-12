/**
 * The all-destinations hub's visual baselines (spec 007 AC-26, T-28's hub rows; TASK-092; spec 051
 * AC-27, the `d051` block of `all-destinations-{desktop,mobile}`; TASK-662).
 *
 * Two PNGs per width: the first screen (the band: the `h1`, and the region jump list, beside it
 * from `md` up and a row of pills under the phone intro below it) and the first region group
 * (three columns of ruled cells from `md` up, ruled rows below it). That is where the artboards
 * fix the geometry: the jump list, the cell's rule, the state line's placement and the gap between
 * the heading and the list. `tests/visual/corridor.spec.ts`'s reasoning
 * applies unchanged: a full-page shot at the project's default width would show neither block at
 * the width it was drawn at.
 *
 * The German hub — every destination as text — has no baseline of its own: its geometry is the
 * same tile at a different element, and its content is text asserted in
 * `tests/unit/destinations-hub.test.tsx` and `tests/e2e/destinations-hub.spec.ts`.
 */
import { fileURLToPath } from "node:url";

import { type BrowserContext, expect, test } from "@playwright/test";

/** Keeps the sticky header from painting over the top of the shot (see `./static-header.css`). */
const HEADER_STYLE = fileURLToPath(
  new URL("./static-header.css", import.meta.url),
);

/** The recorded refusal `./home.spec.ts` carries: no consent sheet on top of the screenshot. */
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

const HEAD = {
  suffix: "head",
  selector: "[data-fo-destinations-hub] [data-fo-hub-band]",
} as const;

/** The first region in §2.6's order: guides and text rows side by side (spec 051 §2.6). */
const FIRST_REGION = "[data-fo-hub-region='westernEurope']";

const CASES = [
  {
    name: "all-destinations-desktop",
    viewport: { width: 1440, height: 900 },
    // From `md` up the first region group is where the artboard fixes the geometry.
    parts: [HEAD, { suffix: "region", selector: FIRST_REGION }],
  },
  {
    name: "all-destinations-mobile",
    viewport: { width: 390, height: 844 },
    // Below `md` the same region sections are ruled rows, each the country over its state line
    // and a chevron where it links (`d051` phone board; spec 051, TASK-662).
    parts: [HEAD, { suffix: "rows", selector: FIRST_REGION }],
  },
] as const;

for (const { name, viewport, parts } of CASES) {
  test(`/en/send-flowers-to at ${String(viewport.width)}px matches ${name}-*`, async ({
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

    const response = await page.goto("/en/send-flowers-to");
    expect(response?.status()).toBe(200);
    await expect(page.locator("[data-fo-consent]")).toHaveCount(0);

    for (const { suffix, selector } of parts) {
      // The sticky header's chip row would paint over the top of a region taller than the
      // viewport (`./static-header.css`).
      await expect(page.locator(selector)).toHaveScreenshot(
        `${name}-${suffix}.png`,
        { stylePath: HEADER_STYLE },
      );
    }
  });
}
