/**
 * Spec 010's browser gates for the checkout (§12 task 8; TASK-208), against the database-backed
 * origin (`tests/support/checkout-e2e.ts`):
 *
 *  - **T-37 / AC-37:** axe reports no serious or critical violation on each step, each step's
 *    error state and the confirmation, in `en`, `en-gb`, `de` and `pl`, on a wide screen and a
 *    phone; a keyboard-only run places the demo order; every input renders at 16 px or more and
 *    every tap target is at least 44 px; each step reflows at 200 % zoom on a 390 px screen
 *    (a 195 px CSS viewport) with no horizontal scroll.
 *  - **T-39 / AC-39, the baseline half:** a picture of each step, each step's error state, the
 *    confirmation and the closed state, wide (1280 px) and phone (390 px), in `en-gb` and `pl`.
 *  - **T-38 / AC-38:** no screen of the demo order asks `js.stripe.com`; and the route's
 *    first load, every `/_next/static/**.js` the browser fetches on any step, weighed as
 *    `budget:client-js` weighs a file (Brotli of the built file in `.next/static`), stays within
 *    131 072 B. `budget:client-js` reads prerendered documents and the checkout is rendered per
 *    request with a draft, so the browser's own set is the measurement here; the islands' 4 096 B
 *    is `tests/unit/checkout-ui-islands.test.ts`.
 *
 * Each of those walks the same demo order (`walk`): the empty step 1 sent (its error state), the
 * sample, step 2 sent with a card one character over the limit (its error state), the card,
 * step 3 sent with an email that is not one (its error state), the buyer's details, the review,
 * the confirmation. The review has no field a buyer can get wrong, so it has no error state.
 *
 * **The pictures and today's date.** Every checkout screen is drawn from the server's clock: the
 * calendar's days, the dates in the summary, the review and the confirmation. Before a picture,
 * the calendar is hidden and the notes under it leave the layout (`checkout-dated.css`), and every
 * date the checkout can print for the next 60 days, formatted by the app's own `formatDate`, and
 * the order reference are replaced in the page's text by fixed marks, so a baseline does not move
 * with the day it is taken or the order it shows. What the dates say is asserted elsewhere
 * (`checkout-journey.spec.ts`, `tests/unit/step-one-date-total.test.tsx`).
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

import { type Page, type Request, expect, test } from "@playwright/test";

import { CLIENT_JS_BUDGET_BYTES } from "../../scripts/client-js-budget.ts";
import { CHECKOUT_LIMITS } from "../../src/config/checkout";
import {
  CARD,
  CHECKOUT_ORIGIN,
  type CheckoutLocale,
  FOUR_LOCALES,
  JOURNEY_LOCALES,
  NO_ORIGIN_REASON,
  SAMPLE,
  expectScreen,
  fillDetails,
  press,
  seriousViolations,
  shootStill,
  startDemo,
  submitByKeyboard,
  tabTo,
  text,
  applySample,
} from "../support/checkout-e2e";

test.skip(CHECKOUT_ORIGIN === undefined, NO_ORIGIN_REASON);
if (CHECKOUT_ORIGIN !== undefined) test.use({ baseURL: CHECKOUT_ORIGIN });

/** The screens `walk` stops on, in order. */
type Screen =
  | "recipient-error"
  | "recipient"
  | "card-error"
  | "card"
  | "details-error"
  | "details"
  | "review"
  | "confirmation";

async function expectErrors(page: Page, screen: string): Promise<void> {
  await expectScreen(page, screen);
  await expect(page.locator("#co-errors")).toBeVisible();
}

/** The demo order from the product page to the confirmation, calling `at` on each screen. */
async function walk(
  page: Page,
  locale: CheckoutLocale,
  at: (screen: Screen) => Promise<void>,
): Promise<void> {
  const toYourCard = text(locale, "checkout.action.toYourCard");
  const toCard = text(locale, "checkout.action.toCard");
  const toReview = text(locale, "checkout.action.toReview");

  await startDemo(page, locale);
  await press(page, toYourCard);
  await expectErrors(page, "recipient");
  await at("recipient-error");
  await applySample(page);
  await at("recipient");
  await press(page, toYourCard);

  await expectScreen(page, "card");
  const message = page.locator("#co-cardMessage");
  await message.evaluate((field) => field.removeAttribute("maxlength"));
  await message.fill("a".repeat(CHECKOUT_LIMITS.cardMessage + 1));
  await press(page, toCard);
  await expectErrors(page, "card");
  await at("card-error");
  await message.fill(CARD.message);
  await page.locator("#co-signAs").fill(CARD.signAs);
  await at("card");
  await press(page, toCard);

  await expectScreen(page, "details");
  await fillDetails(page);
  await page.locator("#co-email").fill("not-an-email");
  await press(page, toReview);
  await expectErrors(page, "details");
  await at("details-error");
  await page.locator("#co-email").fill(SAMPLE.buyer.email);
  await at("details");
  await press(page, toReview);

  await expectScreen(page, "review");
  await at("review");
  await press(page, text(locale, "checkout.demo.place"));
  await expect(page).toHaveURL(new RegExp(`/${locale}/checkout/done$`, "u"));
  await expect(page.locator('[data-fo-confirmation="demo"]')).toBeVisible();
  await at("confirmation");
}

/* -------------------------------------------------------------------------- */
/* T-37: axe in four locales, and no request to Stripe (T-38)                  */
/* -------------------------------------------------------------------------- */

for (const locale of FOUR_LOCALES) {
  test(`${locale}: axe finds nothing serious on any step, error state or the confirmation; Stripe is never asked (T-37, T-38)`, async ({
    page,
  }) => {
    const stripe: string[] = [];
    page.on("request", (request: Request) => {
      if (new URL(request.url()).hostname.endsWith("stripe.com")) {
        stripe.push(request.url());
      }
    });
    const found: string[] = [];
    await walk(page, locale, async (screen) => {
      for (const line of await seriousViolations(page)) {
        found.push(`${screen} ${line}`);
      }
    });
    expect(found, `axe in ${locale}`).toEqual([]);
    expect(stripe, "requests to Stripe in demo").toEqual([]);
  });
}

/* -------------------------------------------------------------------------- */
/* T-38: the route's first load                                               */
/* -------------------------------------------------------------------------- */

const DIST = resolve(process.cwd(), ".next");
const SCRIPT_URL = /\/_next\/(static\/.+\.js)(?:\?|$)/u;

/** Brotli (quality 11) of a built file, the way `budget:client-js` weighs it. */
function brotliBytes(asset: string): number {
  return brotliCompressSync(readFileSync(join(DIST, asset)), {
    params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
  }).length;
}

test("en-gb: the checkout's scripts on every step stay within 131 072 B Brotli (T-38)", async ({
  browser,
  context,
  page,
}, testInfo) => {
  testInfo.skip(
    !existsSync(join(DIST, "BUILD_ID")),
    "needs the `.next` the origin serves beside this checkout (the e2e shards unpack it)",
  );
  // Each screen is loaded again in a fresh context (no cache, the same cookies), so what is
  // counted is that document's own first load, not the product page's scripts left in the cache.
  const loads: string[] = [];
  const over: string[] = [];
  await walk(page, "en-gb", async (screen) => {
    const fetched = new Set<string>();
    const fresh = await browser.newContext({
      storageState: await context.storageState(),
    });
    const again = await fresh.newPage();
    again.on("response", (response) => {
      const asset = SCRIPT_URL.exec(new URL(response.url()).pathname)?.[1];
      if (asset !== undefined) fetched.add(asset);
    });
    await again.goto(page.url());
    await again.waitForLoadState("networkidle");
    await fresh.close();
    const missing = [...fetched].filter(
      (asset) => !existsSync(join(DIST, asset)),
    );
    expect(missing, "fetched scripts absent from .next: another build").toEqual(
      [],
    );
    expect(fetched.size, screen).toBeGreaterThan(0);
    const total = [...fetched].reduce(
      (sum, asset) => sum + brotliBytes(asset),
      0,
    );
    loads.push(`${screen} ${String(total)} B`);
    if (total > CLIENT_JS_BUDGET_BYTES)
      over.push(`${screen}: ${String(total)} B`);
  });
  testInfo.annotations.push({
    type: "checkout first load (Brotli)",
    description: loads.join(", "),
  });
  expect(over).toEqual([]);
});

/* -------------------------------------------------------------------------- */
/* T-37: keyboard only                                                         */
/* -------------------------------------------------------------------------- */

test("en-gb: a keyboard-only run places the demo order (T-37)", async ({
  page,
}, testInfo) => {
  testInfo.skip(
    testInfo.project.name !== "e2e-desktop",
    "a keyboard run: the wide screen, where the form's own submit is the one shown",
  );
  const locale = "en-gb";
  await page.goto("/en-gb/poland/product/amber-hour");
  await tabTo(page, '[data-fo-pdp-entry] button[value="checkout"]');
  await page.keyboard.press("Enter");
  await page.waitForLoadState("domcontentloaded");
  await expectScreen(page, "recipient");

  await tabTo(page, 'button[value="sample"]');
  await page.keyboard.press("Enter");
  await page.waitForLoadState("domcontentloaded");
  await expect(page.locator("#co-fullName")).toHaveValue(
    SAMPLE.recipient.fields.fullName,
  );
  await expect(page.locator('input[name="deliveryDate"]:checked')).toHaveCount(
    1,
  );
  await submitByKeyboard(page, text(locale, "checkout.action.toYourCard"));

  await expectScreen(page, "card");
  await tabTo(page, "#co-cardMessage");
  await page.keyboard.type(CARD.message);
  await submitByKeyboard(page, text(locale, "checkout.action.toCard"));

  await expectScreen(page, "details");
  for (const [field, value] of [
    ["#co-email", SAMPLE.buyer.email],
    ["#co-buyerName", SAMPLE.buyer.buyerName],
  ] as const) {
    if ((await page.locator(field).inputValue()) === "") {
      await tabTo(page, field);
      await page.keyboard.type(value);
    }
  }
  if ((await page.locator("#co-residenceCountry").inputValue()) === "") {
    await tabTo(page, "#co-residenceCountry");
    // A closed native select takes typed letters as a search: "United Kingdom".
    await page.keyboard.type("United K");
  }
  await submitByKeyboard(page, text(locale, "checkout.action.toReview"));

  await expectScreen(page, "review");
  await submitByKeyboard(page, text(locale, "checkout.demo.place"));
  await expect(page).toHaveURL(/\/en-gb\/checkout\/done$/u);
  await expect(page.locator('[data-fo-confirmation="demo"]')).toBeVisible();
});

/* -------------------------------------------------------------------------- */
/* T-37: 16 px inputs, 44 px targets, 200 % zoom                               */
/* -------------------------------------------------------------------------- */

/**
 * The step's inputs rendered under 16 px, and its targets under 44 × 44 px, as `what: size`.
 * A target is a button, a select, a text field, a radio's or checkbox's label (the input itself
 * is a 1 px stand-in inside it), or a link that is not a run of text in a sentence (WCAG 2.5.8's
 * inline exception).
 */
async function undersized(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const describe = (node: Element): string =>
      `${node.tagName.toLowerCase()}${node.id === "" ? "" : `#${node.id}`}${
        node.getAttribute("name") === null
          ? ""
          : `[name=${node.getAttribute("name") ?? ""}]`
      } "${(node.textContent ?? "").trim().slice(0, 30)}"`;
    const shown = (node: Element): boolean => {
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return (
        box.width > 0 &&
        box.height > 0 &&
        style.visibility !== "hidden" &&
        !node.closest('[aria-hidden="true"], .sr-only')
      );
    };
    const main = document.querySelector("main");
    if (main === null) return ["no <main>"];
    for (const field of main.querySelectorAll(
      'input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), select, textarea',
    )) {
      if (!shown(field)) continue;
      const size = Number.parseFloat(getComputedStyle(field).fontSize);
      if (size < 16) out.push(`font ${describe(field)}: ${String(size)}px`);
    }
    const targets = [
      ...main.querySelectorAll(
        'button, select, textarea, input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"])',
      ),
      ...[
        ...main.querySelectorAll('input[type="radio"], input[type="checkbox"]'),
      ]
        .map((input) => input.closest("label"))
        .filter((label): label is HTMLLabelElement => label !== null),
      ...[...main.querySelectorAll("a[href]")].filter(
        (link) => getComputedStyle(link).display !== "inline",
      ),
    ];
    for (const target of targets) {
      if (!shown(target)) continue;
      const box = target.getBoundingClientRect();
      if (box.width < 44 || box.height < 44) {
        out.push(
          `target ${describe(target)}: ${box.width.toFixed(1)}x${box.height.toFixed(1)}`,
        );
      }
    }
    return out;
  });
}

test("en-gb: every input is 16 px or more and every target 44 px or more, on every step (T-37)", async ({
  page,
}) => {
  const found: string[] = [];
  await walk(page, "en-gb", async (screen) => {
    for (const line of await undersized(page)) found.push(`${screen} ${line}`);
  });
  expect(found).toEqual([]);
});

test("en-gb: every step reflows at 200 % zoom on a 390 px screen, no horizontal scroll (T-37)", async ({
  page,
}, testInfo) => {
  testInfo.skip(
    testInfo.project.name !== "e2e-desktop",
    "a viewport resize: the desktop project, where no device emulation fixes the width",
  );
  // TASK-208 found the page 15 px (step 1) to 76 px (the confirmation) wider than 195 px; TASK-556
  // fixed the causes (the footer wordmark, the add-on rows, the recap's rows and total, long words).
  const found: string[] = [];
  await walk(page, "en-gb", async (screen) => {
    const viewport = page.viewportSize() ?? { width: 1280, height: 720 };
    // 390 px at 200 %: a 195 px CSS viewport, 422 px high.
    await page.setViewportSize({ width: 195, height: 422 });
    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    if (overflow > 0) found.push(`${screen}: ${String(overflow)}px wider`);
    await page.setViewportSize(viewport);
  });
  expect(found).toEqual([]);
});

test("pl: every label of the confirmation's recap sits on one line, never split inside its word (T-37)", async ({
  page,
}) => {
  // TASK-620: the checkout's `<main>` lets a long word break anywhere, and the recap's 70 px term
  // column split "ODBIORCA" into "ODBIORC / A" on both projects.
  const split: string[] = [];
  await walk(page, "pl", async (screen) => {
    if (screen !== "confirmation") return;
    const terms = page.locator("[data-fo-confirmation-recap] dt");
    await expect(terms.first()).toBeVisible();
    split.push(
      ...(await terms.evaluateAll((elements) =>
        elements.flatMap((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const lines = new Set(
            Array.from(range.getClientRects(), (rect) => Math.round(rect.top)),
          ).size;
          return lines === 1
            ? []
            : [`${element.textContent ?? ""}: ${String(lines)} lines`];
        }),
      )),
    );
  });
  expect(split).toEqual([]);
});

/* -------------------------------------------------------------------------- */
/* T-39: the baselines                                                         */
/* -------------------------------------------------------------------------- */

for (const locale of JOURNEY_LOCALES) {
  test.describe(`${locale}: baselines`, () => {
    test.use({ contextOptions: { reducedMotion: "reduce" } });

    test(`each step, its error state, the confirmation and the closed state (T-39)`, async ({
      page,
    }, testInfo) => {
      const phone = testInfo.project.name === "e2e-mobile";
      if (phone) await page.setViewportSize({ width: 390, height: 844 });
      const shoot = (name: string): Promise<void> =>
        shootStill(page, `checkout-${locale}-${name}.png`, locale);
      await walk(page, locale, shoot);

      // The closed state: a destination whose checkout is not open (the CI database opens PL
      // only), as the start route draws it: from its echo cookie, with no query (AC-34).
      await page.context().addCookies([
        {
          name: "fo_checkout_echo",
          value: Buffer.from(
            JSON.stringify({ closed: { countryIso: "DE", sku: "FO-BQ-001" } }),
            "utf8",
          ).toString("base64url"),
          url: new URL(`/${locale}/checkout`, page.url()).toString(),
        },
      ]);
      const closed = await page.goto(`/${locale}/checkout`);
      expect(closed?.status()).toBe(200);
      await expectScreen(page, "closed");
      await shoot("closed");
    });
  });
}
