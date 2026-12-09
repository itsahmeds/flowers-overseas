/**
 * QA sweep, persona (e): the owner, with the `admin` role (TASK-578, spec 001 §14 A15).
 *
 * The owner opens the demo checkout for Germany on `/admin/flags` and the German shop's product
 * page gains its "Try a demo order" button without a deploy, then closes it and the button goes
 * (spec 012 AC-14; spec 010 AC-5, §5.4: a toggle refreshes that country's product pages within
 * 60 s). Germany, not Poland: the `checkout.open` row for `DE` exists only in the journeys job's
 * database (`qa-sweep.yml` adds it, off), so no other journey stands on it.
 */
import { type Page, expect, test } from "@playwright/test";

import {
  NO_QA_ORIGIN,
  QA_ORIGIN,
  QA_PEOPLE,
  signIn,
} from "../../support/qa-sweep";

test.skip(QA_ORIGIN === undefined, NO_QA_ORIGIN);
if (QA_ORIGIN !== undefined) test.use({ baseURL: QA_ORIGIN });

const ROOT = "/en/germany/flowers";
const ENTRY = '[data-fo-pdp-entry] button[value="checkout"]';

function switchFor(page: Page) {
  // The page draws the table for wide screens and the cards for narrow ones; one is visible.
  return page
    .locator(
      'form:has(input[name="key"][value="checkout.open"]):has(input[name="scopeRef"][value="DE"]) button[role="switch"]',
    )
    .filter({ visible: true });
}

/** Flip Germany's `checkout.open` to `on` on `/admin/flags` and read the switch back. */
async function flip(page: Page, on: boolean): Promise<void> {
  const flags = await page.goto("/admin/flags");
  expect(flags?.status(), "/admin/flags").toBe(200);
  const control = switchFor(page);
  await expect(control, "the checkout.open switch for DE").toHaveCount(1);
  await expect(control).toHaveAttribute("aria-checked", String(!on));
  await control.click();
  await page.waitForLoadState("domcontentloaded");
  await expect(switchFor(page)).toHaveAttribute("aria-checked", String(on));
}

/** Whether the product page at `path` draws the demo button, read fresh each time. */
async function entryCount(page: Page, path: string): Promise<number> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  return page.locator(ENTRY).count();
}

test("the owner opens Germany's demo checkout on /admin/flags and the product page follows without a deploy, then closes it (spec 012 AC-14; spec 010 AC-5)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const root = await page.goto(ROOT);
  expect(root?.status(), ROOT).toBe(200);
  const product =
    (await page
      .locator('main a[href^="/en/germany/product/"]')
      .first()
      .getAttribute("href")) ?? "";
  expect(product, `a product card on ${ROOT}`).not.toBe("");
  expect(await entryCount(page, product), "the demo button while closed").toBe(
    0,
  );

  await signIn(page, "admin", QA_PEOPLE.owner);
  await flip(page, true);
  try {
    await expect
      .poll(() => entryCount(page, product), {
        message: "the demo button after opening Germany",
        timeout: 90_000,
        intervals: [2_000, 5_000],
      })
      .toBe(1);
  } finally {
    await flip(page, false);
  }
  await expect
    .poll(() => entryCount(page, product), {
      message: "the demo button after closing Germany",
      timeout: 90_000,
      intervals: [2_000, 5_000],
    })
    .toBe(0);
});
