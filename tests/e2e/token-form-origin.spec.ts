/**
 * Token-page forms from a real browser (TASK-583, ORD-1). Each form posts a Next server action,
 * which Next aborts unless the `POST`'s `Origin` host is the `Host`. Under the old `no-referrer`
 * policy Chromium sent `Origin: null`; under `strict-origin` it sends the page's own origin, and
 * the page's response says so. The header half, route by route, is
 * `tests/unit/token-form-referrer.test.ts`.
 *
 * The review opt-out, the basket-reminder unsubscribe and the public plan cancel forms render for
 * any well-formed token (or none), so their buttons are clicked. The review form and the plan
 * status page render their form only for a live, signed invite or plan, which no e2e target
 * carries; for those two the page's own document posts to itself, which is the request their form
 * makes as far as `Origin` goes (the browser derives it from the document's referrer policy).
 */
import { expect, type Page, test } from "@playwright/test";

const TOKEN = "a".repeat(43);

/** The page's origin, and the `Origin` the browser sent on a `POST` to the page's own path. */
async function originsOfPost(
  page: Page,
  submit: () => Promise<void>,
): Promise<{ page: string; sent: string | undefined }> {
  const here = new URL(page.url());
  const posted = page.waitForRequest(
    (request) =>
      request.method() === "POST" &&
      new URL(request.url()).pathname === here.pathname,
  );
  await submit();
  return {
    page: here.origin,
    sent: (await (await posted).allHeaders())["origin"],
  };
}

/** Opens `path` and checks the policy it is served with. */
async function open(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.headers()["referrer-policy"]).toBe("strict-origin");
}

/** A `POST` from the open document to its own address, as its form would make it. */
function postFromDocument(page: Page): () => Promise<void> {
  return () =>
    page.evaluate(() => {
      const form = document.createElement("form");
      form.method = "post";
      form.action = window.location.pathname;
      document.body.append(form);
      form.submit();
    });
}

test("the review opt-out button posts with the page's origin", async ({
  page,
}) => {
  await open(page, `/en/review/${TOKEN}/stop`);
  const origins = await originsOfPost(page, () =>
    page.locator('[data-fo-review-page="stop"] button[type="submit"]').click(),
  );
  expect(origins.sent).toBe(origins.page);
});

test("the basket-reminder unsubscribe button posts with the page's origin", async ({
  page,
}) => {
  await open(page, `/en/basket/unsubscribe/${TOKEN}`);
  const origins = await originsOfPost(page, () =>
    page
      .locator('[data-fo-reminder-page="unsubscribe"] button[type="submit"]')
      .click(),
  );
  expect(origins.sent).toBe(origins.page);
});

test("the public plan cancel form posts with the page's origin", async ({
  page,
}) => {
  await open(page, "/en/plan/cancel");
  await page.locator("#plan-reference").fill("FP-ABCD-1234");
  await page.locator("#plan-email").fill("buyer@example.com");
  const origins = await originsOfPost(page, () =>
    page.locator('[data-fo-plan-cancel="form"] button[type="submit"]').click(),
  );
  expect(origins.sent).toBe(origins.page);
});

test("the review form's page posts with its origin", async ({ page }) => {
  await open(page, `/en/review/${TOKEN}`);
  const origins = await originsOfPost(page, postFromDocument(page));
  expect(origins.sent).toBe(origins.page);
});

test("the plan status page posts with its origin", async ({ page }) => {
  await open(page, `/en/plan/${TOKEN}`);
  const origins = await originsOfPost(page, postFromDocument(page));
  expect(origins.sent).toBe(origins.page);
});
