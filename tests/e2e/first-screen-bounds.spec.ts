/**
 * T-126 (spec 004 §14 A-orchestrator-2026-12-10m, AC-120; spec 043 §14 A-orchestrator-2026-12-10n;
 * TASK-628; the `d1210` blocks of `home-desktop`, `country-occasion-desktop` and
 * `country-occasion-mobile`): the first screen keeps its bounds under the approved header.
 *
 * On CI's build, first visit, scrolled to the top, web fonts loaded:
 *  (a) `/en` and `/en-gb` at 1440 × 900 and 390 × 844: the first card's photograph top at most the
 *      viewport height less 160 px (spec 004 AC-94);
 *  (b) spec 043 AC-41's three country listings in `en` and `en-gb` at 1280 × 800: every first-row
 *      price fully inside the viewport;
 *  (c) on each of those pages and sizes, the header's measured height is `HEADER_STICKY_HEIGHTS`
 *      for that width;
 *  (d) every displayed link, button, chip and form control whose box starts above the first
 *      card's bottom, except a link inside a running sentence, is at least 44 × 44 CSS px;
 *  (e) the H1's computed `font-size` is its step's value at that viewport, within 0.5 px.
 *
 * Red with the hero card's top padding put back to 26 px (bound (a) at 1440), with one first-screen
 * chip at 40 px (clause (d)), and with the header 8 px taller (clause (c)). Every measured number is
 * printed as a `[measured]` line, so the CI log carries it.
 */
import { type Page, expect, test } from "@playwright/test";

import { NO_LOCALE_CHOICE } from "../support/locale-choice.ts";

/** AC-94: the first card's photograph starts at least 160 px above the viewport's foot. */
const FIRST_CARD_MARGIN = 160;
/**
 * `HEADER_STICKY_HEIGHTS` (`src/modules/ui/layout/header-model.ts`), restated: the model pulls the
 * i18n barrel, which a Playwright worker does not load, and `tests/unit/header-search.test.tsx`
 * pins the constant to these same numbers, so the two cannot part silently.
 */
const HEADER_STICKY_HEIGHTS = {
  phone: 122,
  mobile: 113,
  desktop: 113,
} as const;

/** The target size every control keeps (spec 004 §5.3; AC-120 (d)). */
const TARGET = 44;

const HOME_FIRST_CARD =
  '[data-fo-home-section="selection"] li:first-child article';
const LISTING_FIRST_CARD =
  "main [data-fo-listing-grid] > li:first-child article";

/**
 * The H1's step at a viewport (AC-120 (e)): the home's board H1 is 56 px from `md` and
 * `clamp(26px, 7.95vw, 32px)` below (`HomeHero`); the country listings' is `--text-3xl-fluid`,
 * `clamp(32px, min(3.6vw, 5.8vh), 46px)` (spec 043 AC-51).
 */
function h1Size(
  kind: "home" | "listing",
  size: { width: number; height: number },
): number {
  const clamp = (low: number, value: number, high: number): number =>
    Math.min(Math.max(value, low), high);
  if (kind === "home") {
    return size.width >= 768 ? 56 : clamp(26, 0.0795 * size.width, 32);
  }
  return clamp(32, Math.min(0.036 * size.width, 0.058 * size.height), 46);
}

const CASES = [
  ...["/en", "/en-gb"].flatMap((url) =>
    [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ].map((size) => ({ url, size, kind: "home" as const })),
  ),
  ...[
    "/en/poland/flowers",
    "/en/poland/flowers/birthday-flowers",
    "/en/poland/occasions/mothers-day",
    "/en-gb/poland/flowers",
    "/en-gb/poland/flowers/birthday-flowers",
    "/en-gb/poland/occasions/mothers-day",
  ].map((url) => ({
    url,
    size: { width: 1280, height: 800 },
    kind: "listing" as const,
  })),
];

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
  size: { width: number; height: number },
): Promise<void> {
  await page.setViewportSize(size);
  const response = await page.goto(url);
  expect(response?.status(), url).toBe(200);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
}

test.describe("T-126: the first screen under the approved header (AC-120)", () => {
  for (const { url, size, kind } of CASES) {
    test(`${url} at ${String(size.width)} × ${String(size.height)}`, async ({
      page,
    }) => {
      await open(page, url, size);
      const firstCard = kind === "home" ? HOME_FIRST_CARD : LISTING_FIRST_CARD;
      const measured = await page.evaluate(
        ({ cardSelector, listing, target }) => {
          const card = document.querySelector(cardSelector);
          const cardBox = card?.getBoundingClientRect();
          // The first card's displayed photograph (a card may draw it twice, one per width).
          const photo = Array.from(
            card?.querySelectorAll("[data-fo-media-slot], img, picture") ?? [],
          )
            .map((element) => element.getBoundingClientRect())
            .find((box) => box.width > 0 && box.height > 0);
          const header = document.querySelector("[data-fo-header]");
          const h1 = document.querySelector("main h1");
          // The first row's price bottoms (bound (b)).
          const cards = Array.from(
            document.querySelectorAll(
              "main [data-fo-listing-grid] > li article",
            ),
          );
          const rowTop = cards[0]?.getBoundingClientRect().top ?? 0;
          const prices = cards
            .filter(
              (element) =>
                Math.abs(element.getBoundingClientRect().top - rowTop) < 1,
            )
            .map(
              (element) =>
                element
                  .querySelector("[data-fo-price] > :first-child")
                  ?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY,
            );
          // Clause (d): every displayed control that starts above the first card's bottom.
          const fold = cardBox?.bottom ?? Number.POSITIVE_INFINITY;
          const inSentence = (element: Element): boolean => {
            if (element.tagName !== "A") return false;
            const block = element.closest("p");
            if (block === null) return false;
            const own = (element.textContent ?? "").trim();
            return (block.textContent ?? "").trim().length > own.length;
          };
          const short: string[] = [];
          for (const element of Array.from(
            document.querySelectorAll(
              'a[href], button, summary, select, textarea, input:not([type="hidden"]), [role="button"]',
            ),
          )) {
            if (!element.checkVisibility({ visibilityProperty: true }))
              continue;
            const box = element.getBoundingClientRect();
            // A visually hidden element (the skip link, a radio behind its label) keeps 1 × 1.
            if (box.width <= 1 || box.height <= 1) continue;
            if (box.top >= fold) continue;
            if (inSentence(element)) continue;
            if (box.width < target - 0.5 || box.height < target - 0.5) {
              const name =
                element.getAttribute("aria-label") ??
                (element.textContent ?? "").trim().slice(0, 30);
              short.push(
                `${element.tagName.toLowerCase()} "${name}" ${box.width.toFixed(1)}×${box.height.toFixed(1)}`,
              );
            }
          }
          return {
            photoTop: photo?.top ?? Number.POSITIVE_INFINITY,
            headerHeight: header?.getBoundingClientRect().height ?? -1,
            h1Size: Number.parseFloat(
              h1 === null ? "0" : getComputedStyle(h1).fontSize,
            ),
            prices: listing ? prices : [],
            short,
          };
        },
        {
          cardSelector: firstCard,
          listing: kind === "listing",
          target: TARGET,
        },
      );
      console.log(
        `[measured] ${url} ${String(size.width)}x${String(size.height)}: first photo top ${measured.photoTop.toFixed(1)}, header ${measured.headerHeight.toFixed(1)}, H1 ${measured.h1Size.toFixed(2)} px${measured.prices.length > 0 ? `, first-row price bottom ${Math.max(...measured.prices).toFixed(1)}` : ""}`,
      );

      // (a) The home's first card photograph.
      if (kind === "home") {
        expect(
          measured.photoTop,
          "first card photograph top",
        ).toBeLessThanOrEqual(size.height - FIRST_CARD_MARGIN);
      }
      // (b) Every first-row price inside the viewport.
      if (kind === "listing") {
        expect(measured.prices.length, "cards in the first row").toBe(4);
        for (const bottom of measured.prices) {
          expect(bottom, "first-row price bottom").toBeLessThanOrEqual(
            size.height + 0.5,
          );
        }
      }
      // (c) The header is the height the model records for this width.
      const expectedHeader =
        size.width < 768
          ? HEADER_STICKY_HEIGHTS.phone
          : size.width < 1280
            ? HEADER_STICKY_HEIGHTS.mobile
            : HEADER_STICKY_HEIGHTS.desktop;
      expect(measured.headerHeight, "header height").toBeCloseTo(
        expectedHeader,
        0,
      );
      // (d) No control above the first card's bottom under 44 × 44.
      expect(measured.short, "controls under 44 × 44").toStrictEqual([]);
      // (e) The H1's step.
      expect(
        Math.abs(measured.h1Size - h1Size(kind, size)),
        `H1 ${String(measured.h1Size)} px`,
      ).toBeLessThanOrEqual(0.5);
    });
  }
});
