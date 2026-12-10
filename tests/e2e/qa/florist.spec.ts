/**
 * QA sweep, persona (d): two florists, each a member of one seeded demo shop (TASK-578, spec 001
 * §14 A15).
 *
 * Florist one signs in through the captured link, sends a test order to their own inbox (spec 011
 * AC-33), opens it, accepts it (AC-27) and marks it out for delivery (AC-29). Florist two, of
 * another shop, does not see it in their list and opening it answers 404 (AC-23). The last step,
 * "Delivered" with its photo, uploads to R2 and cannot run here without an outside service; it is
 * declared skipped below with that reason.
 */
import { type Page, expect, test } from "@playwright/test";

import { text } from "../../support/checkout-e2e";
import {
  NO_QA_ORIGIN,
  QA_ORIGIN,
  QA_PEOPLE,
  signIn,
} from "../../support/qa-sweep";

test.skip(QA_ORIGIN === undefined, NO_QA_ORIGIN);
if (QA_ORIGIN !== undefined) test.use({ baseURL: QA_ORIGIN });

const ORDER_LINK = 'a[href^="/vendor/orders/"]';

async function orderLinks(page: Page): Promise<Set<string>> {
  const hrefs = await page
    .locator(ORDER_LINK)
    .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  return new Set(hrefs.map((href) => href.split(/[?#]/u)[0] ?? href));
}

/** The dock's submit with this label. */
async function pressDock(page: Page, label: string): Promise<void> {
  await page
    .locator('form[method="post"] button[type="submit"]', { hasText: label })
    .filter({ visible: true })
    .first()
    .click();
  await page.waitForLoadState("domcontentloaded");
}

test("a florist sends a test order, accepts it and marks it out for delivery; another shop's florist gets 404 (spec 011 AC-23, AC-27, AC-29, AC-33)", async ({
  page,
  browser,
}) => {
  test.slow();
  await signIn(page, "vendor", QA_PEOPLE.floristOne);
  const inbox = await page.goto("/vendor");
  expect(inbox?.status(), "/vendor").toBe(200);
  const before = await orderLinks(page);

  await page
    .locator('form[action="/vendor/api/test-order"] button[type="submit"]')
    .click();
  await page.waitForLoadState("domcontentloaded");
  await expect(page).toHaveURL(/\/vendor\/?$/u);
  const after = await orderLinks(page);
  const fresh = [...after].filter((href) => !before.has(href));
  expect(fresh, "one new order in the inbox after the test order").toHaveLength(
    1,
  );
  const orderPath = fresh[0] ?? "";

  const opened = await page.goto(orderPath);
  expect(opened?.status(), orderPath).toBe(200);
  await pressDock(page, text("en", "floristInbox.accept"));
  await expect(page).toHaveURL(new RegExp(`${orderPath}(?:\\?.*)?$`, "u"));
  await pressDock(page, text("en", "floristInbox.outForDelivery"));
  await expect(page).toHaveURL(new RegExp(`${orderPath}(?:\\?.*)?$`, "u"));
  await expect(
    page
      .locator("a", { hasText: text("en", "floristInbox.deliveredAddPhoto") })
      .filter({ visible: true }),
    "the Delivered control after out for delivery",
  ).toHaveCount(1);

  // Florist two, of demo-pl-2: not in their list, and 404 when opened.
  const other = await browser.newContext({ baseURL: QA_ORIGIN ?? "" });
  const otherPage = await other.newPage();
  try {
    await signIn(otherPage, "vendor", QA_PEOPLE.floristTwo);
    await otherPage.goto("/vendor");
    expect(await orderLinks(otherPage)).not.toContain(orderPath);
    const response = await otherPage.goto(orderPath);
    expect(response?.status(), `${orderPath} as another shop's florist`).toBe(
      404,
    );
  } finally {
    await other.close();
  }
});

test("a florist marks the order delivered with its photo (spec 011 AC-29)", () => {
  test.skip(
    true,
    "the photo goes to R2; the journeys job has placeholder R2 keys and no outside service (TASK-578 binding 4)",
  );
});
