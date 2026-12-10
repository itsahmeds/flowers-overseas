/**
 * QA sweep, persona (b): a buyer at the edges of the checkout (TASK-578, spec 001 §14 A15).
 *
 *  - a past date posted for step 1 is refused (spec 010 AC-19: only `deliveryWindow()`'s dates);
 *  - a card message of exactly 200 graphemes in Arabic, Hebrew and ZWJ emoji is accepted and shown
 *    whole on the review, and 201 is refused (spec 010 AC-10);
 *  - a currency cookie set mid-checkout changes nothing: the review and the confirmation keep the
 *    product page's currency and total (spec 010 AC-18, AC-15);
 *  - the back button after placing, and a second press of "Place", make no second order, and
 *    both end on the same confirmation (spec 010 AC-21);
 *  - a double submit of "Place" makes exactly one order (spec 010 AC-21).
 *
 * The order counts are read from the journeys job's own database (`QA_DATABASE_URL`), and the
 * file runs on one worker, so no other journey places an order in between.
 */
import { type Page, expect, test } from "@playwright/test";

import { PDP, expectScreen, press, text } from "../../support/checkout-e2e";
import {
  NO_QA_ORIGIN,
  QA_ORIGIN,
  buyerEmail,
  detailsStep,
  orderCount,
  recipientStep,
  reviewTotal,
} from "../../support/qa-sweep";

test.skip(QA_ORIGIN === undefined, NO_QA_ORIGIN);
if (QA_ORIGIN !== undefined) test.use({ baseURL: QA_ORIGIN });

const LOCALE = "en";

/** The screen once the page has settled: for a refusal, where no new screen will arrive. */
async function settledScreen(page: Page): Promise<string | null> {
  await page.waitForLoadState("networkidle");
  return page.locator("[data-fo-checkout]").getAttribute("data-fo-checkout");
}

/** From the product page to the review, with `message` on the card. */
async function toReview(
  page: Page,
  email: string,
  message = "See you soon",
): Promise<void> {
  const product = await page.goto(PDP[LOCALE]);
  expect(product?.status()).toBe(200);
  await page.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
  await page.waitForLoadState("domcontentloaded");
  await recipientStep(page);
  await press(page, text(LOCALE, "checkout.action.toYourCard"));
  await expectScreen(page, "card");
  await page.locator("#co-cardMessage").fill(message);
  await press(page, text(LOCALE, "checkout.action.toCard"));
  await expectScreen(page, "details");
  await detailsStep(page, email);
  await press(page, text(LOCALE, "checkout.action.toReview"));
  await expectScreen(page, "review");
}

function reference(page: Page) {
  return page.locator("[data-fo-confirmation] [data-fo-reference]").first();
}

/** `n` graphemes: Arabic and Hebrew letters, a family emoji (one ZWJ sequence) and a flower. */
function graphemes(n: number): string {
  const pool = ["م", "ر", "ح", "ب", "ש", "ל", "ו", "ם", "👩‍👩‍👧", "🌷", " "];
  return Array.from({ length: n }, (_, i) => pool[i % pool.length]).join("");
}

test("a past delivery date posted for step 1 is refused (spec 010 AC-19)", async ({
  page,
}) => {
  test.slow();
  const product = await page.goto(PDP[LOCALE]);
  expect(product?.status()).toBe(200);
  await page.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
  await page.waitForLoadState("domcontentloaded");
  await recipientStep(page);
  // Every field is valid now, so the date is the one reason left to refuse the step.
  const yesterday = new Date(Date.now() - 86_400_000)
    .toISOString()
    .slice(0, 10);
  // The browser's own form, with its first open date rewritten to yesterday: what a stale tab or
  // a hand-made post sends.
  await page
    .locator('input[name="deliveryDate"]:not([disabled])')
    .first()
    .evaluate((input, value) => {
      (input as HTMLInputElement).value = value;
      (input as HTMLInputElement).checked = true;
    }, yesterday);
  await expect(
    page.locator('input[name="deliveryDate"]:checked'),
    "the tampered date is the checked one",
  ).toHaveValue(yesterday);
  await press(page, text(LOCALE, "checkout.action.toYourCard"));
  expect(await settledScreen(page), "the step after a past date").toBe(
    "recipient",
  );
});

test("a 200-grapheme card message in Arabic, Hebrew and emoji is kept whole; 201 is refused (spec 010 AC-10)", async ({
  page,
}) => {
  test.slow();
  const exact = graphemes(200);
  await toReview(page, buyerEmail("b-card"), exact);
  await expect(page.locator("[data-fo-review]")).toContainText(exact.trim());

  // Back to the card step with one more grapheme.
  const card = await page.goto(`/${LOCALE}/checkout?step=card`);
  expect(card?.status()).toBe(200);
  await expectScreen(page, "card");
  await page.locator("#co-cardMessage").fill(graphemes(201));
  await press(page, text(LOCALE, "checkout.action.toCard"));
  expect(await settledScreen(page), "the step after 201 graphemes").toBe(
    "card",
  );
});

test("a currency cookie set mid-checkout changes neither the review's total nor the confirmation's (spec 010 AC-18, AC-15)", async ({
  page,
  context,
}) => {
  test.slow();
  await toReview(page, buyerEmail("b-currency"));
  const review = page.locator("[data-fo-review]");
  const before = (await review.innerText()).trim();
  const total = await reviewTotal(page);
  const url = new URL(QA_ORIGIN ?? "http://localhost:3100");
  for (const currency of ["GBP", "USD"]) {
    await context.addCookies([
      { name: "fo_currency", value: currency, domain: url.hostname, path: "/" },
    ]);
    await page.reload();
    await expectScreen(page, "review");
    expect(
      (await review.innerText()).trim(),
      `the review after fo_currency=${currency}`,
    ).toBe(before);
    expect(
      await reviewTotal(page),
      `the total after fo_currency=${currency}`,
    ).toBe(total);
  }
  await press(page, text(LOCALE, "checkout.demo.place"));
  await expect(reference(page)).toBeVisible();
  await expect(
    page.locator("[data-fo-confirmation]"),
    "the confirmation states the review's total",
  ).toContainText(total);
});

test("the back button after placing, and placing again, make no second order (spec 010 AC-21)", async ({
  page,
}) => {
  test.slow();
  await toReview(page, buyerEmail("b-back"));
  const count = await orderCount();
  await press(page, text(LOCALE, "checkout.demo.place"));
  await expect(reference(page)).toBeVisible();
  const first = await reference(page).innerText();
  expect(await orderCount(), "orders after placing once").toBe(count + 1);

  await page.goBack();
  await page.waitForLoadState("domcontentloaded");
  const place = page
    .locator('button[type="submit"]:not([aria-hidden="true"])', {
      hasText: text(LOCALE, "checkout.demo.place"),
    })
    .filter({ visible: true });
  if ((await place.count()) > 0) {
    await place.first().click();
    await page.waitForLoadState("domcontentloaded");
    await expect(reference(page)).toBeVisible();
    expect(
      await reference(page).innerText(),
      "the confirmation after placing again",
    ).toBe(first);
  }
  expect(await orderCount(), "orders after back and place again").toBe(
    count + 1,
  );
});

test("a double submit of Place makes exactly one order (spec 010 AC-21)", async ({
  page,
}) => {
  test.slow();
  await toReview(page, buyerEmail("b-double"));
  const count = await orderCount();
  await page.waitForLoadState("load");
  const place = page
    .locator('button[type="submit"]:not([aria-hidden="true"])', {
      hasText: text(LOCALE, "checkout.demo.place"),
    })
    .filter({ visible: true })
    .first();
  await place.dblclick();
  await page.waitForLoadState("domcontentloaded");
  await expect(reference(page)).toBeVisible();
  expect(await orderCount(), "orders after a double click").toBe(count + 1);
});
