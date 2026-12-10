/**
 * QA sweep, persona (e): the owner, with the `admin` role (TASK-578, spec 001 §14 A15).
 *
 * The owner closes Poland's demo checkout on `/admin/flags`, and a buyer pressing "Try a demo
 * order" on a Poland product page now lands on the "not taking orders" state; the owner opens it
 * again and the same press starts a checkout. No deploy in between (spec 012 AC-14; spec 010
 * AC-3, §5.4: the product page draws its button without a database and `checkoutMode()` decides
 * at the start route, so the flag shows on the click). The file runs on the journeys job's one
 * worker, so no buyer journey runs while Poland is closed, and the flag is turned back on in a
 * `finally`.
 */
import { type Page, expect, test } from "@playwright/test";

import { PDP } from "../../support/checkout-e2e";
import {
  NO_QA_ORIGIN,
  QA_ORIGIN,
  QA_PEOPLE,
  signIn,
} from "../../support/qa-sweep";

test.skip(QA_ORIGIN === undefined, NO_QA_ORIGIN);
if (QA_ORIGIN !== undefined) test.use({ baseURL: QA_ORIGIN });

function switchFor(page: Page) {
  // The page draws the table for wide screens and the cards for narrow ones; one is visible.
  return page
    .locator(
      'form:has(input[name="key"][value="checkout.open"]):has(input[name="scopeRef"][value="PL"]) button[role="switch"]',
    )
    .filter({ visible: true });
}

/** Set Poland's `checkout.open` to `on` on `/admin/flags` and read the switch back. */
async function flip(page: Page, on: boolean): Promise<void> {
  const flags = await page.goto("/admin/flags");
  expect(flags?.status(), "/admin/flags").toBe(200);
  const control = switchFor(page);
  await expect(control, "the checkout.open switch for PL").toHaveCount(1);
  if ((await control.getAttribute("aria-checked")) === String(on)) return;
  await control.click();
  await page.waitForLoadState("domcontentloaded");
  await expect(switchFor(page)).toHaveAttribute("aria-checked", String(on));
}

/** The screen "Try a demo order" on the Poland product page leads to, for a fresh buyer. */
async function screenAfterDemoPress(page: Page): Promise<string> {
  const browser = page.context().browser();
  if (browser === null) throw new Error("no browser");
  const buyer = await browser.newContext({ baseURL: QA_ORIGIN ?? "" });
  const tab = await buyer.newPage();
  try {
    const product = await tab.goto(PDP.en);
    expect(product?.status(), PDP.en).toBe(200);
    await tab.locator('[data-fo-pdp-entry] button[value="checkout"]').click();
    await tab.waitForLoadState("domcontentloaded");
    return (
      (await tab
        .locator("[data-fo-checkout]")
        .getAttribute("data-fo-checkout")) ?? ""
    );
  } finally {
    await buyer.close();
  }
}

test("the owner closes Poland's demo checkout on /admin/flags and a buyer meets the closed state, then reopens it, without a deploy (spec 012 AC-14; spec 010 AC-3)", async ({
  page,
}) => {
  test.setTimeout(300_000);
  expect(await screenAfterDemoPress(page), "while open").toBe("recipient");

  await signIn(page, "admin", QA_PEOPLE.owner);
  await flip(page, false);
  try {
    await expect
      .poll(() => screenAfterDemoPress(page), {
        message: "the screen after closing Poland",
        timeout: 90_000,
        intervals: [2_000, 5_000],
      })
      .toBe("closed");
  } finally {
    await flip(page, true);
  }
  await expect
    .poll(() => screenAfterDemoPress(page), {
      message: "the screen after reopening Poland",
      timeout: 90_000,
      intervals: [2_000, 5_000],
    })
    .toBe("recipient");
});
