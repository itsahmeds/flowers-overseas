/**
 * The language bar on the committed registry, where `de` and `pl` are shown (spec 003 §14
 * A-founder-2026-10-19d clauses 1 and 4; AC-28 (a) as the shown registry reads it, (h)'s repo
 * checks; AC-27's bar delta; AC-49's link; spec 004 AC-39 and T-41's e2e half; TASK-636).
 *
 * **(a) The rule, in a browser.** On `/en`, `/en-gb`, `/de` and `/pl`, at 390 × 844 and
 * 1280 × 800, with no `fo_locale` and each browser-language set, after hydration and network idle:
 * the bar shows exactly when the browser asks for a locale the page offers (a shown locale of
 * another primary language), and then offers that one locale; `<html>` holds the gate (`open`)
 * while it shows and carries none once the island has decided it stays closed. In every case no
 * request goes to `/api/geo`, no `fo_locale` is written by the visit, the URL is unchanged and no
 * main-frame navigation fired. A country header on the document request changes nothing.
 *
 * **The bar's behaviour.** One line over the top edge (48 px, full width, laid over the page: the
 * `<h1>` sits where a returning visitor's does), focus not moved into it, the page still scrolls,
 * the bar is the first stop after the skip link; close and `Esc` write the page's locale and the
 * bar goes; the name is a real link to the same page in that locale, whose click writes that
 * locale and lets the browser navigate.
 *
 * **AC-27.** The bar's chunk, resolved from the build output, is at most 3 KB Brotli.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { brotliCompressSync, constants } from "node:zlib";

import { type Browser, type Page, expect, test } from "@playwright/test";

import { lazyChunksCarrying } from "../support/consent.ts";
import { NO_LOCALE_CHOICE } from "../support/locale-choice.ts";

import { DEFERRED_ISLANDS } from "../../src/modules/ui/deferred/deferredSet.ts";

const SIZES = [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
] as const;

/** Per page: each browser-language set, and the one locale the bar offers for it, or none. */
const MATRIX: Readonly<
  Record<string, readonly (readonly [readonly string[], string | null])[]>
> = {
  "/en": [
    [["de-DE", "de"], "de"],
    [["pl-PL"], "pl"],
    [["en-GB"], null],
    [["en-US"], null],
  ],
  "/en-gb": [
    [["de-DE", "de"], "de"],
    [["pl-PL"], "pl"],
    [["en-US"], null],
  ],
  "/de": [
    [["en-US"], "en"],
    [["en-GB"], "en-gb"],
    [["pl-PL"], "pl"],
    [["de-AT"], null],
  ],
  "/pl": [
    [["de-DE", "de"], "de"],
    [["en-US"], "en"],
    [["pl-PL"], null],
  ],
};

const BAR = "[data-fo-language-popup]";
const DIST = resolve(import.meta.dirname, "../../.next");
const MARKER =
  DEFERRED_ISLANDS.find((island) => island.id === "language-popup")?.marker ??
  "missing:language-popup";

/** The bar island's chunk, by the file the build output records for it. */
function barChunk(): string {
  const carrying = lazyChunksCarrying(MARKER, DIST);
  if (carrying.length !== 1) {
    throw new Error(
      `expected one chunk carrying ${MARKER}, found ${String(carrying.length)}`,
    );
  }
  const chunk = carrying[0]!;
  if (statSync(join(DIST, chunk)).size === 0) {
    throw new Error(`${chunk} is empty`);
  }
  return chunk;
}

async function forceLanguages(
  page: Page,
  languages: readonly string[],
): Promise<void> {
  await page.addInitScript((values: readonly string[]) => {
    Object.defineProperty(navigator, "languages", {
      configurable: true,
      get: () => values,
    });
    Object.defineProperty(navigator, "language", {
      configurable: true,
      get: () => values[0],
    });
  }, languages);
}

const gateOf = (page: Page): Promise<string | null> =>
  page.evaluate(() =>
    document.documentElement.getAttribute("data-fo-locale-gate"),
  );

const localeCookie = async (page: Page): Promise<string | undefined> =>
  (await page.context().cookies()).find((cookie) => cookie.name === "fo_locale")
    ?.value;

/** Everything a visit did that AC-28 (a) reads, in one record. */
async function visit(
  page: Page,
  path: string,
  languages: readonly string[],
  headers: Record<string, string> = {},
) {
  const chunk = barChunk();
  const requests: string[] = [];
  const navigations: string[] = [];
  page.on("request", (request) => {
    requests.push(request.url());
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      navigations.push(request.url());
    }
  });
  await forceLanguages(page, languages);
  if (Object.keys(headers).length > 0) {
    await page.route(`**${path}`, async (route) =>
      route.continue({ headers: { ...route.request().headers(), ...headers } }),
    );
  }
  const response = await page.goto(path);
  expect(response?.status()).toBe(200);
  await page.waitForLoadState("networkidle");
  // The island has decided once the gate is no longer `pending`: held (`open`) or released.
  await expect.poll(() => gateOf(page)).not.toBe("pending");
  return {
    offered: await page
      .locator(`${BAR} [data-fo-language-option]`)
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-fo-language-option")),
      ),
    bars: await page.locator(BAR).count(),
    chunkRequested: requests.some(
      (url) => new URL(url).pathname === `/_next/${chunk}`,
    ),
    geo: requests.filter((url) => new URL(url).pathname.startsWith("/api/geo")),
    gate: await gateOf(page),
    localeCookie: await localeCookie(page),
    pathname: new URL(page.url()).pathname,
    navigations: navigations.length,
  };
}

/** A first visit with the given browser languages, at the given size. */
async function firstVisit(
  browser: Browser,
  size: { width: number; height: number },
  languages: readonly string[],
): Promise<Page> {
  const context = await browser.newContext({
    viewport: size,
    storageState: NO_LOCALE_CHOICE,
  });
  const page = await context.newPage();
  await forceLanguages(page, languages);
  return page;
}

test.use({ storageState: NO_LOCALE_CHOICE });

test.beforeEach(({}, testInfo) => {
  test.skip(
    testInfo.project.name !== "e2e-desktop",
    "sizes and languages are set per case; one project runs them",
  );
});

test.describe("AC-28 (a), shown registry: the bar opens only for an offered browser language", () => {
  test("the bar's chunk is in the build output and is at most 3 KB Brotli (AC-27)", () => {
    const chunk = barChunk();
    expect(chunk).toMatch(/^static\/chunks\/.+\.js$/u);
    const brotli = brotliCompressSync(readFileSync(join(DIST, chunk)), {
      params: { [constants.BROTLI_PARAM_QUALITY]: 11 },
    }).length;
    expect(brotli, `${chunk}: ${String(brotli)} B Brotli`).toBeLessThanOrEqual(
      3072,
    );
  });

  for (const [path, cases] of Object.entries(MATRIX)) {
    for (const size of SIZES) {
      test(`${path} at ${String(size.width)} × ${String(size.height)}: the bar offers the browser's language or nothing, and nothing navigates`, async ({
        browser,
      }) => {
        test.setTimeout(90_000);
        for (const [languages, expected] of cases) {
          const context = await browser.newContext({
            viewport: size,
            storageState: NO_LOCALE_CHOICE,
          });
          try {
            const page = await context.newPage();
            const seen = await visit(page, path, languages);
            const label = `${path} ${languages.join(",")}`;
            expect(seen.offered, label).toEqual(
              expected === null ? [] : [expected],
            );
            expect(seen.bars, label).toBe(expected === null ? 0 : 1);
            expect(seen.gate, label).toBe(expected === null ? null : "open");
            // Every launch page offers a language, so every page fetches the bar's chunk.
            expect(seen.chunkRequested, label).toBe(true);
            expect(seen.geo, label).toEqual([]);
            expect(seen.localeCookie, label).toBeUndefined();
            expect(seen.pathname, label).toBe(path);
            expect(seen.navigations, label).toBe(1);
          } finally {
            await context.close();
          }
        }
      });
    }
  }

  test("a country header on the document request changes nothing (browser language only)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const seen = await visit(page, "/en", ["en-US"], { "cf-ipcountry": "DE" });
    expect(seen.bars).toBe(0);
    expect(seen.gate).toBeNull();
    expect(seen.geo).toEqual([]);
    expect(seen.localeCookie).toBeUndefined();
  });
});

test.describe("the bar (clause 4; language-bar-desktop and -mobile)", () => {
  test("one line over the top edge, laid over the page, not modal, and first after the skip link", async ({
    browser,
  }) => {
    const size = { width: 1280, height: 800 };
    // Where the page's heading sits for a returning visitor, who never sees the bar.
    const returning = await browser.newContext({ viewport: size });
    const plain = await returning.newPage();
    await plain.goto("/en");
    const h1Before = await plain.locator("h1").first().boundingBox();
    await returning.close();

    const page = await firstVisit(browser, size, ["de-DE", "de"]);
    await page.goto("/en");
    const bar = page.locator(BAR);
    await expect(bar).toBeVisible();
    expect(await bar.boundingBox()).toEqual({
      x: 0,
      y: 0,
      width: size.width,
      height: 48,
    });
    // No layout shift: the heading is where it was without the bar.
    expect(await page.locator("h1").first().boundingBox()).toEqual(h1Before);
    // In the offered language: the lead-in and the native name, as a real link.
    await expect(bar.locator('span[lang="de"]')).toHaveText(
      "Auch verfügbar auf",
    );
    const link = bar.locator('a[data-fo-language-option="de"]');
    await expect(link).toHaveText("Deutsch");
    await expect(link).toHaveAttribute("href", "/de");
    await expect(link).toHaveAttribute("hreflang", "de");
    // Not modal: no dialog, focus not moved, the page scrolls under the fixed bar.
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
      "BODY",
    );
    await page.mouse.wheel(0, 600);
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);
    expect((await bar.boundingBox())?.y).toBe(0);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    // The skip link, then the bar's link, then its close.
    await page.keyboard.press("Tab");
    await expect(page.locator('a[href="#main"]')).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(link).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(bar.locator("[data-fo-language-popup-close]")).toBeFocused();
    await page.context().close();
  });

  test("on a 360 px phone the lead-in, the name and the close share one 48 px line with 44 px targets", async ({
    browser,
  }) => {
    const page = await firstVisit(browser, { width: 360, height: 640 }, [
      "de-DE",
      "de",
    ]);
    await page.goto("/en");
    const bar = page.locator(BAR);
    await expect(bar).toBeVisible();
    expect(await bar.boundingBox()).toMatchObject({
      x: 0,
      y: 0,
      width: 360,
      height: 48,
    });
    for (const part of [
      'span[lang="de"]',
      "a[data-fo-language-option]",
      "[data-fo-language-popup-close]",
    ]) {
      const box = await bar.locator(part).boundingBox();
      expect(box, part).not.toBeNull();
      // Inside the bar's one line.
      expect(box!.y, part).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height, part).toBeLessThanOrEqual(48);
    }
    expect(
      (await bar.locator("a[data-fo-language-option]").boundingBox())?.height,
    ).toBeGreaterThanOrEqual(44);
    expect(
      await bar.locator("[data-fo-language-popup-close]").boundingBox(),
    ).toMatchObject({ width: 44, height: 44 });
    await page.context().close();
  });

  for (const how of ["the close control", "Esc"] as const) {
    test(`${how} closes it, remembers the page's language, and it does not come back`, async ({
      browser,
    }) => {
      const page = await firstVisit(browser, { width: 1280, height: 800 }, [
        "de-DE",
        "de",
      ]);
      const apiCalls: string[] = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname.startsWith("/api/")) {
          apiCalls.push(request.url());
        }
      });
      await page.goto("/en");
      const bar = page.locator(BAR);
      await expect(bar).toBeVisible();
      if (how === "Esc") await page.keyboard.press("Escape");
      else await bar.locator("[data-fo-language-popup-close]").click();
      await expect(bar).toHaveCount(0);
      expect(await localeCookie(page)).toBe("en");
      expect(new URL(page.url()).pathname).toBe("/en");
      await expect.poll(() => gateOf(page)).toBeNull();
      expect(apiCalls).toEqual([]);
      await page.reload();
      await page.waitForLoadState("networkidle");
      await expect.poll(() => gateOf(page)).toBeNull();
      await expect(bar).toHaveCount(0);
      await page.context().close();
    });
  }

  test("the name links the same page in that locale; its click writes it and the browser follows the link (AC-49)", async ({
    browser,
  }) => {
    const page = await firstVisit(browser, { width: 1280, height: 800 }, [
      "de-DE",
      "de",
    ]);
    await page.goto("/en/poland/flowers");
    const link = page.locator(`${BAR} a[data-fo-language-option="de"]`);
    await expect(link).toHaveAttribute("href", "/de/polen/blumen");
    await link.click();
    await expect(page).toHaveURL(/\/de\/polen\/blumen$/u);
    expect(await localeCookie(page)).toBe("de");
    await page.waitForLoadState("networkidle");
    await expect.poll(() => gateOf(page)).toBeNull();
    await expect(page.locator(BAR)).toHaveCount(0);
    await page.context().close();
  });
});

test.describe("AC-28 (h)'s repo checks: the old strip is gone", () => {
  test("no `LocaleSuggestionBanner*` file exists under src/", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(join(dir, entry.name))
          : [join(dir, entry.name)],
      );
    expect(
      walk(resolve(import.meta.dirname, "../../src")).filter((file) =>
        /LocaleSuggestionBanner/u.test(file),
      ),
    ).toEqual([]);
  });

  test("no element of the old strip is in the DOM", async ({ page }) => {
    await page.goto("/en");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("[data-fo-banner]")).toHaveCount(0);
  });
});
