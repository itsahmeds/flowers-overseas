/**
 * T-30 / AC-30 (TASK-042): the real right-to-left gate.
 *
 * TASK-008 shipped a locale-less stub — an init script that set `dir="rtl"` on a copy-less shell,
 * which `/review 8` recorded as "a gate only once content lands". Content has landed: `/ar-XB` is
 * a served document whose `dir="rtl"` comes from `src/config/locales.ts` and whose strings come
 * from the generated `ar-XB` catalogue (`src/modules/i18n/pseudo.ts`), so this project navigates a
 * URL like every other suite and `forcePseudoRtl` is deleted.
 *
 * The route exists only where `ENABLE_PSEUDO_LOCALES=true` (spec 003 §2, §8): locally and on the
 * protected preview the suites run against, never in production, where the env schema refuses the
 * flag. A 404 here therefore means the target is missing the variable, which is why the status is
 * asserted before the screenshot — a missing baseline and a missing env var must not look alike.
 */
import { fileURLToPath } from "node:url";

import { type BrowserContext, expect, test } from "@playwright/test";

import { settleImages } from "../support/settle-images.ts";

/**
 * The home's dated band ("Coming up" since TASK-387) leaves the layout in every home shot here (`./home-dates.css`
 * says why): the band prints a calendar, and a calendar edit must not move the rest of the page.
 * The band keeps its own baselines in `./home.spec.ts`.
 */
const HOME_DATES_STYLE = fileURLToPath(
  new URL("./home-dates.css", import.meta.url),
);

/**
 * A recorded consent decision, seeded before the first navigation (TASK-051).
 *
 * The consent sheet is a client island that appears **after hydration** when no decision is
 * stored, so a full-page baseline taken by a fast machine has no sheet in it and one taken by a
 * slow machine does. That is the same class of non-determinism the empty `navigator.languages`
 * above removes for the suggestion banner: the committed PNG would record how quickly a chunk
 * arrived rather than what the template looks like. With a refusal already in the jar the island
 * renders nothing at all, and the sheet has its own baselines in `./consent.spec.ts`.
 */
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

/** The RTL pseudo-locale (`PSEUDO_LOCALES` in `src/config/locales.ts`). */
const PSEUDO_RTL_PATH = "/ar-XB";

test(`${PSEUDO_RTL_PATH} matches the committed right-to-left baseline`, async ({
  page,
  context,
  baseURL,
}) => {
  await recordConsentRefusal(context, baseURL);
  const response = await page.goto(PSEUDO_RTL_PATH);
  expect(
    response?.status(),
    `${PSEUDO_RTL_PATH} must be served; is ENABLE_PSEUDO_LOCALES=true on the target?`,
  ).toBe(200);
  // The direction is the document's own, not an init script's (AC-29, AC-30).
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar-XB");
  await expect(page.locator("[data-fo-consent]")).toHaveCount(0);

  await expect(page).toHaveScreenshot("ar-XB.png", {
    fullPage: true,
    stylePath: HOME_DATES_STYLE,
  });
});

// The `/ar-XB` popup baseline is deleted (spec 003 §14 A-founder-2026-10-19d, AC-30; TASK-280):
// no page offers another language, so the popup never opens; the slim bar's task adds its own.

/**
 * Spec 041 §7 "RTL", T-28 (TASK-184): the help page under the RTL pseudo-locale. `/ar-XB/help` is
 * the English help file inside pseudo chrome (`infoContentLocale()` reads the x-default locale's
 * file, as a corridor guide does), so the photograph is the layout an RTL translation will fill:
 * the contact block, the questions as headings, the in-body links, all mirrored by logical CSS.
 * `main` only, with the header unstuck, as the LTR info-page shots are.
 */
const STATIC_HEADER_STYLE = fileURLToPath(
  new URL("./static-header.css", import.meta.url),
);

test(`${PSEUDO_RTL_PATH}/help matches the committed right-to-left baseline`, async ({
  page,
  context,
  baseURL,
}) => {
  await recordConsentRefusal(context, baseURL);
  const response = await page.goto(`${PSEUDO_RTL_PATH}/help`);
  expect(
    response?.status(),
    `${PSEUDO_RTL_PATH}/help must be served; is ENABLE_PSEUDO_LOCALES=true on the target?`,
  ).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("[data-fo-untranslated]")).toHaveCount(0);
  await expect(page.locator("main")).toHaveScreenshot("ar-XB-help.png", {
    stylePath: STATIC_HEADER_STYLE,
  });
});

/**
 * Spec 008 AC-26, T-27 (TASK-117): the country shop root under the RTL pseudo-locale. The English
 * catalogue inside pseudo chrome: the grid, the price lines, the sort form and the chips mirrored
 * by logical CSS. `main` only, header unstuck, the occasion table's dated rows out of the layout
 * (`./dated-blocks.css`), photographs settled.
 */
const DATED_BLOCKS_STYLE = fileURLToPath(
  new URL("./dated-blocks.css", import.meta.url),
);

test(`${PSEUDO_RTL_PATH}/poland/flowers matches the committed right-to-left baseline`, async ({
  page,
  context,
  baseURL,
}) => {
  await recordConsentRefusal(context, baseURL);
  const response = await page.goto(`${PSEUDO_RTL_PATH}/poland/flowers`);
  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("[data-fo-listing-grid]")).toBeVisible();
  await settleImages(page);
  await expect(page.locator("main")).toHaveScreenshot("ar-XB-shop.png", {
    stylePath: [DATED_BLOCKS_STYLE, STATIC_HEADER_STYLE],
  });
});

/**
 * Spec 051 §7 "RTL", AC-27 (TASK-662): the destinations hub under the RTL pseudo-locale. The
 * first screen (the letter with the region jump list, its arrows turned to point down in both
 * directions) and the first region's cells, mirrored by logical CSS. Header unstuck.
 */
for (const part of [
  { suffix: "head", selector: "[data-fo-hub-band]" },
  { suffix: "region", selector: "[data-fo-hub-region='westernEurope']" },
] as const) {
  test(`${PSEUDO_RTL_PATH}/send-flowers-to's ${part.suffix} matches the committed right-to-left baseline`, async ({
    page,
    context,
    baseURL,
  }) => {
    await recordConsentRefusal(context, baseURL);
    await page.setViewportSize({ width: 1440, height: 900 });
    const hub = `${PSEUDO_RTL_PATH}/send-flowers-to`;
    expect((await page.goto(hub))?.status(), hub).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator(part.selector)).toHaveScreenshot(
      `ar-XB-hub-${part.suffix}.png`,
      { stylePath: STATIC_HEADER_STYLE },
    );
  });
}

/**
 * Spec 007 AC-26, T-28 (TASK-095): the corridor guide under the RTL pseudo-locale, the ninth of
 * the nine corridor baselines. The page is the first corridor the `/ar-XB` hub links (a country
 * the data publishes, never one named here): the English guide inside pseudo chrome, its first
 * screen and its delivery-facts list mirrored by logical CSS. The same two parts as the LTR shots
 * in `./corridor.spec.ts`, header unstuck; the calendar is not in either part, so no dated row is.
 */
for (const part of [
  { suffix: "hero", selector: "[data-fo-corridor] h1" },
  { suffix: "facts", selector: "[data-fo-corridor-facts]" },
] as const) {
  test(`the first ${PSEUDO_RTL_PATH} corridor's ${part.suffix} matches the committed right-to-left baseline`, async ({
    page,
    context,
    baseURL,
  }) => {
    await recordConsentRefusal(context, baseURL);
    const hub = `${PSEUDO_RTL_PATH}/send-flowers-to`;
    expect((await page.goto(hub))?.status(), hub).toBe(200);
    const corridor = await page
      .locator("[data-fo-hub-linked=true] a[href]")
      .first()
      .getAttribute("href");
    expect(corridor).not.toBeNull();
    expect((await page.goto(corridor ?? hub))?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("[data-fo-corridor-state=guide]")).toHaveCount(1);
    await expect(page.locator(part.selector)).toHaveScreenshot(
      `ar-XB-corridor-${part.suffix}.png`,
      { stylePath: STATIC_HEADER_STYLE },
    );
  });
}
