/**
 * Spec 011's axe and keyboard gate (AC-34; T-34, the a11y half; TASK-216).
 *
 *  - **axe, zero serious or critical** (WCAG 2.0/2.1 A and AA), at 390 and 1440 px, on every
 *    template AC-34 names: the landing, the walkthrough, the apply page empty and with errors, the
 *    sent page and the sign-in page on their real routes (they read no database); the inbox list
 *    empty and with offers, the order as an offer and accepted, and the photo step on the fixture
 *    surfaces (`/dev/components/spec-011/{surface}`, `ENABLE_DEV_UI=true`), which render the
 *    routes' own views over the walkthrough's example order, because the preview has no database
 *    and so no florist session. The four site pages also carry one `<main id="main">`, the target
 *    of the chrome's skip link (the boards' `<main id="main">`; missing until TASK-216).
 *  - **Keyboard alone, the application:** Tab to each field, type or choose with keys, Tab to
 *    "Send", Enter. The post is observed leaving the browser carrying every answer; what the server
 *    stores is the integration suite's (spec 011 T-11), since the preview has no database.
 *  - **Keyboard alone, accept → delivered with photo:** on the offer, Tab to Accept and Enter posts
 *    `response=accept`; being made, Tab to "Out for delivery" and Enter posts it; on its way, Tab
 *    to "Delivered, add the photo" and Enter opens the photo step; there Tab to the camera field
 *    (its label draws the focus ring), Space opens the chooser, then Tab to "Send the photo" and
 *    Enter posts the file. What each post does to the order is `tests/integration/florist-actions.test.ts`'s
 *    (T-27 to T-31), and the staging run of AC-37 drives the same path end to end.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import {
  SPEC_011_SURFACES,
  spec011FixturePath,
} from "../../src/app/(dev)/dev/components/spec-011/surfaces.ts";
import { FLORIST_PATHS } from "@/config/florists";

import { atRest } from "../support/at-rest.ts";

const BLOCKING = new Set(["serious", "critical"]);
const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const MAX_TABS = 80;

const VIEWPORTS = [
  { name: "mobile", viewport: { width: 390, height: 844 } },
  { name: "desktop", viewport: { width: 1440, height: 900 } },
] as const;

const APPLY = "/en/for-florists/apply";

/** AC-34's public templates, on their real routes. */
const PUBLIC_PAGES = [
  "/en/for-florists",
  "/en/for-florists/how-orders-work",
  APPLY,
  "/en/for-florists/apply/sent",
  FLORIST_PATHS.signIn,
] as const;

/** The fixture surfaces AC-34 names (the out-for-delivery one is the keyboard run's step). */
const AUDITED_SURFACES = SPEC_011_SURFACES.filter(
  (surface) => surface !== "order-out-for-delivery",
);

async function blocking(page: Page): Promise<string[]> {
  await atRest(page);
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return results.violations
    .filter((violation) => BLOCKING.has(violation.impact ?? ""))
    .map((violation) => `${violation.id} (${String(violation.impact)})`)
    .sort();
}

async function served(page: Page, path: string): Promise<void> {
  const response = await page.goto(path);
  expect(
    response?.status(),
    `${path} must be served; for a fixture, is ENABLE_DEV_UI=true on the target?`,
  ).toBe(200);
}

/** Tab forward until `selector` has focus; fails if it is not reached. */
async function tabTo(page: Page, selector: string): Promise<void> {
  const target = page.locator(selector);
  for (let tabs = 0; tabs < MAX_TABS; tabs += 1) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`${selector} was not reached in ${String(MAX_TABS)} Tabs`);
}

for (const { name, viewport } of VIEWPORTS) {
  test.describe(`spec 011 at ${String(viewport.width)} px (${name})`, () => {
    test.use({ viewport });

    for (const path of PUBLIC_PAGES) {
      test(`${path} has no serious or critical violations`, async ({
        page,
      }) => {
        await served(page, path);
        expect(await blocking(page), path).toEqual([]);
        // The site chrome's "Skip to content" targets `#main`: one main landmark, with that id.
        if (path !== FLORIST_PATHS.signIn) {
          await expect(page.locator("main"), path).toHaveCount(1);
          await expect(page.locator("main#main"), path).toHaveCount(1);
        }
      });
    }

    test(`${APPLY} with errors has no serious or critical violations`, async ({
      page,
    }) => {
      await served(page, APPLY);
      await page.locator("[data-fo-apply-form] button[type=submit]").click();
      await expect(page.locator("[data-fo-apply-error-summary]")).toBeVisible();
      expect(await blocking(page), `${APPLY} with errors`).toEqual([]);
    });

    for (const surface of AUDITED_SURFACES) {
      test(`${surface} has no serious or critical violations`, async ({
        page,
      }) => {
        const path = spec011FixturePath(surface);
        await served(page, path);
        expect(await blocking(page), path).toEqual([]);
      });
    }
  });
}

test.describe("spec 011 keyboard runs", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the application, keyboard alone, posts every answer", async ({
    page,
  }) => {
    await served(page, APPLY);
    await atRest(page);
    const answers = [
      ["#ap-shop", "Kwiaty Testowe"],
      ["#ap-name", "Test Florist"],
      ["#ap-email", "florist@example.test"],
      ["#ap-phone", "+48 500 000 000"],
      ["#ap-town", "Warszawa"],
      ["#ap-capacity", "12"],
      ["#ap-area", "Mokotow and Wola"],
    ] as const;
    for (const [selector, text] of answers.slice(0, 4)) {
      await tabTo(page, selector);
      await page.keyboard.type(text);
    }
    await tabTo(page, "#ap-country");
    await page.keyboard.type("Poland");
    await expect(page.locator("#ap-country")).toHaveValue("PL");
    for (const [selector, text] of answers.slice(4)) {
      await tabTo(page, selector);
      await page.keyboard.type(text);
    }
    // A radio group with nothing chosen takes focus on its first option; Space chooses it.
    await tabTo(page, "#ap-weekends");
    await page.keyboard.press("Space");
    await expect(page.locator("#ap-weekends")).toBeChecked();
    await tabTo(page, "#ap-contact-by");
    await page.keyboard.press("Space");
    await expect(page.locator("#ap-contact-by")).toBeChecked();

    const post = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === APPLY,
    );
    await tabTo(page, "[data-fo-apply-form] button[type=submit]");
    await page.keyboard.press("Enter");
    const body = (await post).postData() ?? "";
    for (const [, text] of answers) expect(body).toContain(text);
    expect(body).toContain("PL");
  });

  test("accept → out for delivery → delivered with photo, keyboard alone", async ({
    page,
  }) => {
    // The offer: Accept.
    await served(page, spec011FixturePath("order-offer"));
    const accept = 'button[name="response"][value="accept"]';
    const respond = await page
      .locator(`form:has(${accept})`)
      .getAttribute("action");
    const accepted = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === respond,
    );
    await tabTo(page, accept);
    await page.keyboard.press("Enter");
    expect((await accepted).postData()).toBe("response=accept");

    // Being made: out for delivery.
    await served(page, spec011FixturePath("order-accepted"));
    const dispatchButton = "form[action$='/dispatch'] button[type=submit]";
    const dispatch = await page
      .locator("form[action$='/dispatch']")
      .getAttribute("action");
    const dispatched = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === dispatch,
    );
    await tabTo(page, dispatchButton);
    await page.keyboard.press("Enter");
    expect((await dispatched).method()).toBe("POST");

    // On its way: "Delivered, add the photo" opens the photo step.
    await served(page, spec011FixturePath("order-out-for-delivery"));
    const photoLink = "a[href$='/photo']";
    const photoPath = await page.locator(photoLink).getAttribute("href");
    const opened = page.waitForRequest(
      (request) =>
        request.method() === "GET" &&
        new URL(request.url()).pathname === photoPath,
    );
    await tabTo(page, photoLink);
    await page.keyboard.press("Enter");
    await opened;

    // The photo step: choose the file from the keyboard, then send it.
    await served(page, spec011FixturePath("photo-step"));
    await tabTo(page, "#delivery-photo");
    await expect(page.locator("label[for='delivery-photo']")).toHaveCSS(
      "outline-style",
      "solid",
    );
    const chooser = page.waitForEvent("filechooser");
    await page.keyboard.press("Space");
    await (
      await chooser
    ).setFiles({
      name: "delivery.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]),
    });
    expect(
      await page
        .locator("#delivery-photo")
        .evaluate((el) =>
          el instanceof HTMLInputElement ? el.files?.[0]?.name : undefined,
        ),
    ).toBe("delivery.jpg");
    const upload = await page
      .locator("form[enctype='multipart/form-data']")
      .getAttribute("action");
    const sent = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        new URL(request.url()).pathname === upload,
    );
    await tabTo(
      page,
      "form[enctype='multipart/form-data'] button[type=submit]",
    );
    await page.keyboard.press("Enter");
    // Chromium does not hand a navigation's file body to Playwright; the chosen file is asserted
    // above, and the post is the multipart one the photo route reads.
    expect((await sent).headers()["content-type"]).toMatch(
      /^multipart\/form-data; boundary=/u,
    );
  });
});
