/**
 * axe over the product page (spec 009 §5.3 "Accessibility", AC-27's served half for the states a
 * build can reach; TASK-126, TASK-127).
 *
 * Zero serious or critical violations, with no exception list, on the `preview` picker (Poland)
 * and the `unavailable` picker (Germany), each in every launch locale and the RTL pseudo-locale,
 * and the no-photo, single-tier page. The `live` state needs a florist no served build has, so it
 * is audited where it renders over fixed fixtures: the `/dev/components` gallery's live picker
 * (spec 009 AC-27, T-27; TASK-132), which is the same `DeliveryDatePicker` in the buy column's look.
 *
 * T-27's keyboard half (TASK-132): tier, date row ("more dates" is the row's scroll), and the live
 * picker's submit are reached and operated with the keyboard alone, and the total the buyer's
 * choice changes is announced from the page's one `aria-live="polite"` region.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { atRest } from "../support/at-rest.ts";

const BLOCKING = new Set(["serious", "critical"]);

const AUDITED = [
  "/en/poland/product/amber-hour",
  "/en-gb/poland/product/amber-hour",
  "/de/polen/produkt/amber-hour",
  "/pl/polska/produkt/amber-hour",
  "/ar-XB/poland/product/amber-hour",
  "/en/germany/product/amber-hour",
  "/en-gb/germany/product/amber-hour",
  "/de/deutschland/produkt/amber-hour",
  "/pl/niemcy/produkt/amber-hour",
  "/ar-XB/germany/product/amber-hour",
  "/en/poland/product/anthurium",
] as const;

async function audit(
  page: import("@playwright/test").Page,
  include?: string,
): Promise<{ id: string; impact: string | null | undefined }[]> {
  // axe reads the page a reader has scrolled, with the entrances played (TASK-194).
  await atRest(page);
  const builder = new AxeBuilder({ page }).withTags([
    "wcag2a",
    "wcag2aa",
    "wcag21a",
    "wcag21aa",
  ]);
  const results = await (
    include === undefined ? builder : builder.include(include)
  ).analyze();
  return results.violations
    .filter((violation) => BLOCKING.has(violation.impact ?? ""))
    .map((violation) => ({ id: violation.id, impact: violation.impact }));
}

for (const path of AUDITED) {
  test(`${path} has no serious or critical violations`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    expect(await audit(page), path).toEqual([]);
  });
}

// Spec 043 T-14 (TASK-290): Peace Lily has no approved photograph, so its gallery is the
// wordless, `aria-hidden` box; audited at both widths.
for (const size of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`/en/poland/product/peace-lily at ${String(size.width)} has no serious or critical violations`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const response = await page.goto("/en/poland/product/peace-lily");
    expect(response?.status()).toBe(200);
    expect(await audit(page)).toEqual([]);
  });
}

test("one <h1>, and the tier and date groups are fieldsets with legends", async ({
  page,
}) => {
  await page.goto("/en/poland/product/amber-hour");
  await expect(page.locator("main h1")).toHaveCount(1);
  await expect(page.getByRole("group", { name: "Which size?" })).toHaveCount(1);
  await expect(
    page.getByRole("group", { name: "When should it arrive?" }),
  ).toHaveCount(1);
  await expect(
    page.locator('[aria-live="polite"] [data-fo-price-total]'),
  ).toHaveCount(1);
});

/** The `/dev/components` gallery's live picker: fixed dates, a selectable window, its submit. */
const LIVE_PICKER = '[data-fo-product-state="pickerLive"]';

test("the live picker has no serious or critical violations", async ({
  page,
}) => {
  const response = await page.goto("/dev/components");
  expect(response?.status()).toBe(200);
  await expect(page.locator(LIVE_PICKER)).toHaveCount(1);
  expect(await audit(page, LIVE_PICKER)).toEqual([]);
});

test("keyboard only: a tier arrow announces the new total, Tab reaches the date row, which scrolls to more dates", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/poland/product/amber-hour");
  // Hydrated: the island's first effect marks the card's sample shown (product-island.spec.ts).
  await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
    "aria-hidden",
    "false",
  );
  const live = page.locator('[aria-live="polite"]').filter({
    has: page.locator("[data-fo-price-total]"),
  });
  await expect(live).toHaveCount(1);
  const before = await live.textContent();

  const checked = page.locator('[data-fo-pdp-buy] input[name="tier"]:checked');
  const first = await checked.inputValue();
  await checked.focus();
  await page.keyboard.press("ArrowRight");
  const second = await checked.inputValue();
  expect(second).not.toBe(first);
  await expect(checked).toBeFocused();
  // The polite region carries the new total: the change is announced, not only painted.
  await expect(live).not.toHaveText(before ?? "");

  // Tab leaves the radio group for the date row. In `preview` every date is closed, so the row
  // itself is the tab stop, and the arrow keys scroll it to the dates beyond the first screen.
  await page.keyboard.press("Tab");
  const row = page.locator("[data-fo-date-grid] [tabindex='0']");
  await expect(row).toBeFocused();
  const start = await row.evaluate((element) => element.scrollLeft);
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => row.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(start);
});

test("keyboard only: the live picker's dates are arrowed and its submit is the next tab stop", async ({
  page,
}) => {
  await page.goto("/dev/components");
  const picker = page.locator(LIVE_PICKER);
  const checked = picker.locator('input[type="radio"]:checked');
  const first = await checked.inputValue();
  await checked.focus();
  await page.keyboard.press("ArrowRight");
  expect(await checked.inputValue()).not.toBe(first);
  await expect(checked).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(picker.locator('button[type="submit"]')).toBeFocused();
});
