/**
 * Text fits from 768 to 1279 px (spec 004 §14 A-orchestrator-2026-12-09a; TASK-248).
 *
 *  - **T-124 / AC-118.** AC-41's nine pages in `en`, `en-gb`, `de` and `pl`, each at 768 × 1024,
 *    820 × 1180, 1024 × 768 and 1279 × 800: 144 page loads, with web fonts loaded and no cookies.
 *    Each page holds the three rules of `measureTextFit` (`../support/text-fit.ts`); a failure
 *    names the URL, the width, the locale, a selector for the element and its measured width.
 *  - **T-125 / AC-119.** One named case per bug id of the site test of 2026-10-18, at the width it
 *    was found at, each measuring its own element.
 *
 * **The country.** AC-118 takes the country pages for the first shop country in `sortWeight`
 * order, never a typed one: `SHOP_COUNTRIES_TODAY[0]`, the browser suite's copy of
 * `shopCountries()`, which `tests/unit/catalog-home.test.ts` pins to the data (the suite cannot
 * import the catalogue). Its slug in each locale comes from the country registry, its URLs from
 * `localePath`.
 *
 * Viewport-explicit geometry: it runs once, in `e2e-desktop`.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { expect, type Page, test } from "@playwright/test";

import { countrySlug } from "../../src/config/countries.ts";
import { slugFor } from "../../src/modules/catalog/slugs.ts";
import { localePath } from "../../src/modules/i18n/routing.ts";
import { atRest } from "../support/at-rest.ts";
import { SHOP_COUNTRIES_TODAY } from "../support/home-today.ts";
import { NO_LOCALE_CHOICE } from "../support/locale-choice.ts";
import {
  AC_118_OPTIONS,
  describeTextFit,
  measureTextFit,
  type TextFitColumn,
  type TextFitResult,
} from "../support/text-fit.ts";

const LOCALES = ["en", "en-gb", "de", "pl"] as const;
type Locale = (typeof LOCALES)[number];

const VIEWPORTS = [
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
  { width: 1024, height: 768 },
  { width: 1279, height: 800 },
] as const;
type Viewport = (typeof VIEWPORTS)[number];

const FIRST_SHOP_COUNTRY = SHOP_COUNTRIES_TODAY[0];

const ROOT = join(import.meta.dirname, "..", "..");

/** The locale's authored slug for a catalogue key (`de` and `pl` author their own). */
function slug(
  kind: "category" | "occasion",
  key: string,
  locale: Locale,
): string {
  const value = slugFor(kind, key, locale);
  if (value === undefined)
    throw new Error(`no ${kind} slug for ${key} in ${locale}`);
  return value;
}

/** AC-41's nine pages, in its order, for one locale. */
function pageSet(locale: Locale) {
  const country = countrySlug(FIRST_SHOP_COUNTRY, locale);
  const roses = slug("category", "roses", locale);
  return {
    home: localePath(locale, "home"),
    countryShop: localePath(locale, { pageType: "shopCategory", country }),
    countryCategory: localePath(locale, {
      pageType: "shopCategory",
      country,
      segments: [roses],
    }),
    countryOccasion: localePath(locale, {
      pageType: "occasions",
      country,
      segments: [slug("occasion", "mothers_day", locale)],
    }),
    occasionHub: localePath(
      locale,
      "occasions",
      slug("occasion", "birthday", locale),
    ),
    categoryHub: localePath(locale, "shopCategory", roses),
    occasionsIndex: localePath(locale, "occasions"),
    destinationsHub: localePath(locale, "destinations"),
    guide: localePath(locale, "destinations", country),
  } as const;
}
type PageName = keyof ReturnType<typeof pageSet>;

/**
 * The status a page answers. Every page of the set is a page in every locale but the guide: a
 * corridor guide exists only where its copy is authored (`content/corridors/{locale}/`; today
 * `en` and `en-gb`, `countries.ts` "the per-locale existence rule"). Where it is not, the URL
 * serves the localised not-found document, and that document is what the gate measures there.
 */
function expectedStatus(locale: Locale, name: PageName): 200 | 404 {
  if (name !== "guide") return 200;
  const guide = join(
    ROOT,
    "content",
    "corridors",
    locale,
    `${FIRST_SHOP_COUNTRY.toLowerCase()}-guide.md`,
  );
  return existsSync(guide) ? 200 : 404;
}

const CASES = LOCALES.flatMap((locale) =>
  (Object.entries(pageSet(locale)) as [PageName, string][]).flatMap(
    ([name, url]) =>
      VIEWPORTS.map((viewport) => ({
        locale,
        name,
        url,
        viewport,
        status: expectedStatus(locale, name),
      })),
  ),
);

test.use({ storageState: NO_LOCALE_CHOICE });

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "e2e-desktop",
    "viewport-explicit geometry; measured once, in e2e-desktop",
  );
});

async function open(
  page: Page,
  url: string,
  viewport: Viewport,
  status: 200 | 404 = 200,
): Promise<void> {
  await page.setViewportSize(viewport);
  const response = await page.goto(url);
  expect(response?.status(), url).toBe(status);
  await page.evaluate(() => document.fonts.ready);
  await atRest(page);
}

async function measure(page: Page, selector: string): Promise<TextFitResult> {
  return page
    .locator(selector)
    .first()
    .evaluate(measureTextFit, AC_118_OPTIONS);
}

test.describe("T-124: the 144 page loads of AC-118", () => {
  test("the case list holds 9 pages × 4 locales × 4 widths", () => {
    expect(CASES).toHaveLength(144);
    expect(new Set(CASES.map((entry) => entry.locale))).toEqual(
      new Set(LOCALES),
    );
  });

  for (const { locale, name, url, viewport, status } of CASES) {
    test(`${name} in ${locale} at ${String(viewport.width)} px: ${url}`, async ({
      page,
    }) => {
      await open(page, url, viewport, status);
      const { failures } = await measure(page, "body");
      expect(
        describeTextFit({ url, width: viewport.width, locale }, failures),
      ).toEqual([]);
    });
  }
});

test.describe("T-125: the four bugs of 2026-10-18, each at its width", () => {
  const enGb = pageSet("en-gb");

  test("Q18-04: the country occasion's note beside a date card is gone at 768", async ({
    page,
  }) => {
    await open(page, enGb.countryOccasion, VIEWPORTS[0]);
    // The head was rebuilt without a date card or a note column (spec 043 §14
    // A-founder-2026-10-22 item 7; TASK-289): the case asserts their absence, and the date line
    // that replaced them holds AC-118's column rule.
    await expect(page.locator("main [data-fo-date-card]")).toHaveCount(0);
    await expect(page.locator("main [data-fo-listing-note]")).toHaveCount(0);
    const { columns } = await measure(page, "main [data-fo-occasion-date]");
    expect(columns).toHaveLength(1);
    expect(columns[0]?.width).toBeGreaterThanOrEqual(
      columns[0]?.limit ?? Infinity,
    );
  });

  for (const viewport of [VIEWPORTS[0], VIEWPORTS[1]]) {
    for (const name of ["countryShop", "countryCategory"] as const) {
      test(`Q18-02, N-02: the ${name} count line is 12 advances wide at ${String(viewport.width)}`, async ({
        page,
      }) => {
        await open(page, enGb[name], viewport);
        const { columns } = await measure(
          page,
          'main [data-fo-listing-status-part="count"]',
        );
        expect(columns).toHaveLength(1);
        expect(columns[0]?.width).toBeGreaterThanOrEqual(
          columns[0]?.limit ?? Infinity,
        );
      });
    }
  }

  test("Q18-03: every sentence of the category hub's head is 12 advances wide at 1024", async ({
    page,
  }) => {
    await open(page, enGb.categoryHub, VIEWPORTS[2]);
    // The head's sentences: the H1, the lede and the no-money line (the picker's controls are
    // labels, held by AC-118).
    const sentences = await page
      .locator("main [data-fo-hub-head] :is(h1, p)")
      .all();
    const columns: TextFitColumn[] = [];
    for (const sentence of sentences) {
      const measured = await sentence.evaluate(measureTextFit, AC_118_OPTIONS);
      columns.push(...measured.columns);
    }
    // The H1 and the no-money line at least, each two words or more (the eyebrow is one word).
    expect(columns.length).toBeGreaterThanOrEqual(2);
    for (const column of columns) {
      expect(column.width, column.selector).toBeGreaterThanOrEqual(
        column.limit,
      );
    }
  });

  for (const locale of ["en-gb", "de"] as const) {
    for (const viewport of [VIEWPORTS[0], VIEWPORTS[1]]) {
      for (const [name, url] of (
        Object.entries(pageSet(locale)) as [PageName, string][]
      ).filter(([name]) => expectedStatus(locale, name) === 200)) {
        test(`Q18-05: the header's items are whole on ${name} in ${locale} at ${String(viewport.width)}`, async ({
          page,
        }) => {
          await open(page, url, viewport);
          const row = page.locator(
            'header nav[data-fo-header-band="categories"]',
          );
          const items = row.locator("summary");
          expect(await items.count()).toBeGreaterThan(0);
          if (
            (await row.evaluate(
              (element) => getComputedStyle(element).overflowX,
            )) === "auto"
          ) {
            await items.last().focus();
          }
          const outside = await row.evaluate((element) => {
            // The row's visible box: its own box cut by the viewport and every clipping ancestor.
            const box = element.getBoundingClientRect();
            let left = Math.max(box.left, 0);
            let right = Math.min(box.right, window.innerWidth);
            for (
              let node = element.parentElement;
              node !== null;
              node = node.parentElement
            ) {
              if (getComputedStyle(node).overflowX === "visible") continue;
              const clip = node.getBoundingClientRect();
              left = Math.max(left, clip.left + node.clientLeft);
              right = Math.min(
                right,
                clip.left + node.clientLeft + node.clientWidth,
              );
            }
            const scrolls = getComputedStyle(element).overflowX === "auto";
            const summaries = [...element.querySelectorAll("summary")];
            const measured = scrolls ? summaries.slice(-1) : summaries;
            return measured
              .map((summary) => ({
                text: summary.textContent,
                box: summary.getBoundingClientRect(),
              }))
              .filter(
                ({ box: item }) =>
                  item.left < left - 0.5 || item.right > right + 0.5,
              )
              .map(
                ({ text, box: item }) =>
                  `${text ?? ""}: ${String(item.left)} to ${String(item.right)} in ${String(left)} to ${String(right)}`,
              );
          });
          expect(outside).toEqual([]);
        });
      }
    }
  }
});
