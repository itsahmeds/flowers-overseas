/**
 * Spec 018's axe and keyboard gate (AC-33; T-32 browser half; TASK-343 launch pages, TASK-346
 * account and privacy pages), in `en-gb` and `pl`.
 *
 *  - **axe, zero violations** (any impact, WCAG 2.0/2.1 A and AA) on the confirmation block (and
 *    its cancel dialog), the five tracking states AC-33 names, and, with tasks 4 and 5, sign-in
 *    (form and sent), the order list, order detail, details, saved recipients, reminders, privacy
 *    (and its delete dialog) and the guest privacy request. The preview has no database, so these
 *    are the real views over fixture view models (`/dev/components/spec-018/{locale}/{surface}`,
 *    `ENABLE_DEV_UI=true`). The lookup, the not-working page and the reminders unsubscribe page
 *    read no order and no flag, so their real routes are audited, scoped to `<main>` (the site
 *    chrome has its own suites).
 *  - **Keyboard alone**: the cancel line is reached by Tab and Enter posts its form; in the dialog
 *    focus starts on "Keep my order" and Shift+Tab then Enter posts the confirm. The account
 *    nudge (AC-52, TASK-555; its sent state is in the axe list): Tab to "Save to my account",
 *    Enter posts a body whose only fields are the action's own, with no address in it, both ways
 *    the browser can post it (TASK-602): with JavaScript on, Next.js's action call (its
 *    `next-action` header; the action reads no form data, so Next sends none of it); with it off,
 *    the native multipart post of React's `$ACTION_*` fields. React's own `$@n` reference marker
 *    is the one `@` either body may carry. Sign-in: Tab to the
 *    email field, type, Enter posts it. Privacy: Tab to download, Enter posts it; Tab to delete,
 *    Enter posts it; in the delete dialog Shift+Tab then Enter posts the confirm. Each post is
 *    observed leaving the browser; what the server does with it is the integration suites' (T-28,
 *    T-30, T-48), since no order or session exists on the preview.
 */
import AxeBuilder from "@axe-core/playwright";
import {
  expect,
  type Locator,
  type Page,
  type Request,
  test,
} from "@playwright/test";

import {
  SPEC_018_ACCOUNT_SURFACES,
  SPEC_018_LAUNCH_SURFACES,
  spec018FixturePath,
} from "../../src/app/(dev)/dev/components/spec-018/surfaces.ts";

const LOCALES = ["en-gb", "pl"] as const;
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const MAX_TABS = 80;

async function violations(
  page: Page,
  name: string,
  attach: (name: string, body: string) => Promise<void>,
  scope?: string,
): Promise<string[]> {
  const builder = new AxeBuilder({ page }).withTags(WCAG);
  const results = await (
    scope === undefined ? builder : builder.include(scope)
  ).analyze();
  await attach(
    `axe-${name.replaceAll("/", "_")}.json`,
    JSON.stringify(results.violations, null, 2),
  );
  return results.violations
    .map((violation) => `${violation.id} (${String(violation.impact)})`)
    .sort();
}

async function served(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(
    response?.status(),
    `${path} must be served; is ENABLE_DEV_UI=true on the target?`,
  ).toBe(200);
}

/** Presses Tab until `target` has focus; false when it never does. */
async function tabTo(page: Page, target: Locator): Promise<boolean> {
  for (let press = 0; press < MAX_TABS; press += 1) {
    if (await target.evaluate((node) => node === document.activeElement)) {
      return true;
    }
    await page.keyboard.press("Tab");
  }
  return false;
}

/** Presses `key` and resolves with the POST request it sends. */
async function postRequestOn(page: Page, key: string): Promise<Request> {
  const posted = page.waitForRequest((request) => request.method() === "POST");
  await page.keyboard.press(key);
  return posted;
}

/** Presses `key` and resolves with the body of the POST it sends. */
async function postOn(page: Page, key: string): Promise<string> {
  return (await postRequestOn(page, key)).postData() ?? "";
}

/** The multipart field names of a posted body, in order. */
function fieldNames(body: string): string[] {
  return [...body.matchAll(/name="([^"]+)"/gu)].map((match) => match[1] ?? "");
}

/**
 * The body with React's reply references (`$@1`: the bound arguments' promise) taken out, so the
 * only `@` left would be an address's.
 */
function withoutReplyReferences(body: string): string {
  return body.replaceAll(/\$@[0-9a-f]+/gu, "");
}

for (const locale of LOCALES) {
  test.describe(`spec 018 axe in ${locale} (AC-33)`, () => {
    const surfaces = [
      ...SPEC_018_LAUNCH_SURFACES.map((surface) =>
        spec018FixturePath(locale, surface),
      ),
      `${spec018FixturePath(locale, "confirmation")}?cancel=review&line=1`,
      `${spec018FixturePath(locale, "confirmation")}?account=sent`,
      ...SPEC_018_ACCOUNT_SURFACES.map((surface) =>
        spec018FixturePath(locale, surface),
      ),
      `${spec018FixturePath(locale, "privacy")}?erase=confirm`,
    ];
    for (const path of surfaces) {
      test(`${path} has no violations`, async ({ page }, testInfo) => {
        await served(page, path);
        expect(
          await violations(page, path, (name, body) =>
            testInfo.attach(name, { body, contentType: "application/json" }),
          ),
        ).toEqual([]);
      });
    }

    const routes = [
      { path: `/${locale}/track`, status: 200 },
      { path: `/${locale}/track/not-a-token`, status: 404 },
      { path: `/${locale}/account/reminders/unsubscribe`, status: 200 },
    ];
    for (const route of routes) {
      test(`${route.path} main has no violations`, async ({
        page,
      }, testInfo) => {
        const response = await page.goto(route.path);
        expect(response?.status()).toBe(route.status);
        expect(
          await violations(
            page,
            route.path,
            (name, body) =>
              testInfo.attach(name, { body, contentType: "application/json" }),
            "main",
          ),
        ).toEqual([]);
      });
    }
  });

  test.describe(`spec 018 keyboard in ${locale} (AC-33)`, () => {
    test("cancel: the line by Tab and Enter, then the dialog's confirm", async ({
      page,
    }) => {
      await served(page, spec018FixturePath(locale, "confirmation"));
      const line = page.locator("[data-fo-cancel-line] button");
      expect(await tabTo(page, line)).toBe(true);
      expect(await postOn(page, "Enter")).toContain("review");

      await served(
        page,
        `${spec018FixturePath(locale, "confirmation")}?cancel=review&line=1`,
      );
      const dialog = page.locator("[data-fo-cancel-dialog]");
      await expect(dialog.locator("button").last()).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(dialog.locator('button[value="confirm"]')).toBeFocused();
      expect(await postOn(page, "Enter")).toContain("confirm");
    });

    test("account nudge: the button by Tab, Enter calls only the action", async ({
      page,
    }) => {
      await served(page, spec018FixturePath(locale, "confirmation"));
      const button = page.locator("[data-fo-account-nudge] button");
      expect(await tabTo(page, button)).toBe(true);
      const request = await postRequestOn(page, "Enter");
      // The action's own call, not some other POST: Next.js names the action it runs.
      expect(request.headers()["next-action"] ?? "").toMatch(
        /^[0-9a-f]{42}$/iu,
      );
      const body = request.postData() ?? "";
      expect(
        fieldNames(body).filter((name) => !name.startsWith("$ACTION")),
      ).toEqual([]);
      expect(withoutReplyReferences(body)).not.toContain("@");
    });

    test("sign-in: the email field by Tab, typed, posted by Enter", async ({
      page,
    }) => {
      await served(page, spec018FixturePath(locale, "account-sign-in"));
      const email = page.locator("#account-email");
      expect(await tabTo(page, email)).toBe(true);
      await page.keyboard.type("buyer@example.test");
      expect(await postOn(page, "Enter")).toContain("buyer%40example.test");
    });

    test("privacy: download and delete by Tab and Enter, then the delete confirm", async ({
      page,
    }) => {
      const privacy = spec018FixturePath(locale, "privacy");
      await served(page, privacy);
      const forms = page.locator('[data-fo-account="privacy"] section form');
      expect(await tabTo(page, forms.nth(0).locator("button"))).toBe(true);
      await postOn(page, "Enter");

      await served(page, privacy);
      expect(await tabTo(page, forms.nth(1).locator("button"))).toBe(true);
      expect(await postOn(page, "Enter")).toContain("review");

      await served(page, `${privacy}?erase=confirm`);
      const dialog = page.locator("[data-fo-privacy-erase-dialog]");
      await expect(dialog.locator("button").last()).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(dialog.locator('button[value="confirm"]')).toBeFocused();
      expect(await postOn(page, "Enter")).toContain("confirm");
    });
  });

  test.describe(`spec 018 keyboard in ${locale}, JavaScript off (AC-33)`, () => {
    test.use({ javaScriptEnabled: false });

    test("account nudge: the button by Tab, Enter posts only the action", async ({
      page,
    }) => {
      await served(page, spec018FixturePath(locale, "confirmation"));
      const button = page.locator("[data-fo-account-nudge] button");
      expect(await tabTo(page, button)).toBe(true);
      const body = await postOn(page, "Enter");
      const fields = fieldNames(body);
      expect(fields.length).toBeGreaterThan(0);
      expect(fields.filter((name) => !name.startsWith("$ACTION"))).toEqual([]);
      expect(withoutReplyReferences(body)).not.toContain("@");
    });
  });
}
