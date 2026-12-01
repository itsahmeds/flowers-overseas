/**
 * Spec 046's Google feed parity, end to end (§2 item 8, AC-18; T-18; TASK-455): signed in as an
 * admin, the test reads every eligible feed's preview from `/admin/feeds/{feedKey}` (the hidden
 * `data-feed-item-*` markers of its items table), opens each item's `link` on the same origin and
 * finds the page's `<link rel="canonical">` equal to `link` and its default visible price (the
 * buy section's `data-fo-price-total`) equal to the feed price as `formatMoney` renders it in the
 * feed's locale. It asserts at least one item and fails when every preview is empty.
 *
 * **Where it runs.** The admin pages need a database, so the test targets the database-backed
 * origin the e2e job serves for the checkout (`CHECKOUT_E2E_BASE_URL`, TASK-208), signed in by an
 * admin session row the job writes (`ADMIN_E2E_SESSION_TOKEN`). Without both it is skipped with
 * the reason. Desktop only: it checks data parity, not layout.
 *
 * **Not wired in CI yet** (escalated in `docs/tasks/TASK-455.md`): every product page of the
 * seeded catalogue is `noindex` today (`PHASE_0_REVIEWED_COPY` in `src/modules/catalog/read.ts`),
 * so every preview is empty and this test would fail by design on every pull request. The job
 * step that writes the session token is drafted in the brief.
 */
import { expect, test } from "@playwright/test";

import { formatMoney } from "../../src/modules/i18n/format";
import { isLocaleCode } from "../../src/config/locales";
import { feedPriceMoney } from "../../src/modules/seo/merchant/verify";

const ORIGIN = process.env.CHECKOUT_E2E_BASE_URL;
const TOKEN = process.env.ADMIN_E2E_SESSION_TOKEN;

/** The admin surface's session cookie (`src/lib/auth/admin.ts`, `ADMIN_SURFACE`). */
const SESSION_COOKIE = "__Secure-fo-admin.session-token";

test.skip(
  ORIGIN === undefined || TOKEN === undefined,
  "needs the database-backed origin and an admin session: CHECKOUT_E2E_BASE_URL and ADMIN_E2E_SESSION_TOKEN",
);
if (ORIGIN !== undefined) test.use({ baseURL: ORIGIN });

interface PreviewItem {
  readonly feedKey: string;
  readonly link: string;
  readonly price: string;
  readonly currency: string;
}

test("every preview item's page has the feed's canonical and visible price (AC-18)", async ({
  context,
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "e2e-desktop",
    "data parity, checked once",
  );
  const origin = new URL(ORIGIN ?? "http://localhost:3100");
  await context.addCookies([
    {
      name: SESSION_COOKIE,
      value: TOKEN ?? "",
      domain: origin.hostname,
      path: "/admin",
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    },
  ]);

  await page.goto("/admin/feeds");
  await expect(page.locator("h1")).toHaveText("Google feeds");
  const feedKeys = await page
    .locator('table a[href^="/admin/feeds/"]')
    .evaluateAll((links) =>
      links.map((link) => link.getAttribute("href")?.split("/").at(-1) ?? ""),
    );

  const items: PreviewItem[] = [];
  for (const feedKey of new Set(feedKeys)) {
    await page.goto(`/admin/feeds/${feedKey}`);
    const markers = await page
      .locator("[data-feed-items] [data-feed-item-link]")
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          link: node.getAttribute("data-feed-item-link") ?? "",
          price: node.getAttribute("data-feed-item-price") ?? "",
          currency: node.getAttribute("data-feed-item-currency") ?? "",
        })),
      );
    items.push(...markers.map((marker) => ({ feedKey, ...marker })));
  }

  // AC-18: an empty preview is a failure, not a pass with nothing checked.
  expect(items.length, "items in the e2e preview feeds").toBeGreaterThan(0);

  for (const item of items) {
    const locale = item.feedKey.slice(3);
    if (!isLocaleCode(locale)) throw new Error(`not a locale: ${locale}`);
    const link = new URL(item.link);
    await page.goto(`${link.pathname}${link.search}`);
    await expect(
      page.locator('link[rel="canonical"]'),
      `canonical of ${item.link}`,
    ).toHaveAttribute("href", item.link);
    const shown = formatMoney(
      feedPriceMoney({ value: item.price, currency: item.currency }),
      locale,
    );
    await expect(
      page.locator("[data-fo-price-total]").first(),
      `visible default price of ${item.link}`,
    ).toHaveText(shown);
  }
});
