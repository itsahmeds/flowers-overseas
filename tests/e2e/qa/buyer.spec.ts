/**
 * QA sweep, persona (a): a buyer, in `en` and `de` (TASK-578, spec 001 §14 A15).
 *
 * Home page, the Poland shop, a product, a date, a card message, the demo order, the
 * confirmation, then the tracking page reached the way a buyer reaches it: the lookup form, the
 * link in the captured email, the page. Demo mode, because the origin has no payment key (the
 * placeholders), so "paid" here is the demo order's placement (spec 010 AC-2, AC-29); spec 018's
 * lookup (AC-8) and tracking page (AC-3) follow it.
 */
import { type Page, expect, test } from "@playwright/test";

import { text } from "../../support/checkout-e2e";
import {
  NO_QA_ORIGIN,
  QA_ORIGIN,
  SHOP,
  type BuyerLocale,
  awaitMailMatch,
  buyerEmail,
  checkoutFromProduct,
  seenMail,
} from "../../support/qa-sweep";

test.skip(QA_ORIGIN === undefined, NO_QA_ORIGIN);
if (QA_ORIGIN !== undefined) test.use({ baseURL: QA_ORIGIN });

const LOCALES: readonly BuyerLocale[] = ["en", "de"];

/** The first link matching `selector` on the page; fails with `what` when there is none. */
async function hrefOf(
  page: Page,
  selector: string,
  what: string,
): Promise<string> {
  const links = page.locator(selector);
  expect(await links.count(), what).toBeGreaterThan(0);
  return (await links.first().getAttribute("href")) ?? "";
}

for (const locale of LOCALES) {
  test(`${locale}: home to shop to product to a demo order, its confirmation and its tracking page (spec 010 AC-29, spec 018 AC-8, AC-3)`, async ({
    page,
  }) => {
    test.slow();
    const shop = SHOP[locale];
    const email = buyerEmail(`a-${locale}`);

    // Home, then the home's link to the Poland destination page, then that page's link to a
    // product or to the shop root and one of its cards: each hop is a link on the page before.
    const home = await page.goto(shop.home);
    expect(home?.status(), shop.home).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    const country = shop.root.split("/")[2] ?? "";
    const destination = await hrefOf(
      page,
      `a[href^="/${locale}/"][href$="/${country}"]`,
      `a link from ${shop.home} to the Poland page`,
    );
    const landing = await page.goto(destination);
    expect(landing?.status(), destination).toBe(200);
    if ((await page.locator(`a[href^="${shop.product}"]`).count()) === 0) {
      const root = await hrefOf(
        page,
        `a[href^="${shop.root}"]`,
        `a link from ${destination} to a product or the Poland shop`,
      );
      const listing = await page.goto(root);
      expect(listing?.status(), root).toBe(200);
    }
    const product = await hrefOf(
      page,
      `a[href^="${shop.product}"]`,
      `a product link on ${page.url()}`,
    );
    const opened = await page.goto(product);
    expect(opened?.status(), product).toBe(200);

    // The demo order, through every step, with a card message.
    const message =
      locale === "de" ? "Alles Liebe aus der Ferne" : "With love from far away";
    const placed = await checkoutFromProduct(page, locale, { email, message });
    expect(placed.total, "the confirmation's total").not.toBe("");
    await expect(page.locator("[data-fo-confirmation-recap]")).toContainText(
      message,
    );

    // The tracking page: the lookup form, the mailed link, the page.
    const seen = await seenMail(page.request, email);
    const lookup = await page.goto(`/${locale}/track`);
    expect(lookup?.status(), `/${locale}/track`).toBe(200);
    const form = page.locator('main[data-fo-track="lookup"] form');
    await form.locator('input[name="reference"]').fill(placed.reference);
    await form.locator('input[name="email"]').fill(email);
    await form
      .locator('button[type="submit"]')
      .filter({ hasText: text(locale, "trackLookup.submit") })
      .click();
    await page.waitForLoadState("domcontentloaded");
    await expect(page).toHaveURL(new RegExp(`/${locale}/track\\?sent=1$`, "u"));
    const token = await awaitMailMatch(
      page.request,
      email,
      seen,
      new RegExp(`/${locale}/track/([A-Za-z0-9_.~-]+)`, "u"),
    );
    const tracking = await page.goto(`/${locale}/track/${token}`);
    expect(tracking?.status(), "the tracking page").toBe(200);
    const view = page.locator('main[data-fo-track="page"]');
    await expect(view).toBeVisible();
    await expect(view).toContainText(placed.reference);
  });
}
