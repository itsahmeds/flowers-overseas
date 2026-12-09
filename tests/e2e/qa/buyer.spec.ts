/**
 * QA sweep, persona (a): a buyer, in `en` and `de` (TASK-578, spec 001 §14 A15).
 *
 * Home page, the Poland shop, a product, a date, a card message, the demo order, the
 * confirmation, then the tracking page reached the way a buyer reaches it: the lookup form, the
 * link in the captured email, the page. Demo mode, because the origin has no payment key (the
 * placeholders), so "paid" here is the demo order's placement (spec 010 AC-2, AC-29); spec 018's
 * lookup (AC-8) and tracking page (AC-3) follow it.
 */
import { expect, test } from "@playwright/test";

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

for (const locale of LOCALES) {
  test(`${locale}: home to shop to product to a demo order, its confirmation and its tracking page (spec 010 AC-29, spec 018 AC-8, AC-3)`, async ({
    page,
  }) => {
    test.slow();
    const shop = SHOP[locale];
    const email = buyerEmail(`a-${locale}`);

    // The home page links into the Poland shop.
    const home = await page.goto(shop.home);
    expect(home?.status(), shop.home).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    const intoShop = page.locator(
      `a[href^="${shop.root.split("/").slice(0, 3).join("/")}"]`,
    );
    expect(
      await intoShop.count(),
      `a link from ${shop.home} into the Poland shop`,
    ).toBeGreaterThan(0);

    // The shop root lists products; the buyer opens the first.
    const root = await page.goto(shop.root);
    expect(root?.status(), shop.root).toBe(200);
    const card = page
      .locator(`main a[href^="${shop.product}"]`)
      .filter({ visible: true })
      .first();
    await expect(card, `a product card on ${shop.root}`).toBeVisible();
    await card.click();
    await page.waitForLoadState("domcontentloaded");
    await expect(page).toHaveURL(new RegExp(`${shop.product}`, "u"));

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
