/**
 * The whole-site sweep's layout defects, one case per QA id at 390 and 1440 (TASK-533;
 * `docs/audits/qa-2026-12-08.md`; spec 004's layout, spec 008's hubs, spec 045's header).
 *
 *  - **QA-07**: no country-less flower or occasion hub scrolls sideways, in every locale. Red on
 *    `main`: the hub head's implicit `auto` grid column grew to the picker's phone chip row
 *    (`scrollWidth` 596 to 659 at 390).
 *  - **QA-16**: on the phone, the product page's docked bar keeps each button in its 52 px pill.
 *    Red on `main`: `pl`'s "Wypróbuj zamówienie demonstracyjne" took three lines, 55 px tall.
 *  - **QA-24**: the destination picker holds one button per shop country today, Spain included.
 *    Red on `main`: six buttons, Spain reachable only by typing.
 *  - **QA-30**: the open phone Menu shows one search field, its own, over the header's row.
 *    Red on `main`: the header's field and the Menu's stacked, both visible.
 *
 * Every case also asserts the page does not scroll sideways at its width. Viewports are set per
 * case, so the cases run in the desktop project only.
 */
import { type Page, expect, test } from "@playwright/test";

import { SHOP_COUNTRIES_TODAY } from "../support/home-today.ts";

const WIDTHS = [390, 1440] as const;

/** One flower hub and one occasion hub per locale (spec 008; `../support/language-links.ts`). */
const HUBS = [
  "/en/flowers/roses",
  "/en-gb/flowers/roses",
  "/de/blumen/rosen",
  "/pl/kwiaty/roze",
  "/en/occasions/birthday",
  "/en-gb/occasions/birthday",
  "/de/anlaesse/geburtstag",
  "/pl/okazje/urodziny",
] as const;

const PRODUCTS = [
  "/en/poland/product/amber-hour",
  "/en-gb/poland/product/amber-hour",
  "/de/polen/produkt/amber-hour",
  "/pl/polska/produkt/amber-hour",
] as const;

/** The pages whose picker QA-24 names: the home and a hub of each type. */
const PICKERS = [
  { path: "/en", picker: "[data-fo-home-picker]" },
  { path: "/en/flowers/roses", picker: "[data-fo-hub-picker]" },
  { path: "/en/occasions/birthday", picker: "[data-fo-hub-picker]" },
] as const;

const MENU_PAGES = ["/en", "/de/blumen/rosen", "/pl/polska/produkt/amber-hour"];

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the viewport is set per case");
});

async function open(page: Page, width: number, path: string): Promise<void> {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const response = await page.goto(path);
  expect(response?.status(), path).toBe(200);
}

/** The document is no wider than the viewport: no sideways scroll. */
async function expectNoSidewaysScroll(page: Page, path: string): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth, `${path} scrollWidth`).toBeLessThanOrEqual(innerWidth);
}

for (const width of WIDTHS) {
  test.describe(`at ${width} px`, () => {
    test("QA-07: no country-less hub scrolls sideways, in every locale", async ({
      page,
    }) => {
      for (const path of HUBS) {
        await open(page, width, path);
        await expectNoSidewaysScroll(page, path);
        // The picker's card ends inside the viewport.
        const end = await page
          .locator("[data-fo-hub-picker]")
          .evaluate((form) => form.getBoundingClientRect().right);
        expect(end, path).toBeLessThanOrEqual(width);
      }
    });

    test("QA-16: the product page's docked bar keeps each button in its pill", async ({
      page,
    }) => {
      for (const path of PRODUCTS) {
        await open(page, width, path);
        await expectNoSidewaysScroll(page, path);
        const bar = page.locator("[data-fo-action-bar]");
        if (width === 1440) {
          await expect(bar, path).toBeHidden();
          continue;
        }
        const boxes = await bar.evaluate((node) => {
          const outer = node.getBoundingClientRect();
          return [...node.querySelectorAll("button")].map((button) => {
            const box = button.getBoundingClientRect();
            return {
              height: Math.round(box.height),
              inside:
                box.top >= outer.top &&
                box.bottom <= outer.bottom &&
                box.left >= outer.left &&
                box.right <= outer.right,
            };
          });
        });
        expect(boxes.length, path).toBeGreaterThan(0);
        for (const box of boxes) {
          // The pill is 52 px: a third line would make it taller and spill out of the bar.
          expect(box, path).toEqual({ height: 52, inside: true });
        }
      }
    });

    test("QA-24: the destination picker holds every shop country, Spain included", async ({
      page,
    }) => {
      const expected = SHOP_COUNTRIES_TODAY.map((code) => code.toLowerCase());
      for (const { path, picker } of PICKERS) {
        await open(page, width, path);
        await expectNoSidewaysScroll(page, path);
        const chips = await page
          .locator(`${picker} [data-fo-choose-chip]`)
          .evaluateAll((nodes) =>
            nodes.map((node) => (node as HTMLButtonElement).value),
          );
        expect(chips, path).toStrictEqual(expected);
      }
    });

    test("QA-30: the open phone Menu shows one search field", async ({
      page,
    }) => {
      for (const path of MENU_PAGES) {
        await open(page, width, path);
        await expectNoSidewaysScroll(page, path);
        const summary = page.locator("[data-fo-menu-summary]");
        if (width === 1440) {
          await expect(summary, path).toBeHidden();
          continue;
        }
        await summary.click();
        await expect(page.locator("details[data-fo-menu][open]")).toHaveCount(
          1,
        );
        // One field on screen: the Menu's own; the header's row is covered and hidden.
        await expect(
          page.locator("form[data-fo-header-search-form]:visible"),
          path,
        ).toHaveCount(1);
        await expect(
          page.locator(
            "[data-fo-menu-search] form[data-fo-header-search-form]",
          ),
          path,
        ).toBeVisible();
        // The panel drops from the 64 px row's foot, over the search row: no blank band. Read
        // once its entrance (a short slide) has finished.
        await page
          .locator("[data-fo-menu-panel]")
          .evaluate((panel) =>
            Promise.all(panel.getAnimations().map((motion) => motion.finished)),
          );
        const offset = await page.evaluate(() => {
          const header = document.querySelector("[data-fo-header]");
          const panel = document.querySelector("[data-fo-menu-panel]");
          return header === null || panel === null
            ? null
            : Math.round(
                panel.getBoundingClientRect().top -
                  header.getBoundingClientRect().top,
              );
        });
        expect(offset, path).toBe(64);
      }
    });
  });
}
