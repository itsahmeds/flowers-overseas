/**
 * QA sweep, persona (a): a buyer, in `en` and `de` (TASK-578, spec 001 §14 A15).
 *
 * Home page, the links a buyer follows to a Poland product, a date, a card message, the demo order, the
 * confirmation, then the tracking page reached the way a buyer reaches it: the lookup form, the
 * link in the captured email, the page. Demo mode, because the origin has no payment key (the
 * placeholders), so "paid" here is the demo order's placement (spec 010 AC-2, AC-29); spec 018's
 * lookup (AC-8) and tracking page (AC-3) follow it.
 */
import { type APIRequestContext, expect, test } from "@playwright/test";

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

/**
 * The shortest chain of links from `home` to a page under `product`, at most four clicks deep,
 * walked breadth first over the served HTML (links naming the country first). The buyer then
 * follows that chain in the browser. `[]` when no product page is reachable.
 */
async function clickPath(
  request: APIRequestContext,
  home: string,
  product: string,
  country: string,
): Promise<readonly string[]> {
  const locale = home.split("/")[1] ?? "";
  const parent = new Map<string, string>([[home, ""]]);
  let frontier = [home];
  for (let depth = 0; depth < 4 && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const page of frontier.slice(0, 40)) {
      const html = await (await request.get(page)).text();
      const hrefs = [...html.matchAll(/href="(\/[^"#?]*)/gu)]
        .map((match) => match[1] ?? "")
        .filter((href) => href.startsWith(`/${locale}/`))
        .toSorted(
          (a, b) => Number(b.includes(country)) - Number(a.includes(country)),
        );
      for (const href of hrefs) {
        if (parent.has(href)) continue;
        parent.set(href, page);
        if (href.startsWith(product)) {
          const chain = [href];
          for (let at = page; at !== ""; at = parent.get(at) ?? "") {
            chain.unshift(at);
          }
          return chain;
        }
        next.push(href);
      }
    }
    frontier = next;
  }
  return [];
}

for (const locale of LOCALES) {
  test(`${locale}: home to shop to product to a demo order, its confirmation and its tracking page (spec 010 AC-29, spec 018 AC-8, AC-3)`, async ({
    page,
  }) => {
    test.slow();
    const shop = SHOP[locale];
    const email = buyerEmail(`a-${locale}`);

    // Home to a Poland product page by links alone, each hop opened in the browser.
    const country = shop.root.split("/")[2] ?? "";
    const chain = await clickPath(
      page.request,
      shop.home,
      shop.product,
      country,
    );
    expect(
      chain.length,
      `a chain of links from ${shop.home} to a Poland product page`,
    ).toBeGreaterThan(1);
    for (const hop of chain) {
      const response = await page.goto(hop);
      expect(response?.status(), hop).toBe(200);
    }
    await expect(page.locator("h1").first()).toBeVisible();

    // The demo order, through every step, with a card message.
    const message =
      locale === "de" ? "Alles Liebe aus der Ferne" : "With love from far away";
    const placed = await checkoutFromProduct(page, locale, { email, message });
    await expect(page.locator("[data-fo-confirmation]")).toContainText(
      placed.total,
    );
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
