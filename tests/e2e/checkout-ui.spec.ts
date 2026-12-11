/**
 * The checkout primitives' islands in a browser (spec 010 **AC-14** component half, **T-14**
 * component half, **AC-38** island half, **T-38** island half; TASK-201).
 *
 * Driven on `/dev/components`' "Checkout" section, the only surface that mounts them until
 * TASK-204 builds `/checkout` (whose own e2e, T-14's page half, submits a real step). The live
 * form there has no submit button and posts nowhere.
 *
 *  - **AC-14:** the error summary that appears in a hydrated page takes focus (`FocusOnMount`),
 *    links to each field, and following a link focuses that field; a second failed submit
 *    focuses it again.
 *  - **On blur:** an edited required field left empty shows its message, ties it by
 *    `aria-describedby`, marks `aria-invalid`, keeps the value and is said by the form's polite
 *    live region; a postcode in the wrong form shows the format message.
 *  - **Card counter:** typing updates the counter and mirrors the message and the signature into
 *    the printed-card preview.
 *  - **AC-38:** none of that makes a network request.
 */
import { expect, test } from "@playwright/test";

const GALLERY = "/dev/components";
const IDS = {
  form: "gallery-checkout-form",
  summary: "gallery-checkout-errors",
  showErrors: "gallery-checkout-show-errors",
  name: "gallery-checkout-name",
  postcode: "gallery-checkout-postcode",
  card: "gallery-checkout-card",
  signAs: "gallery-checkout-sign-as",
} as const;

test.describe("checkout primitives on /dev/components", () => {
  test.beforeEach(async ({ page }) => {
    const response = await page.goto(GALLERY);
    expect(
      response?.status(),
      `${GALLERY} must be served; is ENABLE_DEV_UI=true on the target?`,
    ).toBe(200);
    await page.waitForLoadState("networkidle");
  });

  test("the error summary takes focus and links to each field (AC-14)", async ({
    page,
  }) => {
    await page.locator(`#${IDS.showErrors}`).click();
    const summary = page.locator(`#${IDS.summary}`);
    await expect(summary).toBeFocused();
    await expect(summary).toHaveAttribute("role", "alert");
    const links = summary.locator("a");
    await expect(links).toHaveCount(2);
    await expect(links.nth(0)).toHaveAttribute("href", `#${IDS.name}`);
    await expect(links.nth(1)).toHaveAttribute("href", `#${IDS.postcode}`);
    await links.nth(1).click();
    await expect(page.locator(`#${IDS.postcode}`)).toBeFocused();

    // A second failed submit: the same summary, the same id, still mounted. Focus comes back.
    await page.locator(`#${IDS.showErrors}`).click();
    await expect(summary).toBeFocused();
  });

  test("an edited field shows its message on blur and keeps its value", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));

    const name = page.locator(`#${IDS.name}`);
    await name.fill("Anna");
    await name.fill("");
    await name.blur();
    const nameError = page.locator(`#${IDS.name}-error`);
    await expect(nameError).toBeVisible();
    await expect(nameError).toHaveText("Please fill this in to continue.");
    await expect(name).toHaveAttribute("aria-invalid", "true");
    await expect(name).toHaveAttribute(
      "aria-describedby",
      new RegExp(`\\b${IDS.name}-error\\b`),
    );
    // Focus has left the field, so the form's polite live region says it (D1).
    const status = page.locator(`#${IDS.form}-status`);
    await expect(status).toHaveAttribute("role", "status");
    await expect(status).toHaveText(/: Please fill this in to continue\.$/);

    const postcode = page.locator(`#${IDS.postcode}`);
    await postcode.fill("123");
    await postcode.blur();
    await expect(page.locator(`#${IDS.postcode}-error`)).toHaveText(
      "Please enter it in the form 00-001.",
    );
    await expect(postcode).toHaveValue("123");

    await postcode.fill("00-001");
    await postcode.blur();
    await expect(page.locator(`#${IDS.postcode}-error`)).toBeHidden();
    await expect(postcode).not.toHaveAttribute("aria-invalid", "true");

    expect(requests, "the islands make no network request").toEqual([]);
  });

  test("tabbing through an untouched field raises nothing", async ({
    page,
  }) => {
    await page.locator(`#${IDS.name}`).focus();
    await page.keyboard.press("Tab");
    await expect(page.locator(`#${IDS.name}-error`)).toBeHidden();
  });

  test("the card counter and preview follow what is typed, offline (AC-38)", async ({
    page,
  }) => {
    const requests: string[] = [];
    // The card's face (Caveat) may be fetched when the first words paint in it: that is the
    // browser's font loading, not a request the islands make (spec 042 AC-11; TASK-308).
    page.on("request", (request) => {
      if (request.resourceType() !== "font") requests.push(request.url());
    });

    await page.locator(`#${IDS.card}`).fill("Hello Mama 👨‍👩‍👧");
    await expect(page.locator(`#${IDS.card}-count`)).toHaveText(
      "12 of 200 characters",
    );
    await page.locator(`#${IDS.signAs}`).fill("Love, Anna");
    const preview = page.locator(`[data-fo-mirror="${IDS.card}"]`);
    await expect(preview).toHaveText("Hello Mama 👨‍👩‍👧");
    await expect(page.locator(`[data-fo-mirror="${IDS.signAs}"]`)).toHaveText(
      "Love, Anna",
    );

    expect(requests, "the islands make no network request").toEqual([]);
  });

  test("the card preview is the product page's: same root, same face on the words, the signature mirrored (spec 042 AC-11)", async ({
    page,
  }) => {
    const words = page.locator(
      `[data-fo-card-preview] [data-fo-mirror="${IDS.card}"]`,
    );
    await page.locator(`#${IDS.card}`).fill("Happy birthday Mama!");
    await page.locator(`#${IDS.signAs}`).fill("Love, Anna");
    await expect(words).toHaveText("Happy birthday Mama!");
    const card = page.locator("[data-fo-card-preview]", {
      has: page.locator(`[data-fo-mirror="${IDS.card}"]`),
    });
    await expect(card.locator("[data-fo-card-signature]")).toHaveText(
      "Love, Anna",
    );
    await expect(card.locator("figcaption")).toHaveText(
      "Printed on our card · included",
    );
    const face = (locator: typeof words) =>
      locator.evaluate(
        (node) =>
          getComputedStyle(node.closest("[data-fo-card-text]") ?? node)
            .fontFamily,
      );
    const checkoutFace = await face(words);

    await page.goto("/en-gb/poland/product/amber-hour");
    // The product page's card waits for Caveat until the buyer nears it or focuses its field
    // (TASK-650, `HandFaceWait.ts`); the face compared is the one it shows once the buyer is there.
    await page.locator("#pdp-card-message").focus();
    await expect(page.locator("[data-fo-hand-wait]")).toHaveCount(0);
    const productFace = await face(
      page.locator("[data-fo-card-preview] [data-fo-card-text]"),
    );
    expect(checkoutFace).toBe(productFace);
    // The Caveat faces `next/font/local` names after the exports, not the `"Caveat"` fallback
    // name a variable missing on the card leaves (spec 042 §13 Q4 (a)).
    expect(checkoutFace).toMatch(/^"?handFontExt"?, "?handFont"?,/u);
  });
});
