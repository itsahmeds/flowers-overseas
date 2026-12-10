/**
 * Spec 010 §14 A-founder-2026-10-22's browser gates for the basket (**AC-79** / **T-79**; TASK-208),
 * against the database-backed origin (`tests/support/checkout-e2e.ts`):
 *
 *  - axe reports no serious or critical violation on the empty basket, a two-line basket, and a
 *    two-line order's step 1, step 2, step 3 and review, in `en`, `en-gb`, `de` and `pl`;
 *  - a keyboard-only run adds two products, removes one and places the basket; after Remove,
 *    focus is on the basket's heading and the new total is in the one `aria-live="polite"` region;
 *  - every Remove and the header's Basket link (the badge's target) is at least 44 × 44 px;
 *  - baselines of the empty basket, a two-line basket and the second line's step 1 and step 2
 *    (the "delivery of" screens), wide and phone, `en-gb` and `pl`.
 */
import { type Page, expect, test } from "@playwright/test";

import {
  CARD,
  CHECKOUT_ORIGIN,
  type CheckoutLocale,
  FOUR_LOCALES,
  JOURNEY_LOCALES,
  NO_ORIGIN_REASON,
  PDP,
  SAMPLE,
  expectScreen,
  fillDetails,
  press,
  seriousViolations,
  shootStill,
  submitByKeyboard,
  tabTo,
  text,
  applySample,
} from "../support/checkout-e2e";

test.skip(CHECKOUT_ORIGIN === undefined, NO_ORIGIN_REASON);
if (CHECKOUT_ORIGIN !== undefined) test.use({ baseURL: CHECKOUT_ORIGIN });

/** A second bouquet for the two-line basket, per locale. */
const SECOND: Record<CheckoutLocale, string> = {
  en: "/en/poland/product/april-window",
  "en-gb": "/en-gb/poland/product/april-window",
  de: "/de/polen/produkt/april-window",
  pl: "/pl/polska/produkt/april-window",
};

/**
 * Adds a product page's bouquet to the basket. This origin's Poland is `preview`, where the page
 * offers "Try a demo order" alone and no "Add to basket" (spec 009 §14 A-orchestrator-2026-12-10k,
 * AC-41; TASK-627): its post appends a line to the basket the cookie names and opens checkout.
 */
async function addToBasket(page: Page, pdp: string): Promise<void> {
  const response = await page.goto(pdp);
  expect(response?.status(), pdp).toBe(200);
  await expect(
    page.locator('[data-fo-pdp-entry] button[value="basket"]'),
  ).toHaveCount(0);
  await page.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
  await page.waitForURL(CHECKOUT_URL);
}

/** Where "Try a demo order" lands. */
const CHECKOUT_URL = /\/checkout(?:\?|$)/u;

/** The step form is the one for `line` (its hidden `_line`), after a navigation settles. */
async function expectLine(page: Page, line: number): Promise<void> {
  await expect(page.locator('#co-step input[name="_line"]')).toHaveValue(
    String(line),
  );
}

async function twoLines(page: Page, locale: CheckoutLocale): Promise<void> {
  await addToBasket(page, PDP[locale]);
  await addToBasket(page, SECOND[locale]);
  await page.goto(`/${locale}/basket`);
  await expect(page.locator("[data-fo-basket-line]")).toHaveCount(2);
}

/** Step 1 and step 2 of both lines, then step 3 and the review, calling `at` on each. */
async function walkTwoLines(
  page: Page,
  locale: CheckoutLocale,
  at: (screen: string) => Promise<void>,
): Promise<void> {
  await page.goto(`/${locale}/checkout`);
  for (const line of [1, 2]) {
    await expectScreen(page, "recipient");
    await expectLine(page, line);
    await applySample(page);
    await expectLine(page, line);
    await at(`recipient-${String(line)}`);
    await press(page, text(locale, "checkout.action.toYourCard"));
  }
  for (const line of [1, 2]) {
    await expectScreen(page, "card");
    await expectLine(page, line);
    await page
      .locator("#co-cardMessage")
      .fill(`${CARD.message} ${String(line)}`);
    await at(`card-${String(line)}`);
    await press(page, text(locale, "checkout.action.toCard"));
  }
  await expectScreen(page, "details");
  await fillDetails(page);
  await at("details");
  await press(page, text(locale, "checkout.action.toReview"));
  await expectScreen(page, "review");
  await at("review");
}

for (const locale of FOUR_LOCALES) {
  test(`${locale}: axe finds nothing serious on the basket and a two-line order's steps (T-79)`, async ({
    page,
  }) => {
    const found: string[] = [];
    const scan = async (screen: string): Promise<void> => {
      for (const line of await seriousViolations(page))
        found.push(`${screen} ${line}`);
    };
    await page.goto(`/${locale}/basket`);
    await expect(page.locator('[data-fo-basket-state="empty"]')).toBeVisible();
    await scan("basket-empty");
    await twoLines(page, locale);
    await scan("basket-lines");
    await walkTwoLines(page, locale, scan);
    expect(found, `axe in ${locale}`).toEqual([]);
  });
}

test("en-gb: Remove and the header's Basket link are at least 44 × 44 px (T-79)", async ({
  page,
}) => {
  await twoLines(page, "en-gb");
  const targets = page.locator(
    "[data-fo-remove-line] button, a:has([data-fo-basket-badge])",
  );
  const small: string[] = [];
  let measured = 0;
  for (const target of await targets.all()) {
    if (!(await target.isVisible())) continue;
    const box = await target.boundingBox();
    measured += 1;
    if (box === null || box.width < 44 || box.height < 44) {
      small.push(
        `${(await target.getAttribute("aria-label")) ?? (await target.innerText())}: ${box === null ? "no box" : `${box.width.toFixed(1)}x${box.height.toFixed(1)}`}`,
      );
    }
  }
  // Two Removes and the header link.
  expect(measured).toBeGreaterThanOrEqual(3);
  expect(small).toEqual([]);
});

test("en-gb: a keyboard-only run adds two, removes one and places the basket (T-79)", async ({
  page,
}, testInfo) => {
  testInfo.skip(
    testInfo.project.name !== "e2e-desktop",
    "a keyboard run: the wide screen, where the form's own submit is the one shown",
  );
  const locale = "en-gb";
  for (const pdp of [PDP[locale], SECOND[locale]]) {
    await page.goto(pdp);
    await tabTo(page, '[data-fo-pdp-entry] button[value="checkout"]');
    await page.keyboard.press("Enter");
    await page.waitForURL(CHECKOUT_URL);
  }
  await page.goto(`/${locale}/basket`);
  await expect(page.locator("[data-fo-basket-line]")).toHaveCount(2);
  const before = (
    await page.locator("[data-fo-basket-total]").innerText()
  ).trim();

  // Remove the second line: focus moves to the heading, the one live region holds the new total.
  await page
    .locator('[data-fo-basket-line="2"] [data-fo-remove-line] button')
    .filter({ visible: true })
    .first()
    .evaluate((button) => button.setAttribute("data-fo-keyboard-target", ""));
  await tabTo(page, "[data-fo-keyboard-target]");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-fo-basket-line]")).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.id ?? ""))
    .toBe("basket-title");
  const total = page.locator("[data-fo-basket-total]");
  await expect(total).not.toHaveText(before);
  await expect(total).toHaveAttribute("aria-live", "polite");
  const after = (await total.locator("strong").innerText()).trim();
  const live = page.locator('main [aria-live]:not([aria-live="off"])');
  const saying: string[] = [];
  for (const region of await live.all()) {
    if ((await region.innerText()).includes(after))
      saying.push(await region.innerText());
  }
  expect(saying, "live regions carrying the new total").toHaveLength(1);

  // To checkout and through it, by keyboard.
  await tabTo(page, "[data-fo-basket-checkout]");
  await page.keyboard.press("Enter");
  await page.waitForLoadState("domcontentloaded");
  await expectScreen(page, "recipient");
  await tabTo(page, 'button[value="sample"]');
  await page.keyboard.press("Enter");
  await page.waitForLoadState("domcontentloaded");
  await expect(page.locator("#co-fullName")).toHaveValue(
    SAMPLE.recipient.fields.fullName,
  );
  await submitByKeyboard(page, text(locale, "checkout.action.toYourCard"));
  await expectScreen(page, "card");
  await submitByKeyboard(page, text(locale, "checkout.action.toCard"));
  await expectScreen(page, "details");
  for (const [field, value] of [
    ["#co-email", SAMPLE.buyer.email],
    ["#co-buyerName", SAMPLE.buyer.buyerName],
  ] as const) {
    if ((await page.locator(field).inputValue()) === "") {
      await tabTo(page, field);
      await page.keyboard.type(value);
    }
  }
  if ((await page.locator("#co-residenceCountry").inputValue()) === "") {
    await tabTo(page, "#co-residenceCountry");
    await page.keyboard.type("United K");
  }
  await submitByKeyboard(page, text(locale, "checkout.action.toReview"));
  await expectScreen(page, "review");
  await submitByKeyboard(page, text(locale, "checkout.demo.place"));
  await expect(page).toHaveURL(/\/en-gb\/checkout\/done$/u);
  await expect(page.locator('[data-fo-confirmation="demo"]')).toBeVisible();
});

for (const locale of JOURNEY_LOCALES) {
  test.describe(`${locale}: basket baselines`, () => {
    test.use({ contextOptions: { reducedMotion: "reduce" } });

    test("the empty basket, two lines, and the second line's step 1 and step 2 (T-79)", async ({
      page,
    }, testInfo) => {
      if (testInfo.project.name === "e2e-mobile") {
        await page.setViewportSize({ width: 390, height: 844 });
      }
      const shoot = (name: string): Promise<void> =>
        shootStill(page, `basket-${locale}-${name}.png`, locale);
      await page.goto(`/${locale}/basket`);
      await expect(
        page.locator('[data-fo-basket-state="empty"]'),
      ).toBeVisible();
      await shoot("empty");
      await twoLines(page, locale);
      await shoot("lines");
      await walkTwoLines(page, locale, async (screen) => {
        if (screen === "recipient-2" || screen === "card-2")
          await shoot(screen);
      });
    });
  });
}
