/**
 * Click targets (spec 004 §14 A-founder-2026-10-24a item 9, **AC-108**, T-114; TASK-398).
 *
 * Every press the buyer makes is one `activate()`, which counts it: a link, a button, a radio.
 * Typing does not count (item 9: "Typing and the provider's own authentication do not count"), so
 * text fields are filled and a `<select>` is chosen without a count, and the sample-details button
 * is never pressed (the details are typed). Each count is asserted as the one value the spec
 * gives, so an extra interstitial page between the home and the product page turns it red (T-114's
 * red run).
 *
 *  - **First visit** (no `fo_dest`), at 1440 × 900 and 390 × 844: the home's first card, then one
 *    country in the chooser, is the product page with its price (2); its primary action is
 *    checkout step 1 (3); at 390, the demo purchase completes in at most 7. Step 1 opens with no
 *    date chosen today, so "with a date selected" is its own test, marked as the known failure
 *    and escalated (item 9: the founder decides), and the purchase counts the date press.
 *  - **With `fo_dest`** and JavaScript on: the island points the card straight at the remembered
 *    country's product page, so each count is one lower (1, 2, at most 6).
 *
 * **Where it runs.** The product-page half runs on any origin, today's data included (the
 * database-less preview). The checkout half writes a draft and places a demo order, so it needs
 * the database-backed origin with `checkout.open` on for the country, `CHECKOUT_E2E_BASE_URL`, as
 * `tests/e2e/checkout-journey.spec.ts` does ("the open fixture" on CI's build, payment mocked by
 * the demo order); without it that half skips locally with the reason and fails in CI.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  type BrowserContext,
  type Locator,
  type Page,
  expect,
  test,
} from "@playwright/test";

import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples";

const CHECKOUT_ORIGIN = process.env.CHECKOUT_E2E_BASE_URL;
const IN_CI = process.env.CI === "true" || process.env.CI === "1";

/** The country the checkout origin opens (`ci.yml`'s data flip), as the chooser's value. */
const COUNTRY = "pl";
const SAMPLE = CHECKOUT_SAMPLES.PL;

/** Item 9's limits. */
const TO_PRODUCT = 2;
const TO_CHECKOUT = 3;
const TO_PAYMENT_MAX = 7;

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
] as const;

type Messages = Record<string, unknown>;

function text(key: string): string {
  const catalogue = JSON.parse(
    readFileSync(resolve(process.cwd(), "messages", "en.json"), "utf8"),
  ) as Messages;
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      catalogue,
    );
  if (typeof value !== "string") throw new Error(`no message ${key}`);
  return value;
}

/** A buyer's presses, counted. */
class Presses {
  count = 0;
  private readonly page: Page;

  constructor(page: Page) {
    this.page = page;
  }

  async activate(target: Locator): Promise<void> {
    this.count += 1;
    await target.click();
    await this.page.waitForLoadState("domcontentloaded");
  }

  /** The visible submit with this label: the form's own, or the sticky bar's on a phone. */
  async press(label: string): Promise<void> {
    await this.page.waitForLoadState("load");
    await this.activate(
      this.page
        .locator('button[type="submit"]:not([aria-hidden="true"])', {
          hasText: label,
        })
        .filter({ visible: true })
        .first(),
    );
  }
}

/** The first card of the home's first product grid. */
function firstCard(page: Page): Locator {
  return page.locator("[data-fo-home-grid] li a[href]").first();
}

async function remember(
  context: BrowserContext,
  origin: string,
): Promise<void> {
  await context.addCookies([{ name: "fo_dest", value: COUNTRY, url: origin }]);
}

/** From `/en` to a priced product page; returns the presses so far. */
async function toProduct(page: Page, remembered: boolean): Promise<Presses> {
  const presses = new Presses(page);
  await page.goto("/en");
  if (remembered) {
    // The island rewrites the chooser links after paint; the first card then names the country.
    await expect(firstCard(page)).toHaveAttribute(
      "href",
      /^\/en\/(?!choose-country\/)[a-z-]+\/product\//u,
    );
  } else {
    await expect(firstCard(page)).toHaveAttribute(
      "href",
      /\/choose-country\//u,
    );
  }
  await presses.activate(firstCard(page));
  if (!remembered) {
    await presses.activate(
      page
        .locator(`main [data-fo-choose-chip="${COUNTRY}"]`)
        .filter({ visible: true })
        .first(),
    );
  }
  await expect(page).toHaveURL(
    /\/en\/(?!choose-country\/)[a-z-]+\/product\/[a-z0-9-]+$/u,
  );
  await expect(page.locator("[data-fo-pdp-price]").first()).toContainText(
    /\d/u,
  );
  return presses;
}

/** The product page's primary action to checkout step 1, a date selected. */
async function toCheckout(page: Page, presses: Presses): Promise<void> {
  await presses.activate(
    page
      .locator('[data-fo-pdp-entry] button[value="checkout"]')
      .filter({ visible: true })
      .first(),
  );
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "recipient",
  );
}

/** Step 1's chosen date: none today, so the buyer presses one (AC-108's open clause). */
async function pickDate(page: Page, presses: Presses): Promise<void> {
  if ((await page.locator('input[name="deliveryDate"]:checked').count()) > 0) {
    return;
  }
  presses.count += 1;
  await page
    .locator('input[name="deliveryDate"]:not([disabled])')
    .first()
    .check({ force: true });
}

/** Steps 1 to 4 of the demo checkout, typing the sample, to the confirmation. */
async function toConfirmation(page: Page, presses: Presses): Promise<void> {
  await pickDate(page, presses);
  const fields = SAMPLE.recipient.fields;
  await page.locator("#co-fullName").fill(fields.fullName);
  await page.locator("#co-street").fill(fields.street);
  await page.locator("#co-postcode").fill(fields.postcode);
  await page.locator("#co-city").fill(fields.city);
  await page.locator("#co-phone").fill(fields.phone);
  const place = page.locator('input[name="placeKind"]');
  if (
    (await place.count()) > 0 &&
    (await page.locator('input[name="placeKind"]:checked').count()) === 0
  ) {
    await presses.activate(place.first());
  }
  await presses.press(text("checkout.action.toYourCard"));
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "card",
  );
  await page.locator("#co-cardMessage").fill("Happy birthday from far away");
  await presses.press(text("checkout.action.toCard"));
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "details",
  );
  if ((await page.locator("#co-email").inputValue()) === "") {
    await page.locator("#co-email").fill(SAMPLE.buyer.email);
  }
  if ((await page.locator("#co-buyerName").inputValue()) === "") {
    await page.locator("#co-buyerName").fill(SAMPLE.buyer.buyerName);
  }
  if ((await page.locator("#co-residenceCountry").inputValue()) === "") {
    await page
      .locator("#co-residenceCountry")
      .selectOption(SAMPLE.buyer.residenceCountry);
  }
  await presses.press(text("checkout.action.toReview"));
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "review",
  );
  await presses.press(text("checkout.demo.place"));
  await expect(page.locator('[data-fo-confirmation="demo"]')).toBeVisible();
}

// One run per viewport, set in each test: the mobile project would repeat the desktop's counts.
test.skip(
  ({ isMobile }) => isMobile,
  "viewports are set per test; the desktop project runs them once",
);

test.describe("AC-108, first visit: two to the product page with its price (today's data)", () => {
  for (const viewport of VIEWPORTS) {
    test(`${viewport.name}: card, then country`, async ({ page }) => {
      await page.setViewportSize(viewport);
      const presses = await toProduct(page, false);
      expect(presses.count).toBe(TO_PRODUCT);
    });
  }
});

test.describe("AC-108 on the checkout origin (the open fixture, payment mocked)", () => {
  if (CHECKOUT_ORIGIN === undefined && IN_CI) {
    throw new Error(
      "CHECKOUT_E2E_BASE_URL is not set: the e2e job must serve the database-backed origin (ci.yml, TASK-208)",
    );
  }
  test.skip(
    CHECKOUT_ORIGIN === undefined,
    "no database-backed origin: set CHECKOUT_E2E_BASE_URL (the e2e job in ci.yml does)",
  );
  if (CHECKOUT_ORIGIN !== undefined) test.use({ baseURL: CHECKOUT_ORIGIN });

  for (const viewport of VIEWPORTS) {
    test(`${viewport.name}, first visit: three to checkout step 1`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const presses = await toProduct(page, false);
      expect(presses.count).toBe(TO_PRODUCT);
      await toCheckout(page, presses);
      expect(presses.count).toBe(TO_CHECKOUT);
    });

    test(`${viewport.name}, with fo_dest: one to the product page, two to checkout`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize(viewport);
      await remember(context, CHECKOUT_ORIGIN ?? "");
      const presses = await toProduct(page, true);
      expect(presses.count).toBe(TO_PRODUCT - 1);
      await toCheckout(page, presses);
      expect(presses.count).toBe(TO_CHECKOUT - 1);
    });
  }

  test("step 1 opens with a date selected", async ({ page }) => {
    // Escalated to the founder (item 9; docs/tasks/TASK-398.md, Escalations): today step 1 opens
    // with no date chosen ("Pick any date"), so the buyer's date press is one more activation.
    // Marked as the known failure: when the date arrives selected this test passes, Playwright
    // reports it red, and the mark comes off.
    test.fail();
    const presses = await toProduct(page, false);
    await toCheckout(page, presses);
    await expect(
      page.locator('input[name="deliveryDate"]:checked'),
    ).toHaveCount(1, { timeout: 2_000 });
  });

  test("390, first visit: the demo purchase from /en in at most 7", async ({
    page,
  }) => {
    // Today 8 and 7: the step 1 date press is the one over (escalated with the test above).
    test.fail();
    await page.setViewportSize({ width: 390, height: 844 });
    const presses = await toProduct(page, false);
    await toCheckout(page, presses);
    await toConfirmation(page, presses);
    test.info().annotations.push({
      type: "activations",
      description: `first visit, 390: ${String(presses.count)}`,
    });
    expect(presses.count).toBeLessThanOrEqual(TO_PAYMENT_MAX);
  });

  test("390, with fo_dest: the demo purchase in at most 6", async ({
    page,
    context,
  }) => {
    // Today 8 and 7: the step 1 date press is the one over (escalated with the test above).
    test.fail();
    await page.setViewportSize({ width: 390, height: 844 });
    await remember(context, CHECKOUT_ORIGIN ?? "");
    const presses = await toProduct(page, true);
    await toCheckout(page, presses);
    await toConfirmation(page, presses);
    test.info().annotations.push({
      type: "activations",
      description: `with fo_dest, 390: ${String(presses.count)}`,
    });
    expect(presses.count).toBeLessThanOrEqual(TO_PAYMENT_MAX - 1);
  });
});
