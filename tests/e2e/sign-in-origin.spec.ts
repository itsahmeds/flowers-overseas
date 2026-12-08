/**
 * Sign-in from a real browser (TASK-530; QA-01, QA-02). The sign-in form's `POST` carries the
 * page's own origin in `Origin`, which the CSRF check (`sameOrigin()`) requires. Under the old
 * `no-referrer` policy Chromium sent `Origin: null` and every browser sign-in was refused. The
 * buyer account's half (QA-03) is a header rule, `tests/unit/sign-in-origin.test.ts`, because
 * `/{locale}/account` is 404 wherever `account.open` is off.
 */
import { expect, type Page, test } from "@playwright/test";

import { FLORIST_PATHS } from "@/config/florists";

/** The page's origin, and the `Origin` the browser sent on its form `POST` to `action`. */
async function originsOfPost(
  page: Page,
  action: string,
  submit: () => Promise<void>,
): Promise<{ page: string; sent: string | undefined }> {
  const own = new URL(page.url()).origin;
  const posted = page.waitForRequest(
    (request) =>
      request.method() === "POST" && new URL(request.url()).pathname === action,
  );
  await submit();
  return { page: own, sent: (await (await posted).allHeaders())["origin"] };
}

test("QA-02: the admin Continue button posts with the page's origin", async ({
  page,
}) => {
  await page.goto(`/admin/sign-in/confirm?t=${"a".repeat(43)}`);
  const origins = await originsOfPost(page, "/admin/api/auth/confirm", () =>
    page.getByRole("button", { name: "Continue to admin" }).click(),
  );
  expect(origins.sent).toBe(origins.page);
});

test("QA-01: the florist sign-in form posts with the page's origin", async ({
  page,
}) => {
  await page.goto(FLORIST_PATHS.signIn);
  await page.locator('input[name="email"]').fill("florist@example.com");
  const origins = await originsOfPost(page, FLORIST_PATHS.request, () =>
    page.locator('form[method="post"] button[type="submit"]').click(),
  );
  expect(origins.sent).toBe(origins.page);
});
