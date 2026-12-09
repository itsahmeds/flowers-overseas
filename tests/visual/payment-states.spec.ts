/**
 * Spec 013 AC-34, the visual half (T-34; TASK-265): baselines of step 3 in `test` (ready, and
 * declined) and of each confirmation state of §5.3's table, desktop and mobile, in `en-gb`, `pl`
 * and the right-to-left pseudo-locale `ar-XB`.
 *
 * The surface is `/dev/components/payments/{locale}/{state}` (the page's own code over fixtures,
 * `tests/a11y/payment-states.spec.ts` says why), with Stripe.js served by the suites' double, so
 * the Element's frame is empty and the same on every run: Stripe's own frame is Stripe's to draw.
 * The shot is the state's `<main>`. A step 3 case waits for the pay button, which renders once
 * the Element has mounted; the declined case's alert takes focus, as on the page.
 */
import { expect, test } from "@playwright/test";

import {
  PAYMENT_HARNESS_STATES,
  STEP_THREE_STATES,
} from "../../src/app/(dev)/dev/components/payment-state-names";
import { settleImages } from "../support/settle-images.ts";
import { routeStripeJsDouble } from "../support/stripe-js-double";

const LOCALES = ["en-gb", "pl", "ar-XB"] as const;

const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
] as const;

test.use({ bypassCSP: true });

for (const locale of LOCALES) {
  for (const { name, viewport } of VIEWPORTS) {
    test(`payment states in ${locale} at ${String(viewport.width)}px match payment-${locale}-*-${name}`, async ({
      page,
    }) => {
      // Seven pages, each now waiting for its photograph, in one test.
      test.slow();
      await routeStripeJsDouble(page, { wallets: {}, delayMs: 0 });
      await page.setViewportSize(viewport);
      for (const state of PAYMENT_HARNESS_STATES) {
        const url = `/dev/components/payments/${locale}/${state}`;
        const response = await page.goto(url);
        expect(
          response?.status(),
          `${url} must be served; is ENABLE_DEV_UI=true on the target?`,
        ).toBe(200);
        if ((STEP_THREE_STATES as readonly string[]).includes(state)) {
          await expect(page.locator("[data-fo-pay-button]")).toBeVisible();
        }
        // The "Your order" card's photograph is a lazy media-origin image: without this it was
        // photographed as an empty box (TASK-574).
        await settleImages(page, "main");
        await expect(page.locator("main")).toHaveScreenshot(
          `payment-${locale}-${state}-${name}.png`,
        );
      }
    });
  }
}
