/**
 * The product page's one island on the built site (spec 009 AC-13, AC-14; T-13 and T-14, the
 * browser halves; TASK-129). On `/en/poland/product/amber-hour` and `/pl/polska/produkt/amber-hour`.
 *
 *  - **T-13 (JS on against JS off).** For every size, the total the island shows after the buyer
 *    picks it equals, byte for byte, the total the server renders with JavaScript off at the URL
 *    the page's form submits for that size (`?tier=`). The date half needs a live picker, which only
 *    the unit suite can make: `tests/unit/product-page.test.tsx`, "TASK-129", every tier x every
 *    date of a fixture product.
 *  - **T-14 (the route's network log).** From the first request to the last size picked, the page
 *    asks for the document, its styles, fonts, images and scripts, and nothing else: no `fetch`, no
 *    XHR, no socket, no event stream. Picking a size changes neither the URL nor the history.
 */
import { type Browser, expect, test } from "@playwright/test";

const PDPS = [
  "/en/poland/product/amber-hour",
  "/pl/polska/produkt/amber-hour",
] as const;

/** What a product page may ask the network for (spec 009 T-14). */
const ALLOWED = new Set(["document", "stylesheet", "font", "image", "script"]);

const TOTAL = "[data-fo-price-total]";

/** The total the server renders with JavaScript off at `url`. */
async function serverTotal(browser: Browser, url: string): Promise<string> {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const response = await page.goto(url);
    expect(response?.status(), url).toBe(200);
    return (await page.locator(TOTAL).textContent()) ?? "";
  } finally {
    await context.close();
  }
}

for (const url of PDPS) {
  test(`${url}: each size's total with JavaScript on equals the server's at its ?tier= URL, and the page asks the network for nothing but its files`, async ({
    page,
    browser,
  }) => {
    const requests: { url: string; type: string }[] = [];
    page.on("request", (request) => {
      requests.push({ url: request.url(), type: request.resourceType() });
    });
    await page.goto(url);
    // Hydrated: the island's first effect marks the card's sample shown.
    await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    const sizes = await page
      .locator('[data-fo-pdp-buy] input[name="tier"]')
      .evaluateAll((radios) =>
        radios.map((radio) => (radio as HTMLInputElement).value),
      );
    expect(sizes.length).toBeGreaterThan(1);
    const historyLength = await page.evaluate(() => history.length);

    // Last to first, so the first pick moves the total off the default size.
    for (const size of [...sizes].reverse()) {
      await page.locator(`[data-fo-pdp-buy] [data-fo-tier="${size}"]`).click();
      const expected = await serverTotal(
        browser,
        new URL(`${url}?tier=${size}`, page.url()).toString(),
      );
      expect(expected.length, size).toBeGreaterThan(0);
      await expect(page.locator(TOTAL), size).toHaveText(expected);
    }

    expect(new URL(page.url()).pathname).toBe(url);
    expect(new URL(page.url()).search).toBe("");
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    expect(
      requests.filter((request) => !ALLOWED.has(request.type)),
      "requests beyond the document, styles, fonts, images and scripts",
    ).toEqual([]);
  });
}
