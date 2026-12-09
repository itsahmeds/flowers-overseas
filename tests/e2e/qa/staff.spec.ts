/**
 * QA sweep, persona (c): a staff member with the `ops` role (TASK-578, spec 001 §14 A15).
 *
 * A buyer places a demo order; the staff member signs in through the captured link, opens the
 * orders desk, finds that order by its reference, opens it, and is refused every state change on
 * it: a demo order's Actions card offers no control (spec 020a AC-3, the card's demo line). The
 * same person is refused the owner's pages: `/admin/flags` and `/admin/users` answer 403 for `ops`
 * (spec 012 AC-3, AC-14).
 */
import { expect, test } from "@playwright/test";

import { PDP } from "../../support/checkout-e2e";
import {
  NO_QA_ORIGIN,
  QA_ORIGIN,
  QA_PEOPLE,
  adminText,
  buyerEmail,
  placeDemoOrder,
  signIn,
} from "../../support/qa-sweep";

test.skip(QA_ORIGIN === undefined, NO_QA_ORIGIN);
if (QA_ORIGIN !== undefined) test.use({ baseURL: QA_ORIGIN });

test("ops signs in by the mailed link, finds the buyer's order on the desk, and no action changes it (spec 012 AC-2, AC-9, AC-18, AC-19; spec 020a AC-3)", async ({
  page,
}) => {
  test.slow();
  const placed = await placeDemoOrder(
    page,
    "en",
    PDP.en,
    buyerEmail("c-staff"),
  );

  await signIn(page, "admin", QA_PEOPLE.staff);

  const desk = await page.goto("/admin/orders");
  expect(desk?.status(), "/admin/orders").toBe(200);
  const row = page
    .locator("a", { hasText: placed.reference })
    .filter({ visible: true })
    .first();
  await expect(row, `the desk lists ${placed.reference}`).toBeVisible();
  await row.click();
  await page.waitForLoadState("domcontentloaded");
  await expect(page).toHaveURL(/\/admin\/orders\/[0-9a-f-]{36}$/u);
  await expect(page.locator("main")).toContainText(placed.reference);

  const actions = page.locator(
    `section[aria-label="${adminText("admin.orderActions.title")}"]`,
  );
  await expect(actions).toBeVisible();
  await expect(actions).toContainText(adminText("admin.orderActions.demo"));
  await expect(actions.locator('button[type="submit"]')).toHaveCount(0);
});

test("ops is refused the owner's pages: /admin/flags and /admin/users answer 403 (spec 012 AC-3, AC-14)", async ({
  page,
}) => {
  await signIn(page, "admin", QA_PEOPLE.staff);
  for (const path of ["/admin/flags", "/admin/users"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(403);
  }
});
