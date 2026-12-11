/**
 * The buy section holds still when the display face swaps in (spec 004 §14 A21 clause 3: matched
 * fallback metrics on every face, zero shift; TASK-654, finding FONT-1).
 *
 * Fraunces is never preloaded on the product page, so the buy section is first painted in the
 * metric-matched fallback and Fraunces replaces it a few hundred milliseconds later. Before
 * TASK-654 that swap moved two things (measured by TASK-652 on PR 878):
 *  - a date chip's date, one centred and balanced string ("Tue, 15 Dec"), broke into its two lines
 *    at a different place in the fallback than in Fraunces, on the days such a date is in the row;
 *  - the price line's "Includes VAT and delivery" sat 12 px after the price on one line, so it
 *    moved by the difference between the two faces' widths of the price (6 px at 1280).
 * The chip now prints fixed lines, the weekday over the date (the `d1210` board's `.pv-day`), each
 * on one line; from `md` the inclusive text has a line of its own under the price, and below `md`
 * (where the block sits at the sheet's end and a wider price moved its starting edge 7 px) the
 * block's direction is opposite to the page's, so its starting edge is that fixed end.
 *
 * **The test makes the swap happen, in view, and counts from the first paint.** It holds every
 * Fraunces file at the network, opens the page in a viewport tall enough for the whole buy section
 * (so a shift anywhere in it is counted; the browser counts none outside the viewport), lets every
 * other face load and the page settle in the fallback, then lets Fraunces in. From the first paint
 * on, no layout shift may name a source inside the buy section: **exactly 0**, no tolerance. It
 * proves its own subject: Fraunces was asked for and held, the buy section was in view, and after
 * the release the price is set in Fraunces. Each shift is recorded with its sources and their
 * rects, so a red run names what moved. Both e2e projects run it (1280 and the 412 px phone).
 *
 * **The phone's docked bar holds still too (TASK-677, finding FONT-2).** The bar
 * (`StickyActionBar`) sits outside the buy section and prints the selected price in Fraunces at
 * its inline start, with the action filling the rest. Fraunces sets that price about 7 px wider
 * than the fallback, so on main the swap moved the action's starting edge 7 px (run 48711850825,
 * mobile: `div "Try a demo order" 136.6 -> 143.6`). The second case holds Fraunces the same way at
 * the phone width (the bar is drawn below `md` only), proves the bar is drawn, in view and prints
 * the buy section's price, lets Fraunces in, proves the bar's price is then set in Fraunces, and
 * counts every shift from the first paint with a source inside the bar: **exactly 0**.
 */
import { type Page, expect, test } from "@playwright/test";

const POLAND_PDPS = [
  "/en/poland/product/amber-hour",
  "/en-gb/poland/product/amber-hour",
  "/de/polen/produkt/amber-hour",
  "/pl/polska/produkt/amber-hour",
] as const;

/** Every Fraunces file `next/font/local` serves: roman and italic, Latin, Latin-Ext and the em. */
const DISPLAY_FACE_FILE = /\/fraunces_[^/]*\.woff2(?:\?.*)?$/u;

/** The `@font-face` families `next/font/local` names after the exports in `modules/ui/fonts`. */
const DISPLAY_FAMILY = /^["']?display(?:Font|FontExt|EmFont)["']?$/u;

/** Tall enough that the whole buy section, chips and price line included, is in the viewport. */
const TALL = 2400;

const REGION = "[data-fo-pdp-buy]";

/** The phone's docked bar (`StickyActionBar`), outside the buy section. */
const BAR = "[data-fo-action-bar]";

/** The bar is drawn below `md` only: the e2e-mobile project's width, set on both projects. */
const PHONE = 412;

/** Each layout shift with its sources and their rects, from the first paint on. */
async function recordShiftSources(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const store = window as unknown as {
      __foFontShifts: {
        value: number;
        at: number;
        sources: { node: Node | null; from: string; to: string }[];
      }[];
    };
    store.__foFontShifts = [];
    const box = (rect: DOMRectReadOnly): string =>
      `${rect.x.toFixed(1)},${rect.y.toFixed(1)} ${rect.width.toFixed(1)}x${rect.height.toFixed(1)}`;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: readonly {
            node: Node | null;
            previousRect: DOMRectReadOnly;
            currentRect: DOMRectReadOnly;
          }[];
        };
        if (shift.hadRecentInput) continue;
        store.__foFontShifts.push({
          value: shift.value,
          at: shift.startTime,
          sources: (shift.sources ?? []).map((source) => ({
            node: source.node,
            from: box(source.previousRect),
            to: box(source.currentRect),
          })),
        });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/**
 * Every shift recorded so far with a source inside `inside`, or with no source the page can still
 * name (counted, never dropped): their sum, and each one described.
 */
async function shiftsInside(
  page: Page,
  inside: string,
): Promise<{ total: number; described: string[] }> {
  return page.evaluate((region) => {
    const store = window as unknown as {
      __foFontShifts?: {
        value: number;
        at: number;
        sources: { node: Node | null; from: string; to: string }[];
      }[];
    };
    const element = (node: Node | null): Element | null =>
      node === null
        ? null
        : node.nodeType === Node.ELEMENT_NODE
          ? (node as Element)
          : node.parentElement;
    const name = (node: Node | null): string => {
      const own = element(node);
      if (own === null) return "(gone)";
      const marks = [...own.attributes]
        .filter((attribute) => attribute.name.startsWith("data-fo"))
        .map((attribute) => `[${attribute.name}]`)
        .join("");
      const text = (node?.textContent ?? "").trim().slice(0, 40);
      return `${own.tagName.toLowerCase()}${marks} "${text}"`;
    };
    const entries = (store.__foFontShifts ?? []).filter(
      (entry) =>
        entry.sources.length === 0 ||
        entry.sources.some(
          (source) =>
            element(source.node) === null ||
            element(source.node)?.closest(region) != null,
        ),
    );
    return {
      total: entries.reduce((sum, entry) => sum + entry.value, 0),
      described: entries.map(
        (entry) =>
          `${String(entry.value)} at ${String(Math.round(entry.at))} ms: ${entry.sources
            .map(
              (source) => `${name(source.node)} ${source.from} -> ${source.to}`,
            )
            .join("; ")}`,
      ),
    };
  }, inside);
}

for (const url of POLAND_PDPS) {
  test(`${url}: Fraunces swapping in moves nothing in the buy section, from the first paint`, async ({
    page,
  }) => {
    const width = page.viewportSize()?.width ?? 1280;
    await page.setViewportSize({ width, height: TALL });
    await recordShiftSources(page);
    let letFrauncesIn = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      letFrauncesIn = resolve;
    });
    const asked: string[] = [];
    await page.route(DISPLAY_FACE_FILE, async (route) => {
      asked.push(route.request().url());
      await held;
      await route.continue();
    });

    // The load event waits for the held face, so the page counts as there at DOMContentLoaded.
    await page.goto(url, { waitUntil: "domcontentloaded" });
    // Hydrated: the card island's first effect marks the sample shown.
    await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    // The page asked for Fraunces and is drawn in the fallback while the files are held.
    await expect.poll(() => asked.length).toBeGreaterThan(0);

    // Everything else settles first: every other face that is loading has loaded (Caveat's swap
    // is its own test's subject and moves nothing), and the page has painted since.
    const before = await page.evaluate(
      async ({ family, region }) => {
        const display = new RegExp(family, "u");
        const frame = (): Promise<void> =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        for (;;) {
          const loading = [...document.fonts].filter(
            (font) => font.status === "loading" && !display.test(font.family),
          );
          if (loading.length === 0) break;
          await Promise.allSettled(loading.map((font) => font.loaded));
          await frame();
        }
        await frame();
        await frame();
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 300);
        });
        const inView = (selector: string): boolean => {
          const nodes = [...document.querySelectorAll(`${region} ${selector}`)];
          return (
            nodes.length > 0 &&
            nodes.every((node) => {
              const rect = node.getBoundingClientRect();
              return rect.top >= 0 && rect.bottom <= window.innerHeight;
            })
          );
        };
        const price = document.querySelector(`${region} [data-fo-pdp-price]`);
        return {
          displayFaces: [...document.fonts]
            .filter((font) => display.test(font.family))
            .map((font) => font.status),
          priceInView: inView("[data-fo-pdp-price]"),
          chipsInView: inView("[data-fo-date-grid] label[data-fo-date]"),
          priceFamily:
            price === null
              ? ""
              : getComputedStyle(price.querySelector("strong") ?? price)
                  .fontFamily,
        };
      },
      { family: DISPLAY_FAMILY.source, region: REGION },
    );
    expect(before.displayFaces, "Fraunces is still held").not.toContain(
      "loaded",
    );
    expect(before.priceInView, "the price line is in view").toBe(true);
    expect(before.chipsInView, "the date row is in view").toBe(true);

    letFrauncesIn();
    const after = await page.evaluate(
      async ({ family, region }) => {
        const display = new RegExp(family, "u");
        const strong = document.querySelector(
          `${region} [data-fo-pdp-price] strong`,
        );
        // Wait on the Fraunces faces themselves: `document.fonts.load()` with the element's whole
        // stack would also try the stack's `local()` fallback faces, which a Linux runner lacks.
        await Promise.allSettled(
          [...document.fonts]
            .filter(
              (font) => display.test(font.family) && font.status === "loading",
            )
            .map((font) => font.loaded),
        );
        await document.fonts.ready;
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 500);
        });
        const style = strong === null ? null : getComputedStyle(strong);
        return {
          displayFaces: [...document.fonts]
            .filter((font) => display.test(font.family))
            .map((font) => font.status),
          // The price's stack names Fraunces first, and Fraunces' roman face for its text is in.
          priceInFraunces:
            style !== null &&
            /^["']?displayFont/u.test(style.fontFamily) &&
            document.fonts.check(
              `${style.fontWeight} ${style.fontSize} displayFont`,
              strong?.textContent ?? "",
            ),
        };
      },
      { family: DISPLAY_FAMILY.source, region: REGION },
    );
    expect(after.displayFaces, "Fraunces came in").toContain("loaded");
    expect(after.priceInFraunces, "the price is set in Fraunces").toBe(true);

    const moved = await shiftsInside(page, REGION);
    expect(
      moved.total,
      [`price family ${before.priceFamily}`, ...moved.described].join("\n"),
    ).toBe(0);
  });
}

for (const url of POLAND_PDPS) {
  test(`${url}: Fraunces swapping in moves nothing in the phone's docked bar, from the first paint`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: PHONE, height: TALL });
    await recordShiftSources(page);
    let letFrauncesIn = (): void => undefined;
    const held = new Promise<void>((resolve) => {
      letFrauncesIn = resolve;
    });
    const asked: string[] = [];
    await page.route(DISPLAY_FACE_FILE, async (route) => {
      asked.push(route.request().url());
      await held;
      await route.continue();
    });

    await page.goto(url, { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-fo-card-sample]")).toHaveAttribute(
      "aria-hidden",
      "false",
    );
    await expect.poll(() => asked.length).toBeGreaterThan(0);

    // As above: every other face settles first, then the bar is read in the fallback.
    const before = await page.evaluate(
      async ({ family, bar, region }) => {
        const display = new RegExp(family, "u");
        const frame = (): Promise<void> =>
          new Promise<void>((resolve) => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        for (;;) {
          const loading = [...document.fonts].filter(
            (font) => font.status === "loading" && !display.test(font.family),
          );
          if (loading.length === 0) break;
          await Promise.allSettled(loading.map((font) => font.loaded));
          await frame();
        }
        await frame();
        await frame();
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 300);
        });
        const node = document.querySelector(bar);
        const rect = node?.getBoundingClientRect();
        return {
          displayFaces: [...document.fonts]
            .filter((font) => display.test(font.family))
            .map((font) => font.status),
          barDrawn:
            node !== null &&
            node.getAttribute("data-fo-action-bar") === "shown" &&
            getComputedStyle(node).display !== "none",
          barInView:
            rect !== undefined &&
            rect.height > 0 &&
            rect.top >= 0 &&
            rect.bottom <= window.innerHeight,
          barPrice:
            document
              .querySelector(`${bar} [data-fo-action-bar-price] strong`)
              ?.textContent?.trim() ?? "",
          buyPrice:
            document
              .querySelector(`${region} [data-fo-pdp-price] bdi`)
              ?.textContent?.trim() ?? "(none)",
        };
      },
      { family: DISPLAY_FAMILY.source, bar: BAR, region: REGION },
    );
    expect(before.displayFaces, "Fraunces is still held").not.toContain(
      "loaded",
    );
    expect(before.barDrawn, "the docked bar is drawn").toBe(true);
    expect(before.barInView, "the docked bar is in view").toBe(true);
    expect(
      before.barPrice,
      "the bar prints the buy section's price, once and visibly",
    ).toBe(before.buyPrice);

    letFrauncesIn();
    const after = await page.evaluate(
      async ({ family, bar }) => {
        const display = new RegExp(family, "u");
        const strong = document.querySelector(
          `${bar} [data-fo-action-bar-price] strong`,
        );
        await Promise.allSettled(
          [...document.fonts]
            .filter(
              (font) => display.test(font.family) && font.status === "loading",
            )
            .map((font) => font.loaded),
        );
        await document.fonts.ready;
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 500);
        });
        const style = strong === null ? null : getComputedStyle(strong);
        return {
          displayFaces: [...document.fonts]
            .filter((font) => display.test(font.family))
            .map((font) => font.status),
          // The bar's price names Fraunces first, and Fraunces' roman face for its text is in.
          priceInFraunces:
            style !== null &&
            /^["']?displayFont/u.test(style.fontFamily) &&
            document.fonts.check(
              `${style.fontWeight} ${style.fontSize} displayFont`,
              strong?.textContent ?? "",
            ),
        };
      },
      { family: DISPLAY_FAMILY.source, bar: BAR },
    );
    expect(after.displayFaces, "Fraunces came in").toContain("loaded");
    expect(after.priceInFraunces, "the bar's price is set in Fraunces").toBe(
      true,
    );

    const moved = await shiftsInside(page, BAR);
    expect(moved.total, moved.described.join("\n")).toBe(0);
  });
}
