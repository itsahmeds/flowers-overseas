/**
 * Step 3's express panel at 390 px: the layout shift it causes (spec 013 §14 A-founder-2026-10-25a
 * X.2 "no layout shift", X.9, AC-62's layout-shift half, T-62; design gap G5; TASK-422).
 *
 * Three paths, each from a fresh load of step 3 with Stripe.js replaced by its double
 * (`tests/support/stripe-js-double.ts`):
 *
 *  1. **Wallet ready** (AC-62): the space reserved while the element loads is the space the
 *     buttons take, so nothing moves: the cumulative layout shift is 0.
 *  2. **No wallet, known before the first paint**: a browser with neither Apple Pay nor the
 *     Payment Request API (Firefox on a desktop) can show no wallet the flags allow, so the
 *     panel and its divider never paint, Stripe.js is not loaded, and nothing moves.
 *  3. **No wallet, known only after load**: the browser could show one, and Stripe answers none.
 *     The panel and the divider are removed (G5, the founder's delegated answer of 2026-12-01);
 *     the form below moves up by exactly the panel's height, once. The test records the shift and
 *     its distance for the founder's decision and asserts that it is that one move and no more.
 *
 * **Where it runs.** Step 3 in `test` mode needs a database-backed origin with Stripe test keys
 * and the express flags on (`tests/support/express-e2e-flags.sql`). The `e2e` job of `ci.yml`
 * serves one on port 3200; `EXPRESS_E2E_BASE_URL` names it. Without it the suite is skipped
 * locally with the reason, and fails in CI. Until TASK-266 marks a Stripe card method available,
 * no `test` step 3 renders the panel, and the suite is skipped with that reason (the measurement
 * in TASK-422's brief was taken with the registry flipped locally).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { type Page, expect, test } from "@playwright/test";

import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples";
import { PAYMENT_METHODS } from "../../src/config/payment-methods";
import { routeStripeJsDouble } from "../support/stripe-js-double";

const ORIGIN = process.env.EXPRESS_E2E_BASE_URL;
const IN_CI = process.env.CI === "true" || process.env.CI === "1";

if (ORIGIN === undefined && IN_CI) {
  throw new Error(
    "EXPRESS_E2E_BASE_URL is not set: the e2e job must serve the test-mode origin (ci.yml, TASK-422)",
  );
}

test.skip(
  ORIGIN === undefined,
  "no test-mode origin: set EXPRESS_E2E_BASE_URL (the e2e job in ci.yml does)",
);
if (ORIGIN !== undefined) test.use({ baseURL: ORIGIN });

// Step 3 prepares the Element only with a card method Stripe settles. Every row of the registry
// is `available: false` until the Stripe account exists (TASK-266), so until that data flip no
// test checkout can render the panel: the suite says so instead of failing on an absent subject.
test.skip(
  !PAYMENT_METHODS.some(
    (method) =>
      method.kind === "card" &&
      method.available &&
      method.processor === "stripe",
  ),
  "no Stripe card method is available in src/config/payment-methods.ts until TASK-266",
);

const PDP = "/en-gb/poland/product/amber-hour";
const STEP_THREE = "/en-gb/checkout";
const SAMPLE = CHECKOUT_SAMPLES.PL;
const READY = { googlePay: true, link: true } as const;
const NONE = { googlePay: false, link: false } as const;

function label(key: string): string {
  const catalogue = JSON.parse(
    readFileSync(resolve(process.cwd(), "messages", "en.json"), "utf8"),
  ) as Record<string, unknown>;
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

async function press(page: Page, text: string): Promise<void> {
  await page.waitForLoadState("load");
  await page
    .locator('button[type="submit"]:not([aria-hidden="true"])', {
      hasText: text,
    })
    .filter({ visible: true })
    .first()
    .click();
  await page.waitForLoadState("domcontentloaded");
}

/** Product page to step 3 with the sample recipient, then step 3 loaded afresh. */
async function freshStepThree(page: Page): Promise<void> {
  await page.goto(PDP);
  await page.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
  await page.waitForLoadState("domcontentloaded");
  // `test` mode offers no sample button: the recipient is typed.
  for (const [field, value] of Object.entries(SAMPLE.recipient.fields)) {
    await page.locator(`#co-${field}`).fill(value);
  }
  if (
    (await page.locator('input[name="deliveryDate"]:checked').count()) === 0
  ) {
    await page
      .locator('input[name="deliveryDate"]:not([disabled])')
      .first()
      .check({ force: true });
  }
  await press(page, label("checkout.action.toYourCard"));
  await page.locator("#co-cardMessage").fill("Happy birthday");
  await press(page, label("checkout.action.toCard"));
  await expect(page.locator("[data-fo-checkout]")).toHaveAttribute(
    "data-fo-checkout",
    "details",
  );
  // The measured load: a new document at 390 px, so the observer sees it from the first paint.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(STEP_THREE);
  await page.waitForLoadState("load");
}

/** Every layout shift from the first paint, with how far each moved node travelled. */
async function recordShifts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const store = window as unknown as {
      __foExpressShifts: { value: number; px: number }[];
    };
    store.__foExpressShifts = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: readonly {
            previousRect: DOMRectReadOnly;
            currentRect: DOMRectReadOnly;
          }[];
        };
        if (shift.hadRecentInput) continue;
        const px = Math.max(
          0,
          ...(shift.sources ?? []).map((source) =>
            Math.abs(source.currentRect.y - source.previousRect.y),
          ),
        );
        store.__foExpressShifts.push({ value: shift.value, px });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

interface Measured {
  readonly cls: number;
  readonly px: number;
  readonly entries: number;
}

async function measured(page: Page): Promise<Measured> {
  // One frame more than the double's delay and React's commit, so a late shift is seen.
  await page.waitForTimeout(1_000);
  return page.evaluate(() => {
    const shifts =
      (
        window as unknown as {
          __foExpressShifts?: { value: number; px: number }[];
        }
      ).__foExpressShifts ?? [];
    return {
      cls: shifts.reduce((total, shift) => total + shift.value, 0),
      px: Math.max(0, ...shifts.map((shift) => shift.px)),
      entries: shifts.length,
    };
  });
}

test.describe("step 3's express panel at 390 px (AC-62, G5)", () => {
  test.beforeEach(({ browserName }, testInfo) => {
    test.skip(
      browserName !== "chromium" || testInfo.project.name !== "e2e-mobile",
      "measured once, at 390 px",
    );
  });

  test("wallet ready: the reserved space is the buttons' space, no shift (AC-62)", async ({
    page,
  }, testInfo) => {
    await routeStripeJsDouble(page, { wallets: READY, delayMs: 600 });
    await recordShifts(page);
    await freshStepThree(page);
    await expect(page.locator("[data-fo-express]")).toHaveAttribute(
      "data-fo-express",
      "ready",
    );
    await expect(page.locator("[data-fo-express-or]")).toBeVisible();
    const result = await measured(page);
    testInfo.annotations.push({
      type: "layout-shift",
      description: `ready: CLS ${String(result.cls)}, ${String(result.px)} px`,
    });
    expect(result.cls).toBe(0);
  });

  test("no wallet, known before the first paint: the panel never paints, no shift", async ({
    page,
  }, testInfo) => {
    // Firefox on a desktop: no Apple Pay session and no Payment Request API.
    await page.addInitScript(() => {
      const scope = window as unknown as Record<string, unknown>;
      delete scope["PaymentRequest"];
      delete scope["ApplePaySession"];
    });
    await routeStripeJsDouble(page, { wallets: NONE, delayMs: 600 });
    await recordShifts(page);
    await freshStepThree(page);
    await expect(page.locator("[data-fo-express]")).toBeHidden();
    await expect(page.locator("[data-fo-express-or]")).toBeHidden();
    const result = await measured(page);
    testInfo.annotations.push({
      type: "layout-shift",
      description: `no wallet before paint: CLS ${String(result.cls)}, ${String(result.px)} px`,
    });
    expect(result.cls).toBe(0);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __foStripeLoads?: number }).__foStripeLoads ??
          0,
      ),
    ).toBe(0);
  });

  test("no wallet, known after load: one move, by the panel's own block (G5)", async ({
    page,
  }, testInfo) => {
    await routeStripeJsDouble(page, { wallets: NONE, delayMs: 600 });
    await recordShifts(page);
    await page.addInitScript(() => {
      // At the first layout: where the panel starts, and where the content after its divider
      // (the account row or the details form) starts.
      document.addEventListener("DOMContentLoaded", () => {
        const panel = document.querySelector("[data-fo-express]");
        const next = document.querySelector(
          "[data-fo-express-area]",
        )?.nextElementSibling;
        (window as unknown as { __foTops?: number[] }).__foTops = [
          panel?.getBoundingClientRect().top ?? -1,
          next?.getBoundingClientRect().top ?? -1,
        ];
      });
    });
    await freshStepThree(page);
    await expect(page.locator("[data-fo-express]")).toBeHidden();
    await expect(page.locator("[data-fo-express-or]")).toBeHidden();
    const result = await measured(page);
    const [panelTop = -1, nextTop = -1, nextAfter = -1] = await page.evaluate(
      () => [
        ...((window as unknown as { __foTops?: number[] }).__foTops ?? []),
        document
          .querySelector("[data-fo-express-area]")
          ?.nextElementSibling?.getBoundingClientRect().top ?? -1,
      ],
    );
    const moved = Math.round(nextTop - nextAfter);
    testInfo.annotations.push({
      type: "layout-shift",
      description: `no wallet after load: CLS ${String(result.cls)}, content below moved up ${String(moved)} px`,
    });
    // One shift, and the content below lands exactly where the panel began: nothing else moved.
    expect(result.entries).toBe(1);
    expect(Math.round(nextAfter)).toBe(Math.round(panelTop));
  });
});
