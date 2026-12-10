/**
 * The card message typed on the product page goes to checkout step 2 by POST and never into a URL
 * (spec 009 §14 A-orchestrator-2026-12-10d, AC-39, AC-40; -10k, AC-41; spec 010 §14
 * A-orchestrator-2026-12-10e, AC-109; `product-{desktop,mobile}.dc.html` and
 * `checkout-{desktop,mobile}.dc.html` `d1210`; TASK-627), against the database-backed origin
 * (`tests/support/checkout-e2e.ts`), whose Poland is `preview` with the demo entry.
 *
 *  - **T-46 / T-109 (browser half).** In `en-gb` and `pl`, with JavaScript on and off: the
 *    message "Alles Gute, Oma ł 👨‍👩‍👧" is typed, a buy control is pressed (the flow's at 1440, the
 *    docked bar's at 390), exactly one POST reaches the start route with `cardMessage` equal to the
 *    typed text in NFC, no request URL of the session holds the message or the name
 *    `cardMessage`, and step 2 opens with it in the card field.
 *  - **T-47.** At 390 × 844 and 1440 × 900: the card fieldset's top lies below the date picker's
 *    bottom and above the first in-flow buy control's top; `product.card.carried` sits directly
 *    under the textarea; at 390 the bar's action is inside the first viewport on load.
 *  - **T-48 (the `preview` fixture).** "Try a demo order" in the flow and the bar, the state line,
 *    and no "Add to basket" anywhere. The `live` fixtures (all booked, one date) and the update
 *    control's 303 need a `live` destination, which no e2e origin serves: they are proven at the
 *    render and route level (`tests/unit/pdp-buy-controls.test.tsx`,
 *    `tests/unit/product-select.test.ts`).
 */
import { type Page, type Request, expect, test } from "@playwright/test";

import {
  CHECKOUT_ORIGIN,
  type CheckoutLocale,
  JOURNEY_LOCALES,
  NO_ORIGIN_REASON,
  PDP,
  applySample,
  expectScreen,
  press,
  text,
} from "../support/checkout-e2e";

test.skip(CHECKOUT_ORIGIN === undefined, NO_ORIGIN_REASON);
if (CHECKOUT_ORIGIN !== undefined) test.use({ baseURL: CHECKOUT_ORIGIN });

test.beforeEach(({}, testInfo) => {
  // Every case sets its own viewport: run once, in e2e-desktop.
  test.skip(
    testInfo.project.name !== "e2e-desktop",
    "viewport-explicit cases; run once, in e2e-desktop",
  );
});

const MESSAGE = "Alles Gute, Oma ł 👨‍👩‍👧";
const START = "/api/checkout/start";
const PHONE = { width: 390, height: 844 } as const;
const WIDE = { width: 1440, height: 900 } as const;

/** Every request the page makes from now on, URL and body. */
function capture(page: Page): Request[] {
  const seen: Request[] = [];
  page.on("request", (request) => seen.push(request));
  return seen;
}

/** The body fields of a form post. */
function formFields(request: Request): URLSearchParams {
  return new URLSearchParams(request.postData() ?? "");
}

async function typeMessage(page: Page): Promise<void> {
  const field = page.locator("#pdp-card-message");
  await field.fill(MESSAGE);
  await expect(field).toHaveValue(MESSAGE);
}

/** Step 1 with the sample, then on to step 2 ("Your card"). */
async function toStepTwo(page: Page, locale: CheckoutLocale): Promise<void> {
  await expectScreen(page, "recipient");
  await applySample(page);
  await press(page, text(locale, "checkout.action.toYourCard"));
  await expectScreen(page, "card");
}

for (const javaScript of [true, false] as const) {
  test.describe(`T-46 / T-109: the message reaches step 2 by POST only, JavaScript ${javaScript ? "on" : "off"}`, () => {
    test.use({ javaScriptEnabled: javaScript });

    for (const locale of JOURNEY_LOCALES) {
      for (const [where, viewport, control] of [
        [
          "the flow's demo button",
          WIDE,
          '[data-fo-pdp-entry] button[value="checkout"]',
        ],
        [
          "the docked bar's demo button",
          PHONE,
          '[data-fo-action-bar] button[value="checkout"]',
        ],
      ] as const) {
        test(`${locale}: ${where}`, async ({ page }) => {
          await page.setViewportSize(viewport);
          const seen = capture(page);
          const response = await page.goto(PDP[locale]);
          expect(response?.status()).toBe(200);
          await typeMessage(page);
          await page.locator(control).click();
          await page.waitForLoadState("domcontentloaded");

          const posts = seen.filter(
            (request) => new URL(request.url()).pathname === START,
          );
          expect(posts).toHaveLength(1);
          expect(posts[0]?.method()).toBe("POST");
          const body = formFields(posts[0] as Request);
          expect(body.get("cardMessage")).toBe(MESSAGE.normalize("NFC"));
          expect(body.get("then")).toBe("checkout");

          await toStepTwo(page, locale);
          await expect(page.locator("#co-cardMessage")).toHaveValue(MESSAGE);

          for (const request of seen) {
            const url = decodeURIComponent(request.url());
            expect(url, request.url()).not.toContain("Oma");
            expect(url, request.url()).not.toContain("cardMessage");
          }
          expect(decodeURIComponent(page.url())).not.toContain("Oma");
        });
      }
    }
  });
}

test("T-109: with nothing typed, step 2 opens with an empty card field", async ({
  page,
}) => {
  await page.setViewportSize(WIDE);
  await page.goto(PDP["en-gb"]);
  await page.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
  await page.waitForLoadState("domcontentloaded");
  await toStepTwo(page, "en-gb");
  await expect(page.locator("#co-cardMessage")).toHaveValue("");
});

for (const viewport of [PHONE, WIDE] as const) {
  test(`T-47 at ${String(viewport.width)}: the card field between the dates and the buy buttons, the carried line under it`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(PDP["en-gb"]);
    const box = async (selector: string) => {
      const found = await page.locator(selector).first().boundingBox();
      expect(found, selector).not.toBeNull();
      return found ?? { x: 0, y: 0, width: 0, height: 0 };
    };
    // Measured before any scroll: the bar's action is in the first viewport on load (AC-40).
    if (viewport === PHONE) {
      const action = await box('[data-fo-action-bar] button[value="checkout"]');
      expect(action.y).toBeGreaterThanOrEqual(0);
      expect(action.y + action.height).toBeLessThanOrEqual(viewport.height);
    }
    const picker = await box("[data-fo-picker-state]");
    const card = await box("[data-fo-pdp-card]");
    const firstBuy = await box('[data-fo-pdp-entry] button[type="submit"]');
    expect(card.y).toBeGreaterThanOrEqual(picker.y + picker.height - 0.5);
    expect(card.y + card.height).toBeLessThanOrEqual(firstBuy.y + 0.5);
    // In DOM order the textarea precedes every buy control, the bar's included.
    const order = await page.evaluate(() => {
      const field = document.querySelector("#pdp-card-message");
      const controls = [...document.querySelectorAll('button[name="then"]')];
      return (
        field !== null &&
        controls.length > 0 &&
        controls.every(
          (control) =>
            (field.compareDocumentPosition(control) &
              Node.DOCUMENT_POSITION_FOLLOWING) !==
            0,
        )
      );
    });
    expect(order).toBe(true);
    // `product.card.carried` directly under the textarea, at the start of the counter's row.
    const field = await box("#pdp-card-message");
    const carried = await box("#pdp-card-message-note");
    const counter = await box("#pdp-card-message-count");
    await expect(page.locator("#pdp-card-message-note")).toHaveText(
      text("en-gb", "product.card.carried"),
    );
    expect(carried.y).toBeGreaterThanOrEqual(field.y + field.height);
    expect(carried.y).toBeLessThanOrEqual(field.y + field.height + 12);
    expect(carried.x).toBeLessThan(counter.x);
  });
}

test("T-48, preview: “Try a demo order” in the flow and the bar, the state line, and no “Add to basket”", async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await page.goto(PDP["en-gb"]);
  await expect(
    page.locator('[data-fo-pdp-entry] button[name="then"]'),
  ).toHaveText([text("en-gb", "product.entry.demo")]);
  await expect(
    page.locator('[data-fo-action-bar] button[name="then"]'),
  ).toHaveText([text("en-gb", "product.entry.demo")]);
  await expect(page.locator('button[value="basket"]')).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText(
    text("en-gb", "product.entry.addToBasket"),
  );
  await expect(page.locator("main")).toContainText(
    text("en-gb", "delivery.picker.preview").replace(
      "{inCountry}",
      "in Poland",
    ),
  );
});
