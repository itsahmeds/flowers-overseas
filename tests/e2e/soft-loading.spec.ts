/**
 * Motion 16, soft loading, in the browser (spec 042 §5.3.4; AC-15, AC-16; T-15, T-16 e2e
 * halves; TASK-310).
 *
 * T-15: every non-priority photograph box on a listing and a product page has a computed
 * `background-image` equal to its asset's `placeholder` in `seed/data/media-lqip.json`; the
 * priority box has `background-color` equal to its asset's `fill` and no `background-image`.
 * T-16: on the home, a listing and a product page at 1440 x 900 and 390 x 844, the
 * `largest-contentful-paint` entry's element is the priority `<img>` (or, on a phone, its same-size
 * twin in the first row of cards, which can paint first), never a box; images other
 * than the priority one keep motion 11's fade marker and the priority image has none; no layout
 * shift has a photograph box or anything in one as its source (the pages' remaining shift, about
 * 0.0001, is a web font's text reflow, which this idea does not touch). The decoded-bytes cap and
 * the HTML growth are unit tests
 * (`tests/unit/media-lqip.test.ts`, `tests/unit/interactions-budget.test.ts`).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { expect, type Page, test } from "@playwright/test";

const lqip = new Map(
  (
    JSON.parse(
      readFileSync(resolve(process.cwd(), "seed/data/media-lqip.json"), "utf8"),
    ) as { rows: { assetId: string; placeholder: string; fill: number[] }[] }
  ).rows.map((row) => [row.assetId, row]),
);

const HOME = "/en-gb";
const LISTING = "/en-gb/poland/flowers";
const PRODUCT = "/en-gb/poland/product/amber-hour";

/** The spec sets each window itself, so one project runs it. */
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "e2e-desktop", "sizes set per test");
});

const SIZES = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
] as const;

interface Box {
  readonly assetId: string;
  readonly priority: boolean;
  readonly fade: boolean;
  readonly backgroundImage: string;
  readonly backgroundColor: string;
}

/** Every photograph box on the page: the box around each `<picture>`. */
async function boxes(page: Page): Promise<Box[]> {
  return await page.$$eval("[data-fo-media-asset]:has(> picture)", (nodes) =>
    nodes.map((node) => {
      const img = node.querySelector("img");
      const style = getComputedStyle(node);
      return {
        assetId: node.getAttribute("data-fo-media-asset") ?? "",
        priority: img?.getAttribute("fetchpriority") === "high",
        fade: img?.hasAttribute("data-fo-fade") ?? false,
        backgroundImage: style.backgroundImage,
        backgroundColor: style.backgroundColor,
      };
    }),
  );
}

test.describe("T-15: each box paints its placeholder, the priority box its colour", () => {
  for (const path of [LISTING, PRODUCT]) {
    test(`${path}`, async ({ page }) => {
      expect((await page.goto(path))?.status()).toBe(200);
      const found = await boxes(page);
      expect(found.length).toBeGreaterThan(1);
      expect(found.filter((box) => box.priority)).toHaveLength(1);
      for (const box of found) {
        const row = lqip.get(box.assetId);
        expect(row, box.assetId).toBeDefined();
        if (box.priority) {
          expect(box.backgroundImage, box.assetId).toBe("none");
          expect(box.backgroundColor, box.assetId).toBe(
            `rgb(${(row?.fill ?? []).join(", ")})`,
          );
        } else {
          expect(box.backgroundImage, box.assetId).toBe(
            `url("${row?.placeholder ?? ""}")`,
          );
        }
      }
    });
  }
});

test.describe("T-16: the LCP entry is the priority image, never a placeholder box", () => {
  for (const size of SIZES) {
    for (const path of [HOME, LISTING, PRODUCT]) {
      test(`${path} at ${String(size.width)} x ${String(size.height)}`, async ({
        page,
      }) => {
        await page.setViewportSize(size);
        await page.addInitScript(() => {
          const record = { lcp: [] as string[], boxShifts: 0 };
          (window as unknown as { __soft: typeof record }).__soft = record;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              const element = (entry as unknown as { element?: Element })
                .element;
              // A phone's first row holds two cards of one size, so whichever paints first stays
              // the candidate (`lcp.spec.ts`): the priority image's twin in that row is named
              // apart from any other element.
              // A per-width priority image (A24 clause 5) is hidden outside its range: the
              // displayed one is the page's candidate.
              const priority = [
                ...document.querySelectorAll('img[fetchpriority="high"]'),
              ].find((img) => img.getBoundingClientRect().width > 0);
              const area = (node: Element | null | undefined): number => {
                const rect = node?.getBoundingClientRect();
                return rect === undefined
                  ? -1
                  : Math.round(rect.width * rect.height);
              };
              record.lcp.push(
                element === undefined || element === null
                  ? ""
                  : element === priority
                    ? "priority-img"
                    : element.tagName === "IMG" &&
                        area(element) === area(priority) &&
                        area(element) > 0
                      ? "priority-twin-img"
                      : `${element.tagName}${element.hasAttribute("data-fo-media-asset") ? "[box]" : ""}`,
              );
            }
          }).observe({ type: "largest-contentful-paint", buffered: true });
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
              const sources =
                (entry as unknown as { sources?: { node?: Node | null }[] })
                  .sources ?? [];
              for (const source of sources) {
                const node = source.node;
                const element =
                  node instanceof Element
                    ? node
                    : (node?.parentElement ?? null);
                if (element?.closest("[data-fo-media-asset]") != null) {
                  record.boxShifts += 1;
                }
              }
            }
          }).observe({ type: "layout-shift", buffered: true });
        });

        expect((await page.goto(path))?.status()).toBe(200);
        await page.waitForLoadState("networkidle");
        const record = await page.evaluate(
          () =>
            (
              window as unknown as {
                __soft: { lcp: string[]; boxShifts: number };
              }
            ).__soft,
        );
        expect(
          ["priority-img", "priority-twin-img"],
          record.lcp.join(", "),
        ).toContain(record.lcp.at(-1));
        expect(record.lcp.some((tag) => tag.endsWith("[box]"))).toBe(false);
        expect(record.boxShifts).toBe(0);

        const found = await boxes(page);
        for (const box of found) {
          expect(box.fade, box.assetId).toBe(!box.priority);
        }
      });
    }
  }
});
