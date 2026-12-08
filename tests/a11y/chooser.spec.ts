/**
 * axe on the country chooser (spec 004 §14 A-founder-2026-10-24a item 3, AC-77's page; the axe
 * run over the commerce boards that TASK-397 owns). The home, the hubs, the country listings and
 * the product page already have their own files here; the chooser is the one commerce page that
 * had none. Zero serious or critical violations, no exception list, in `en` and `en-gb`, for the
 * home's `next` and a product's.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { localeConfig } from "../../src/config/locales.ts";
import { atRest } from "../support/at-rest.ts";

const BLOCKING = new Set(["serious", "critical"]);

const LOCALES = ["en", "en-gb"] as const;

async function audit(
  page: import("@playwright/test").Page,
  path: string,
): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
  await atRest(page);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations
      .filter((violation) => BLOCKING.has(violation.impact ?? ""))
      .map((violation) => ({ id: violation.id, impact: violation.impact })),
    path,
  ).toEqual([]);
}

for (const locale of LOCALES) {
  const chooser = `/${locale}/${localeConfig(locale).chooseSegment}`;

  test(`${chooser} has no serious or critical violations`, async ({ page }) => {
    await audit(page, chooser);
  });

  test(`${chooser} for the home's first card has no serious or critical violations`, async ({
    page,
    request,
  }) => {
    // The first card's own chooser path, as the home links it (`next=product/{slug}`).
    const home = await (await request.get(`/${locale}`)).text();
    const product = localeConfig(locale).pathSegments.product;
    const href = new RegExp(
      `href="(${chooser}/${product}/[a-z0-9-]+)"`,
      "u",
    ).exec(home)?.[1];
    expect(href, "a card links through the chooser").toBeDefined();
    await audit(page, href ?? chooser);
  });
}
