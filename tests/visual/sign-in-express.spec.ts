/**
 * The sign-in and express gates, visual half (spec 018 AC-74, spec 013 AC-62, spec 010 AC-108;
 * T-74, T-62, T-108; TASK-424): baselines, desktop and mobile, in `en-gb`, `pl` and the
 * right-to-left pseudo-locale `ar-XB`, of
 *
 *  - the Google and Apple account states (`/dev/components/spec-018/{locale}/{surface}`): the
 *    signed-out account page with both buttons, `confirm-email`, `provider-error`,
 *    `account/details` with "Your emails" and "How you sign in", and the add-email confirm page
 *    with and without the session;
 *  - step 2 and step 3 (guest without and with the provider row, signed in), and step 3 with the
 *    express panel ready, refused and absent (`/dev/components/checkout-steps/{locale}/{state}`).
 *
 * The surfaces are the real views over fixtures (`tests/a11y/sign-in-express.spec.ts` says why),
 * with Stripe.js served by the suites' double, so the element's frame is the same on every run:
 * Stripe's own buttons are Stripe's to draw. The shot is the surface's `<main>`.
 */
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { SPEC_018_SIGN_IN_SURFACES } from "../../src/app/(dev)/dev/components/spec-018/surfaces.ts";
import {
  confirmWithWallet,
  routeStripeJsDouble,
} from "../support/stripe-js-double.ts";

const LOCALES = ["en-gb", "pl", "ar-XB"] as const;

/** Keeps the phone's total bar from painting over a step taller than the viewport. */
const STATIC_TOTAL_BAR = fileURLToPath(
  new URL("./static-total-bar.css", import.meta.url),
);

const VIEWPORTS = [
  { name: "desktop", viewport: { width: 1440, height: 900 } },
  { name: "mobile", viewport: { width: 390, height: 844 } },
] as const;

/** Step 2 and the three step 3 screens without the panel (spec 010 AC-108). */
const STEPS = [
  "card",
  "details-guest",
  "details-providers",
  "details-signed-in",
] as const;

/** The express panel's states, by the wallets the double reports (spec 013 AC-62). */
const EXPRESS = {
  ready: { googlePay: true, link: true },
  refused: { googlePay: true, link: true },
  absent: {},
} as const;

test.use({ bypassCSP: true });

async function served(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(
    response?.status(),
    `${path} must be served; is ENABLE_DEV_UI=true on the target?`,
  ).toBe(200);
}

for (const locale of LOCALES) {
  for (const { name, viewport } of VIEWPORTS) {
    test(`sign-in states in ${locale} at ${String(viewport.width)}px match sign-in-${locale}-*-${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      for (const surface of SPEC_018_SIGN_IN_SURFACES) {
        await served(page, `/dev/components/spec-018/${locale}/${surface}`);
        await expect(page.locator("main")).toHaveScreenshot(
          `sign-in-${locale}-${surface}-${name}.png`,
        );
      }
    });

    test(`checkout steps 2 and 3 in ${locale} at ${String(viewport.width)}px match checkout-step-${locale}-*-${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      for (const state of STEPS) {
        await served(page, `/dev/components/checkout-steps/${locale}/${state}`);
        await expect(page.locator("main")).toHaveScreenshot(
          `checkout-step-${locale}-${state}-${name}.png`,
          { stylePath: STATIC_TOTAL_BAR },
        );
      }
    });

    for (const [state, wallets] of Object.entries(EXPRESS)) {
      test(`step 3 with the express panel ${state} in ${locale} at ${String(viewport.width)}px matches checkout-express-${locale}-${state}-${name}`, async ({
        page,
      }) => {
        await routeStripeJsDouble(page, { wallets, delayMs: 0 });
        await page.setViewportSize(viewport);
        await served(
          page,
          `/dev/components/checkout-steps/${locale}/details-express`,
        );
        await expect(page.locator("[data-fo-express]")).toHaveAttribute(
          "data-fo-express",
          state === "absent" ? "none" : "ready",
        );
        if (state === "refused") {
          await confirmWithWallet(page);
          await expect(
            page.locator('[data-fo-express-notice="price"]'),
          ).toBeFocused();
        }
        await expect(page.locator("main")).toHaveScreenshot(
          `checkout-express-${locale}-${state}-${name}.png`,
          { stylePath: STATIC_TOTAL_BAR },
        );
      });
    }
  }
}
