/**
 * axe on the corridor page (spec 007 AC-26, T-27; TASK-091, widened to the full matrix by
 * TASK-095).
 *
 * Zero serious or critical violations, **with no exception list and no scoping**, on a corridor
 * page in both states, at both artboard widths, in each of the four launch locales that has one
 * and in the right-to-left pseudo-locale, where the page is the English guide inside pseudo
 * chrome — which is exactly what an RTL reading has to be audited against before the first RTL
 * launch (§7 "RTL impact").
 *
 * The new structures this file exists for are the ones spec 007 §5.3 names: the breadcrumb's
 * `nav`/`aria-current`, the facts description list, the captioned calendar table with its column
 * and row scopes, and an FAQ of real headings in document order.
 */
import AxeBuilder from "@axe-core/playwright";
import { type Page, expect, test } from "@playwright/test";

import { atRest } from "../support/at-rest.ts";

// By path and not through the barrel: the i18n barrel re-exports a `next/dynamic` loader
// Playwright's ESM loader cannot resolve outside the build (`tests/e2e/links.spec.ts`).
import { localePath } from "@/modules/i18n/routing";

const BLOCKING = new Set(["serious", "critical"]);

/**
 * Each launch locale's hub, and the right-to-left pseudo-locale's, which the test process's
 * registry does not know (pseudo-locales are enabled on the served build only), so its path is
 * the `en` hub's segment under `/ar-XB`, as in `./destinations-hub.spec.ts`.
 */
const HUBS: readonly { readonly locale: string; readonly hub: string }[] = [
  ...(["en", "en-gb", "de", "pl"] as const).map((locale) => ({
    locale,
    hub: localePath(locale, "destinations"),
  })),
  {
    locale: "ar-XB",
    hub: `/ar-XB${localePath("en", "destinations").slice(3)}`,
  },
];

/**
 * State B, with the shop entry's chip row (spec 007 §14 A10; TASK-147): no real page renders it
 * in Phase 0, so the fixture is the page axe can read.
 */
const LIVE_FIXTURE = "/dev/components/corridor-state-b";

/** Both artboard widths; the whole document at each, chrome included, with no rule excluded. */
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

async function audit(
  page: Page,
): Promise<{ id: string; impact: string | null | undefined }[]> {
  // axe reads the page a reader has scrolled, with the entrances played (TASK-194).
  await atRest(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return results.violations
    .filter((violation) => BLOCKING.has(violation.impact ?? ""))
    .map((violation) => ({ id: violation.id, impact: violation.impact }));
}

/**
 * The first corridor the locale's hub links, or `null` where it links none. Read off the served
 * hub, so the audited page is whichever destination the data publishes first, never a country
 * named here. `de` and `pl` have no authored guide (§13 Q1), so their hubs link no corridor and
 * there is no corridor page in those locales to audit; their hubs' text rows are audited in
 * `./destinations-hub.spec.ts`.
 */
async function firstCorridor(page: Page, hub: string): Promise<string | null> {
  expect((await page.goto(hub))?.status(), hub).toBe(200);
  const link = page.locator("[data-fo-hub-linked=true] a[href]").first();
  return (await link.count()) === 0 ? null : link.getAttribute("href");
}

async function expectAccessibleCorridor(
  page: Page,
  path: string,
  state: string,
): Promise<void> {
  const response = await page.goto(path);
  expect(
    response?.status(),
    `${path} must be served; is ENABLE_PSEUDO_LOCALES / ENABLE_DEV_UI set on the target?`,
  ).toBe(200);
  await expect(page.locator(`[data-fo-corridor-state=${state}]`)).toHaveCount(
    1,
  );
  await expect(page.locator("[data-fo-corridor-faq] h3").first()).toBeVisible();
  expect(await audit(page)).toEqual([]);
}

for (const viewport of WIDTHS) {
  const at = `${String(viewport.width)}px`;

  for (const { locale, hub } of HUBS) {
    test(`/${locale}: the guide-state corridor at ${at} has no serious or critical violations`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const path = await firstCorridor(page, hub);
      if (path === null) {
        // No corridor exists in this locale: the hub says so in its empty state.
        await expect(page.locator("[data-fo-hub-empty]")).toHaveCount(1);
        return;
      }
      await expectAccessibleCorridor(page, path, "guide");
    });
  }

  test(`the live state (the state-B fixture) at ${at} has no serious or critical violations`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await expectAccessibleCorridor(page, LIVE_FIXTURE, "live");
  });
}

test("the page has one h1, a named breadcrumb and a captioned calendar", async ({
  page,
}) => {
  await page.goto(
    (await firstCorridor(page, localePath("en", "destinations"))) ?? "/",
  );
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("[data-fo-breadcrumb]")).toHaveCount(1);
  // Scoped to the trail: the header's locale switcher marks the current locale `aria-current`
  // too, and that is its own correct answer to a different question.
  await expect(
    page.locator("[data-fo-breadcrumb] [aria-current='page']"),
  ).toHaveCount(1);
  await expect(
    page.locator("[data-fo-corridor-calendar] table caption"),
  ).toHaveCount(1);
  await expect(
    page.locator("[data-fo-corridor-calendar] th[scope='row']").first(),
  ).toBeVisible();
});
