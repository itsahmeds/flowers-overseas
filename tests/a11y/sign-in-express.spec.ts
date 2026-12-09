/**
 * The sign-in and express gates, axe and target half (spec 018 AC-74, spec 013 AC-62, spec 010
 * AC-108; T-74, T-62, T-108 browser halves; TASK-424). Zero serious or critical axe violations
 * (WCAG 2.0/2.1 A and AA) on:
 *
 *  - **the Google and Apple account states**, in `en-gb` and `pl` (AC-74): the signed-out
 *    account page with both buttons, its `confirm-email` and `provider-error` states,
 *    `account/details` with "Your emails" and "How you sign in", and the add-email confirm page
 *    with and without the session (`/dev/components/spec-018/{locale}/{surface}`);
 *  - **step 2 and step 3** in `en-gb`, `en`, `de` and `pl` (AC-108): "Your card", and "Your
 *    details" for a guest without the provider row, a guest with it, and a signed-in buyer;
 *  - **step 3 with the express panel** in the same four locales (AC-62): ready (a wallet ready),
 *    refused (X.4's price refusal after the wallet's sheet, its notice focused), and absent (no
 *    wallet ready, the panel and its divider removed) (`/dev/components/checkout-steps/…`).
 *
 * **Targets.** Each provider button, on the account page and in step 3's account row, is at least
 * 44 px high and has exactly its catalogue name as its accessible name (AC-74); the refusal's
 * "Continue at" button is at least 44 px high.
 *
 * The preview has no database, so these are the real views over fixtures (`ENABLE_DEV_UI=true`);
 * Stripe.js is the suites' double, which decides whether a wallet is ready.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

import { CHECKOUT_STEP_STATES } from "../../src/app/(dev)/dev/components/checkout-step-names.ts";
import {
  SPEC_018_SIGN_IN_SURFACES,
  spec018FixturePath,
} from "../../src/app/(dev)/dev/components/spec-018/surfaces.ts";
import {
  confirmWithWallet,
  routeStripeJsDouble,
} from "../support/stripe-js-double.ts";

const ACCOUNT_LOCALES = ["en-gb", "pl"] as const;
const CHECKOUT_LOCALES = ["en-gb", "en", "de", "pl"] as const;
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const BLOCKING = new Set(["serious", "critical"]);
const TARGET_MIN = 44;

/** The express panel's three states, by the wallets the double reports. */
const EXPRESS_STATES = {
  ready: { googlePay: true, link: true },
  refused: { googlePay: true, link: true },
  absent: {},
} as const;

const catalogues = new Map<string, Record<string, unknown>>();

/** The catalogue value of `key` for `locale` (`en-gb` reads `en`, as the app's fallback does). */
function text(locale: string, key: string): string {
  const file = locale === "pl" || locale === "de" ? locale : "en";
  const catalogue =
    catalogues.get(file) ??
    (JSON.parse(
      readFileSync(resolve(process.cwd(), "messages", `${file}.json`), "utf8"),
    ) as Record<string, unknown>);
  catalogues.set(file, catalogue);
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

async function served(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(
    response?.status(),
    `${path} must be served; is ENABLE_DEV_UI=true on the target?`,
  ).toBe(200);
}

/** The serious and critical violations' ids; the full report is attached. */
async function blocking(
  page: Page,
  name: string,
  attach: (name: string, body: string) => Promise<void>,
): Promise<string[]> {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  await attach(
    `axe-${name.replaceAll("/", "_")}.json`,
    JSON.stringify(results.violations, null, 2),
  );
  return results.violations
    .filter(
      (violation) =>
        typeof violation.impact === "string" && BLOCKING.has(violation.impact),
    )
    .map((violation) => violation.id)
    .sort();
}

/** The rendered height of `target`, in CSS pixels. */
async function height(target: Locator): Promise<number> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("the target is not rendered");
  return box.height;
}

/** Each provider button: one, named exactly by its catalogue value, at least 44 px high. */
async function expectProviderTargets(page: Page, locale: string) {
  for (const key of ["continueGoogle", "continueApple"]) {
    const name = text(locale, `auth.account.${key}`);
    const button = page.getByRole("button", { name, exact: true });
    await expect(button).toHaveCount(1);
    expect(await height(button), name).toBeGreaterThanOrEqual(TARGET_MIN);
  }
}

/** Step 3 with the express panel in `state`, once the double has answered. */
async function expressStep(
  page: Page,
  locale: string,
  state: keyof typeof EXPRESS_STATES,
): Promise<void> {
  await routeStripeJsDouble(page, {
    wallets: EXPRESS_STATES[state],
    delayMs: 0,
  });
  await served(
    page,
    `/dev/components/checkout-steps/${locale}/details-express`,
  );
  if (state === "absent") {
    await expect(page.locator('[data-fo-express="none"]')).toBeAttached();
    return;
  }
  await expect(page.locator('[data-fo-express="ready"]')).toBeVisible();
  if (state === "refused") {
    await confirmWithWallet(page);
    await expect(
      page.locator('[data-fo-express-notice="price"]'),
    ).toBeFocused();
  }
}

test.use({ bypassCSP: true });

for (const locale of ACCOUNT_LOCALES) {
  test.describe(`sign-in states in ${locale} (spec 018 AC-74)`, () => {
    for (const surface of SPEC_018_SIGN_IN_SURFACES) {
      const path = spec018FixturePath(locale, surface);
      test(`${path} has no serious or critical violations`, async ({
        page,
      }, testInfo) => {
        await served(page, path);
        expect(
          await blocking(page, path, (name, body) =>
            testInfo.attach(name, { body, contentType: "application/json" }),
          ),
        ).toEqual([]);
      });
    }

    for (const surface of ["account-providers", "account-provider-error"]) {
      test(`${surface}: each provider button is 44 px high with its exact name`, async ({
        page,
      }) => {
        await served(page, spec018FixturePath(locale, surface));
        await expectProviderTargets(page, locale);
      });
    }
  });
}

for (const locale of CHECKOUT_LOCALES) {
  test.describe(`checkout steps 2 and 3 in ${locale} (spec 010 AC-108, spec 013 AC-62)`, () => {
    for (const state of CHECKOUT_STEP_STATES.filter(
      (name) => name !== "details-express",
    )) {
      const path = `/dev/components/checkout-steps/${locale}/${state}`;
      test(`${path} has no serious or critical violations`, async ({
        page,
      }, testInfo) => {
        await served(page, path);
        expect(
          await blocking(page, path, (name, body) =>
            testInfo.attach(name, { body, contentType: "application/json" }),
          ),
        ).toEqual([]);
      });
    }

    for (const state of ["ready", "refused", "absent"] as const) {
      test(`step 3 with the express panel ${state} has no serious or critical violations`, async ({
        page,
      }, testInfo) => {
        await expressStep(page, locale, state);
        expect(
          await blocking(page, `express-${locale}-${state}`, (name, body) =>
            testInfo.attach(name, { body, contentType: "application/json" }),
          ),
        ).toEqual([]);
      });
    }

    test("step 3's provider buttons are 44 px high with their exact names", async ({
      page,
    }) => {
      await served(
        page,
        `/dev/components/checkout-steps/${locale}/details-providers`,
      );
      await expectProviderTargets(page, locale);
    });

    test("the express refusal's Continue at button is 44 px high", async ({
      page,
    }) => {
      await expressStep(page, locale, "refused");
      const button = page
        .locator('[data-fo-express-notice="price"]')
        .getByRole("button");
      await expect(button).toHaveCount(1);
      expect(await height(button)).toBeGreaterThanOrEqual(TARGET_MIN);
    });
  });
}
