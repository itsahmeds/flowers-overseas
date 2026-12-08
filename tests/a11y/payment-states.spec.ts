/**
 * Spec 013 AC-34, the axe half (T-34; TASK-265): zero serious or critical violations on step 3 in
 * `test` (ready, and declined) and on each confirmation state of §5.3's table, in `en-gb`, `en`,
 * `de` and `pl`.
 *
 * The surface is `/dev/components/payments/{locale}/{state}`, which draws each state with the
 * page's own code over fixtures: no Stripe account exists, so no database-backed origin can reach
 * a `test` step 3 or a paid confirmation until TASK-266. Stripe.js is the suites' double
 * (`tests/support/stripe-js-double.ts`), and the step 3 cases wait for the pay button, which the
 * panel renders only once the Element has mounted. The route exists only where
 * `ENABLE_DEV_UI=true` (the preview these suites run against), so the status is asserted first.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import {
  PAYMENT_HARNESS_STATES,
  STEP_THREE_STATES,
} from "../../src/app/(dev)/dev/components/payment-state-names";
import { routeStripeJsDouble } from "../support/stripe-js-double";

const BLOCKING_IMPACTS = new Set(["serious", "critical"]);
const LOCALES = ["en-gb", "en", "de", "pl"] as const;

test.use({ bypassCSP: true });

for (const locale of LOCALES) {
  for (const state of PAYMENT_HARNESS_STATES) {
    test(`${locale} ${state} has no serious or critical accessibility violations`, async ({
      page,
    }, testInfo) => {
      await routeStripeJsDouble(page, { wallets: {}, delayMs: 0 });
      const url = `/dev/components/payments/${locale}/${state}`;
      const response = await page.goto(url);
      expect(
        response?.status(),
        `${url} must be served; is ENABLE_DEV_UI=true on the target?`,
      ).toBe(200);
      if ((STEP_THREE_STATES as readonly string[]).includes(state)) {
        await expect(page.locator("[data-fo-pay-button]")).toBeVisible();
      }

      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      await testInfo.attach(`axe-results_${locale}_${state}.json`, {
        body: JSON.stringify(results.violations, null, 2),
        contentType: "application/json",
      });

      const blocking = results.violations
        .filter(
          (violation) =>
            typeof violation.impact === "string" &&
            BLOCKING_IMPACTS.has(violation.impact),
        )
        .map((violation) => violation.id)
        .sort();
      expect(blocking).toEqual([]);
    });
  }
}
