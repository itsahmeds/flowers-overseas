/**
 * T-09 / AC-7 and T-10 / AC-8 (TASK-048): the commerce header, served.
 *
 * Everything here needs a browser, a real response or both, which is what separates it from
 * `tests/unit/ui-site-header.test.tsx`:
 *
 *  - **the reserved height** per breakpoint, measured from the laid-out box rather than asserted
 *    from a class name (`e2e-desktop` is 1280 px wide, `e2e-mobile` is a Pixel 7 at 412 px, so the
 *    two projects cover the two artboards without a second config). Since §14 A4's addendum the
 *    chrome is **two elements** — the utility strip scrolls with the page, the banner is sticky —
 *    so the reserved height is asserted as both parts *and* their unchanged sum;
 *  - **the banner stays at the top while the strip scrolls away** (§14 A4's addendum, mechanism
 *    iii), which is the whole point of the split and only observable in a browser;
 *  - **the header's box is identical with and without JavaScript**, which is the observable form
 *    of "identical before and after hydration": there is no island in the header, so the document
 *    a crawler sees and the document a browser ends up with have the same chrome — and the CLS
 *    the header contributes is 0;
 *  - **the wordmark navigates to the locale home** (AC-7's one link);
 *  - **the currency chip** per locale, and the body being byte-identical with and without an
 *    `fo_currency` cookie, with no `Set-Cookie` on the response (AC-8);
 *  - **nothing is drawn for a target with no page** (spec 004 §14 A20; TASK-173): no search band,
 *    no account cluster, no menu glyph and no category entry without a hub — and every entry the
 *    category row does draw is a link that answers 200;
 *  - **every rendered link measures at least 44 px tall** at both artboard widths (§5.3, §8), and
 *    the currency chip sits inside the header's visible box at 390 px (§14 A4's AC-8 fix);
 *  - **no header link points at an unpublished target** (AC-14's header half, verified in full by
 *    TASK-054's crawl and TASK-173's chrome crawl in `tests/e2e/links.spec.ts`): every internal
 *    `href` in the header answers 200.
 */
import { createHash } from "node:crypto";

import { expect, test } from "@playwright/test";

import {
  FONT_SWAP_REGIONS,
  recordLayoutShifts,
  shiftOutside,
} from "../support/layout-shift.ts";

/** The sticky part: masthead + category row, and the `banner` landmark. */
const HEADER = "[data-fo-header]";

/** The utility strip: a plain, non-landmark sibling that scrolls away (§14 A4's addendum). */
const UTILITY = "[data-fo-utility]";

/**
 * A selector scoped to **both** boxes. A CSS comma cannot be nested (`"a, b" + " a"` parses as
 * `"a, b a"`), so the descendant is distributed over the two roots rather than appended to a
 * comma-joined constant.
 */
const inChrome = (selector: string): string =>
  `${UTILITY} ${selector}, ${HEADER} ${selector}`;

/**
 * The v2 chrome's heights per breakpoint (TASK-176, spec 004 §14 A21 clause 7: "A7's reserved
 * header height takes v2's values"), **restated** rather than imported from
 * `src/modules/ui/layout/header-model.ts`: a test that imports the number the component renders
 * agrees with the component by construction. Measured on a production build at 390, 412, 768,
 * 1 023, 1 024, 1 280 and 1 440 px in `en`, `de` and `pl`, identical in all three:
 *
 * notice bar mobile  = 60 (8 + the 44 px row of the language switcher and the currency + 8). Spec
 *                      004 §14 A4 binds over the mobile artboard (coordinator ruling, 2026-10-04):
 *                      both are reachable at 390 px. The 14 px sentence line above that row (80
 *                      before) printed the dates-pending line, which spec 004 §14 A23 clause 12
 *                      removed with nothing in its place (TASK-193); it returns with the short
 *                      cutoff once a destination takes delivery dates
 * notice bar desktop = 62 (9 + the 44 px utility links + 9) from `lg` (1 024 px)
 * sticky mobile      = 64 masthead + 56 chip row (44 px chips + 12) + 1 rule = 121, `md` to `xl`
 * sticky desktop     = 82 masthead (logo, the eight links, the pill) + 1 rule = 83, from `xl`
 * sticky phone       = 64 masthead (the logo and the Menu) + 1 rule = 65, below `md`, with no
 *                      notice bar at all (spec 004 §14 A24 clause 3, AC-47; TASK-195). The
 *                      `e2e-mobile` project's 412 px is a phone; the 80 px strip row above is
 *                      what `md` to `lg` still draws
 *
 * v1 was 113 + 96 = 209 on mobile and 45 + 138 = 183 on desktop (TASK-173). Both boxes are
 * server-rendered with no island, so they are the same before and after hydration (AC-7).
 */
const UTILITY_HEIGHTS = { mobile: 60, desktop: 62 } as const;
/**
 * The sticky banner: from `md`, at every width, the 64 px row (logo, search field, row's end), the
 * six items' 48 px row whose 1 px rule is its top edge, and the banner's bottom rule: 113. Spec 045
 * §14 A-founder-2026-11-08a item 2's fallback applies, so `HEADER_STICKY_HEIGHTS` "records its
 * heights", and the boards draw them: `docs/design/wireframes/chrome-desktop.dc.html` `.sx-r1`
 * (`min-block-size: 64px`), `.sx-r2` (`min-block-size: 48px; border-block-start: var(--rule)`
 * under `box-sizing: border-box`) and `.sx-hdr`'s `border-block-end` (TASK-604; the 114 written
 * here before counted the row's rule twice). `header-model.ts` still says 114: a carry-forward in
 * `docs/tasks/TASK-604.md`.
 */
const STICKY_HEIGHTS = { mobile: 113, desktop: 113 } as const;
/** Below `md`: the 64 px row, the rule, the 56 px search row and the rule (spec 045 AC-42). */
const PHONE_STICKY_HEIGHT = 122;
const HEADER_HEIGHTS = {
  mobile: UTILITY_HEIGHTS.mobile + STICKY_HEIGHTS.mobile,
  desktop: UTILITY_HEIGHTS.desktop + STICKY_HEIGHTS.desktop,
} as const;

/** The two artboard widths, for the assertions that must hold at both (§14 A4). */
const ARTBOARDS = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

/** §5.3/§8's minimum tap target, in CSS pixels. */
const MIN_TARGET = 44;

/** `{ path, currency }` — the four launch locales and the chip AC-8 pins to each of them. */
const LOCALES = [
  { path: "/en", currency: "EUR", home: "/en" },
  { path: "/en-gb", currency: "GBP", home: "/en-gb" },
  { path: "/de", currency: "EUR", home: "/de" },
  { path: "/pl", currency: "PLN", home: "/pl" },
] as const;

/**
 * Tailwind's `xl` breakpoint (80rem): from it the desktop artboard's one-row header applies, and
 * the notice bar carries its links (they start at `lg`). The two e2e projects sit either side of
 * it: `e2e-mobile` (412 px) and `e2e-desktop` (1 280 px).
 */
const XL_BREAKPOINT = 1280;

/** Tailwind's `md` (48rem): below it the phone header and no strip (§14 A24 clause 3). */
const MD_BREAKPOINT = 768;

/** The phone's Menu: the disclosure, its summary and its panel (`MenuSheet`). */
const MENU = "[data-fo-menu]";
const MENU_SUMMARY = "[data-fo-menu-summary]";

/**
 * The shift the header can cause: every entry not wholly inside the home's font-swap regions, the sentence picker and
 * the hero copy (`FONT_SWAP_REGIONS`, TASK-231)
 * (`../support/layout-shift.ts`), after a 500 ms settle. A header that changes height moves what
 * is below it, and the browser names those nodes (`<main>`), not the header, as the sources, so the
 * test excludes the one region whose shift another test owns rather than including the header's
 * own box. The sentence re-measures when its webfont swaps in; `./home.spec.ts` bounds that.
 */
/** The recorded shifts' sources outside the font-swap regions, as `tag#id.class value` lines. */
async function shiftedSources(
  page: import("@playwright/test").Page,
): Promise<string> {
  return page.evaluate((excluded) => {
    const store = window as unknown as {
      __foShifts?: { value: number; nodes: (Node | null)[] }[];
    };
    const name = (node: Node | null): string => {
      const element =
        node === null
          ? null
          : node.nodeType === Node.ELEMENT_NODE
            ? (node as Element)
            : node.parentElement;
      if (element === null) return "(none)";
      if (element.closest(excluded) !== null) return "";
      const id = element.id === "" ? "" : `#${element.id}`;
      const data = [...element.attributes]
        .filter((attribute) => attribute.name.startsWith("data-fo-"))
        .map((attribute) => `[${attribute.name}]`)
        .join("");
      const parent = element.parentElement?.closest(
        "[data-fo-header], main, footer, [data-fo-utility]",
      );
      return `${element.tagName.toLowerCase()}${id}${data} in ${parent?.tagName.toLowerCase() ?? "body"}`;
    };
    return (store.__foShifts ?? [])
      .map(
        (entry) =>
          `${entry.value.toFixed(4)}: ${entry.nodes.map(name).filter(Boolean).join(", ")}`,
      )
      .join("; ");
  }, FONT_SWAP_REGIONS);
}

/**
 * The product page's buy form (`ProductPage`): its printed-card preview's sample line swaps to
 * Caveat, never preloaded, and in German and Polish re-wraps, which moves the form's lower
 * controls. A header that changed height would move the breadcrumbs, the gallery and the `<h1>`,
 * none of them inside the form, so the exclusion leaves the header's shift measured.
 */
const PDP_BUY_FORM = "[data-fo-pdp-buy] form";

async function headerShift(
  page: import("@playwright/test").Page,
  alsoExcluded?: string,
) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 500);
      }),
  );
  return shiftOutside(
    page,
    alsoExcluded === undefined
      ? FONT_SWAP_REGIONS
      : `${FONT_SWAP_REGIONS}, ${alsoExcluded}`,
  );
}

test.describe("the site header (AC-7)", () => {
  for (const { path } of LOCALES) {
    test(`${path} renders the header at its artboard's reserved height`, async ({
      page,
    }) => {
      // The banner is a client island that overlays the page; emptying the language list keeps it
      // out of the way of a height measurement (the reason is documented in the visual suite).
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "languages", {
          configurable: true,
          get: () => [],
        });
      });
      await recordLayoutShifts(page);
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);

      const header = page.locator(HEADER);
      const utility = page.locator(UTILITY);
      await expect(header).toBeVisible();

      const viewport = page.viewportSize();
      const wide = (viewport?.width ?? 0) >= XL_BREAKPOINT;
      const height = async (locator: import("@playwright/test").Locator) =>
        Math.round((await locator.boundingBox())?.height ?? 0);

      // A phone (the `e2e-mobile` project's 412 px): no strip, and the logo-and-Menu row.
      if ((viewport?.width ?? 0) < MD_BREAKPOINT) {
        await expect(utility).toBeHidden();
        expect(await height(header)).toBe(PHONE_STICKY_HEIGHT);
        await expect(header).toHaveCSS("position", "sticky");
        expect(await headerShift(page)).toBe(0);
        return;
      }
      await expect(utility).toBeVisible();

      // Reserved, not measured after paint: the same two boxes in every locale, to the pixel …
      expect(await height(utility)).toBe(
        wide ? UTILITY_HEIGHTS.desktop : UTILITY_HEIGHTS.mobile,
      );
      expect(await height(header)).toBe(
        wide ? STICKY_HEIGHTS.desktop : STICKY_HEIGHTS.mobile,
      );
      // … and the chrome the document reserves is their sum, which the addendum left unchanged.
      expect((await height(utility)) + (await height(header))).toBe(
        wide ? HEADER_HEIGHTS.desktop : HEADER_HEIGHTS.mobile,
      );

      // The banner sticks at the header layer, so neither banner island can end up under it;
      // the strip above it is an ordinary, in-flow `<div>` that scrolls with the page.
      await expect(header).toHaveCSS("position", "sticky");
      await expect(utility).toHaveCSS("position", "static");

      // Nothing the header does shifts the page. The message names each shifted source outside
      // the font-swap regions, so a red says what moved (TASK-604).
      expect(await headerShift(page), await shiftedSources(page)).toBe(0);
    });
  }

  test("the header box is the same with JavaScript disabled (pre/post hydration)", async ({
    browser,
    page,
  }) => {
    await page.goto("/en");
    const hydratedStrip = await page.locator(UTILITY).boundingBox();
    const hydratedBanner = await page.locator(HEADER).boundingBox();

    const context = await browser.newContext({ javaScriptEnabled: false });
    const plain = await context.newPage();
    try {
      await plain.goto("/en");
      // Both boxes, so the split cannot hide a shift in either one.
      expect(await plain.locator(UTILITY).boundingBox()).toEqual(hydratedStrip);
      expect(await plain.locator(HEADER).boundingBox()).toEqual(hydratedBanner);
    } finally {
      await context.close();
    }
  });

  test("the banner is the sticky part and the utility strip is outside it (§14 A4 addendum)", async ({
    page,
  }) => {
    await page.goto("/en");

    // One `banner`, and it is the sticky element — not a wrapper over all three bands.
    const banner = page.getByRole("banner");
    await expect(banner).toHaveCount(1);
    await expect(banner).toHaveAttribute("data-fo-header", "true");

    // The notice bar is a sibling before it, not a descendant: it is `role="note"` (not a
    // landmark) and not sticky, so its claims cost a first screen rather than every screen.
    expect(
      await page.evaluate(() => {
        const utility = document.querySelector("[data-fo-utility]");
        const header = document.querySelector("[data-fo-header]");
        return {
          nested: header?.contains(utility) ?? true,
          precedes:
            utility !== null &&
            header !== null &&
            (utility.compareDocumentPosition(header) &
              Node.DOCUMENT_POSITION_FOLLOWING) !==
              0,
          role: utility?.getAttribute("role"),
        };
      }),
    ).toEqual({ nested: false, precedes: true, role: "note" });
  });

  /**
   * The property the split exists for. `/en` is short in Phase 0 (194 px of scroll at 390 × 844,
   * none at 1440 × 900), so the viewport is shortened to give the page room — and the gallery is
   * **not** usable for this: `/dev/components` renders a *demo copy* of the header inside `<main>`
   * in a bordered wrapper whose containing block is the header's own box, so that instance
   * scrolls with the page by construction (measured: top 7 277 px after a 600 px scroll).
   *
   * The viewport is 600 px tall, not shorter: at 500 px tall and below the header is deliberately
   * not sticky (spec 004 §14 A-founder-2026-10-19c clause 5, `(max-height: 500px)`; TASK-282), and
   * that half is `tests/e2e/phone-chrome.spec.ts` T-52's.
   */
  for (const { width, height, scroll } of [
    { width: 390, height: 600, scroll: 600 },
    { width: 1440, height: 600, scroll: 235 },
  ] as const) {
    test(`at ${String(width)} px the banner pins to the top and the strip scrolls away`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/en");

      // Enough room to scroll past the strip, which is what makes the assertion meaningful.
      const room = await page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      );
      expect(room).toBeGreaterThanOrEqual(scroll);

      await page.evaluate((to) => {
        window.scrollTo(0, to);
      }, scroll);
      const after = await page.evaluate(() => ({
        y: Math.round(window.scrollY),
        banner: Math.round(
          document.querySelector("[data-fo-header]")?.getBoundingClientRect()
            .top ?? Number.NaN,
        ),
        strip: Math.round(
          document.querySelector("[data-fo-utility]")?.getBoundingClientRect()
            .bottom ?? Number.NaN,
        ),
      }));

      expect(after.y).toBe(scroll);
      // The masthead is at the top of the viewport …
      expect(after.banner).toBe(0);
      // … and the whole strip is above it, off screen.
      expect(after.strip).toBeLessThanOrEqual(0);
    });
  }

  test("the wordmark lockup navigates to the locale home", async ({ page }) => {
    await page.goto("/de");
    await page.locator(`${HEADER} a[href="/de"]`).first().click();

    await expect(page).toHaveURL(/\/de$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
  });

  test("hosts spec 003's locale switcher, unchanged", async ({ page }) => {
    await page.goto("/en");

    const switcher = page.locator("[data-fo-header-switcher] nav");
    await expect(switcher).toHaveAttribute("aria-label", "Change language");
    // One entry per shown locale: English, English (UK), Deutsch and Polski (spec 003 §14
    // A-orchestrator-2026-12-10c item 5; TASK-636).
    await expect(switcher.locator("li")).toHaveCount(4);
    await expect(switcher.locator('[aria-current="page"]')).toHaveCount(1);
  });

  test("draws no element for a target with no page, and every header link answers 200", async ({
    page,
    request,
  }) => {
    await page.goto("/en");

    // The mega menu's six items (spec 004 §14 A-founder-2026-10-24a item 5; TASK-383), each a
    // native disclosure, and every entry inside them a link: not one `<span>` dressed as one.
    await expect(page.locator("[data-fo-mega-summary]")).toHaveCount(6);
    const entries = page.locator(`${HEADER} [data-fo-mega-entry]`);
    expect(await entries.count()).toBeGreaterThan(40);
    for (const tag of await entries.evaluateAll((nodes) =>
      nodes.map((node) => node.tagName),
    )) {
      expect(tag).toBe("A");
    }
    // The keyed items: the end cluster's `For florists` (spec 011 AC-9; TASK-210) and the Basket
    // icon link (spec 010 §14 A-founder-2026-10-22 D10; TASK-349), whose page answers 200 and
    // which is drawn with `rel="nofollow"`.
    await expect(page.locator("[data-fo-header-item]")).toHaveCount(2);
    await expect(
      page.locator('[data-fo-header-item="for-florists"]'),
    ).toHaveAttribute("href", "/en/for-florists");
    const basket = page.locator('[data-fo-header-item="basket"]');
    await expect(basket).toHaveAttribute("href", "/en/basket");
    await expect(basket).toHaveAttribute("rel", "nofollow");
    // And the targets with no page are absent, not text.
    for (const id of ["sign-in", "my-orders", "add-ons", "same-day-delivery"]) {
      await expect(
        page.locator(`[data-fo-header-item="${id}"]`),
        id,
      ).toHaveCount(0);
    }
    for (const word of [
      "Sign in",
      "My orders",
      // "Basket" is the link's visually hidden name now; "Basket (" was the dead label.
      "Basket (",
      "Add-ons",
    ]) {
      await expect(page.locator(HEADER), word).not.toContainText(word);
    }

    const internal = await page
      .locator(inChrome('a[href^="/"]'))
      .evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("href") ?? ""),
      );
    expect(internal.length).toBeGreaterThan(0);
    for (const href of internal) {
      const response = await request.get(href, { maxRedirects: 0 });
      expect(response.status(), href).toBe(200);
    }
  });

  test("draws a form control only where a page answers it: the search and the selector (§14 A20)", async ({
    page,
  }) => {
    await page.goto("/en");

    // §14 A20 drew no search band while search had no page: not a field, not the text shaped
    // like one. Search has its page now (spec 045 §14 A-founder-2026-11-08a item 2, AC-41;
    // TASK-520) and the "Sending to" selector its choice route (§14 A-founder-2026-10-24a item 5,
    // AC-93; TASK-384), so the chrome holds exactly their four forms, in source order: the bar's
    // field, the bar's selector, then the Menu's field and selector (TASK-604). The old band and
    // its words stay gone, and no control stands outside those forms.
    await expect(page.locator("[data-fo-header-search]")).toHaveCount(0);
    const forms = await page.locator(inChrome("form")).evaluateAll((nodes) =>
      nodes.map((form) => ({
        part:
          form.getAttribute("data-fo-header-search-form") ??
          form
            .closest("[data-fo-selector]")
            ?.getAttribute("data-fo-selector") ??
          "",
        action: form.getAttribute("action"),
        method: form.getAttribute("method"),
      })),
    );
    expect(forms).toEqual([
      { part: "header-search", action: "/en/search", method: "get" },
      { part: "bar", action: "/api/choose/en", method: "get" },
      { part: "menu-search", action: "/en/search", method: "get" },
      { part: "sheet", action: "/api/choose/en", method: "get" },
    ]);
    const loose = await page
      // One `inChrome` per control: the helper distributes a single selector, not a list.
      .locator(
        ["input", "select", "textarea", "button"].map(inChrome).join(", "),
      )
      .evaluateAll(
        (nodes) =>
          nodes.filter(
            (node) =>
              node.closest(
                "form[data-fo-header-search-form], [data-fo-selector] form",
              ) === null,
          ).length,
      );
    expect(loose).toBe(0);
    await expect(page.locator(HEADER)).not.toContainText(
      "Search flowers, occasions, a city or a country",
    );
  });

  test("every rendered link clears 44 px at both artboard widths (§5.3, §8)", async ({
    page,
  }) => {
    for (const viewport of ARTBOARDS) {
      await page.setViewportSize(viewport);
      await page.goto("/en");

      // Only **rendered** links: below `lg` the help line has no box (it is the footer's there).
      const measured = (
        await page.locator(inChrome("a")).evaluateAll((nodes) =>
          nodes.map((node) => {
            const box = node.getBoundingClientRect();
            return {
              href: node.getAttribute("href") ?? "",
              height: Math.round(box.height),
              // Rendered and not inside the closed Menu, whose content keeps its rects under
              // `content-visibility` (§14 A24 clause 3).
              rendered: node.checkVisibility({
                contentVisibilityAuto: true,
                visibilityProperty: true,
              }),
            };
          }),
        )
      ).filter((link) => link.rendered);

      // At 1 440 px the logo, the help line, the switcher's three sibling shown locales (§14 A4;
      // spec 003 §14 A-orchestrator-2026-12-10c item 5, TASK-636), `For florists` (spec 011 AC-9; TASK-210, hidden below
      // `md`) and the Basket icon link (spec 010 D10; TASK-349):
      // the mega menu's entries are inside closed `<details>`, and its six summaries are measured
      // below. At 390 px the logo and the Basket link are the rendered links (spec 010 §13 Q26):
      // the Menu is closed, and its summary is measured below (§14 A24 clause 3).
      expect(measured.length, String(viewport.width)).toBe(
        viewport.width >= XL_BREAKPOINT ? 7 : 2,
      );
      if (viewport.width >= MD_BREAKPOINT) {
        for (const box of await page
          .locator("[data-fo-mega-summary]")
          .evaluateAll((nodes) =>
            nodes.map((node) => node.getBoundingClientRect().height),
          )) {
          expect(
            Math.round(box),
            String(viewport.width),
          ).toBeGreaterThanOrEqual(MIN_TARGET);
        }
      }
      if (viewport.width < MD_BREAKPOINT) {
        const summary = await page.locator(MENU_SUMMARY).boundingBox();
        expect(Math.round(summary?.height ?? 0)).toBeGreaterThanOrEqual(
          MIN_TARGET,
        );
      }
      for (const link of measured) {
        expect(
          link.height,
          `${String(viewport.width)}px ${link.href}`,
        ).toBeGreaterThanOrEqual(MIN_TARGET);
      }
    }
  });

  test("nothing in the chrome overflows the viewport at 390 px, and the phone draws no item row, no pill and no strip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/en");
    const phone = await page.evaluate(() => {
      const shown = (selector: string) => {
        const node = document.querySelector(selector);
        return node !== null && getComputedStyle(node).display !== "none";
      };
      const summary = document
        .querySelector("[data-fo-menu-summary]")
        ?.getBoundingClientRect();
      return {
        document: document.documentElement.scrollWidth <= window.innerWidth,
        header:
          (document.querySelector("[data-fo-header]")?.scrollWidth ?? 0) <=
          (document.querySelector("[data-fo-header]")?.clientWidth ?? -1),
        row: shown('[data-fo-header-band="categories"]'),
        strip: shown("[data-fo-utility]"),
        send:
          document.querySelector('[data-fo-header] a[href$="#send"]') !== null,
        summaryInside:
          summary !== undefined && summary.right <= window.innerWidth,
      };
    });
    expect(phone).toEqual({
      document: true,
      header: true,
      row: false,
      strip: false,
      send: false,
      summaryInside: true,
    });
  });

  test("from `md` up nothing in the chrome overflows the viewport, and the six items' row does not scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/en");

    const boxes = await page.evaluate(() => {
      const fits = (selector: string) => {
        const node = document.querySelector(selector);
        return node !== null && node.scrollWidth <= node.clientWidth;
      };
      const row = document.querySelector(
        '[data-fo-header-band="categories"] ul',
      );
      const last = [...document.querySelectorAll("[data-fo-mega-summary]")]
        .at(-1)
        ?.getBoundingClientRect();
      return {
        document: document.documentElement.scrollWidth <= window.innerWidth,
        utility: fits("[data-fo-utility]"),
        header: fits("[data-fo-header]"),
        footer: fits("footer"),
        // The six items sit on one row that does not scroll (`.cm-row2`), inside the banner.
        rowFits: row !== null && row.scrollWidth <= row.clientWidth,
        lastInside: last !== undefined && last.right <= window.innerWidth,
      };
    });
    expect(boxes).toEqual({
      document: true,
      utility: true,
      header: true,
      footer: true,
      rowFits: true,
      lastInside: true,
    });
  });

  // TASK-349: at 1280 px the one-row header's links once ran under the wordmark. Spec 045 §14
  // A-founder-2026-11-08a item 2's fallback took the one row away: from `md` the logo shares the
  // 64 px row with the search field, and the six items sit on the row under it, at every width
  // (TASK-520). The boards keep the field 16 px from the logo (`chrome-desktop.dc.html` `.sx-r1`,
  // `gap: 16px`) and draw no item beside the logo (TASK-604). Both hold at the narrowest width with
  // the wordmark, in both directions and in German.
  for (const [path, viewport] of [
    ["/en-gb", { width: 1280, height: 800 }],
    ["/de", { width: 1280, height: 800 }],
    ["/ar-XB", { width: 1280, height: 800 }],
    ["/en-gb", { width: 1440, height: 900 }],
  ] as const) {
    test(`${path} at ${String(viewport.width)} px: the field keeps 16 px from the logo and the items sit under it`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      expect((await page.goto(path))?.status()).toBe(200);
      const measured = await page.evaluate(() => {
        const logo = document
          .querySelector("[data-fo-header-logo]")
          ?.getBoundingClientRect();
        const field = document
          .querySelector("[data-fo-header] [data-fo-header-search-field]")
          ?.getBoundingClientRect();
        const first = document
          .querySelector("[data-fo-mega-summary]")
          ?.getBoundingClientRect();
        if (logo === undefined || field === undefined || first === undefined)
          return null;
        return {
          gap: Math.round(
            document.documentElement.dir === "rtl"
              ? logo.left - field.right
              : field.left - logo.right,
          ),
          itemBelowLogo: first.top >= logo.bottom,
        };
      });
      expect(measured).not.toBeNull();
      expect(measured?.gap ?? 0).toBeGreaterThanOrEqual(16);
      expect(measured?.itemBelowLogo).toBe(true);
    });
  }

  for (const { path } of LOCALES) {
    test(`${path}: the currency and the switcher are in the Menu at 390 px and in the strip at 1440 px (AC-8, §14 A4, A24 clause 3)`, async ({
      page,
    }) => {
      // 390 × 844: one tap on Menu, and both are inside the open panel and the viewport.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await page.locator(MENU_SUMMARY).click();
      await expect(page.locator(`${MENU}[open]`)).toHaveCount(1);
      for (const selector of [
        "[data-fo-menu-switcher]",
        "[data-fo-menu-currency]",
      ]) {
        await expect(page.locator(selector), selector).toBeVisible();
        const inside = await page.evaluate((target) => {
          const box = document.querySelector(target)?.getBoundingClientRect();
          const panel = document
            .querySelector("[data-fo-menu-panel]")
            ?.getBoundingClientRect();
          return (
            box !== undefined &&
            panel !== undefined &&
            box.left >= 0 &&
            box.right <= window.innerWidth &&
            box.top >= panel.top &&
            box.bottom <= Math.min(panel.bottom, window.innerHeight)
          );
        }, selector);
        expect(inside, selector).toBe(true);
      }

      for (const viewport of ARTBOARDS.filter(
        ({ width }) => width >= MD_BREAKPOINT,
      )) {
        await page.setViewportSize(viewport);
        await page.goto(path);
        await expect(page.locator("[data-fo-header-switcher]")).toBeVisible();
        await expect(page.locator("[data-fo-header-currency]")).toBeVisible();

        const boxes = await page.evaluate(() => {
          const round = (selector: string) => {
            const box = document
              .querySelector(selector)
              ?.getBoundingClientRect();
            return {
              x: Math.round(box?.x ?? Number.NaN),
              y: Math.round(box?.y ?? Number.NaN),
              right: Math.round(box?.right ?? Number.NaN),
              bottom: Math.round(box?.bottom ?? Number.NaN),
            };
          };
          return {
            strip: round("[data-fo-utility]"),
            switcher: round("[data-fo-header-switcher]"),
            currency: round("[data-fo-header-currency]"),
            viewport: window.innerWidth,
          };
        });
        // Inside the notice bar's own box and inside the viewport: nothing to scroll to.
        for (const box of [boxes.switcher, boxes.currency]) {
          expect(box.x, String(viewport.width)).toBeGreaterThanOrEqual(0);
          expect(box.right, String(viewport.width)).toBeLessThanOrEqual(
            boxes.viewport,
          );
          expect(box.y).toBeGreaterThanOrEqual(boxes.strip.y);
          expect(box.bottom).toBeLessThanOrEqual(boxes.strip.bottom);
        }
      }
    });
  }

  /**
   * WCAG 1.4.10 reflow at 320 × 568, in every locale (PR 168 breaker round 2, HOLE 1, carried to
   * TASK-176). Since spec 004 §14 A24 clause 3 (TASK-195) a phone has no notice bar: the
   * languages and the currency are in the Menu, whose switcher row wraps (`[&_ul]:flex-wrap` on
   * `MenuSheet`'s wrapper) instead of running past the panel's gutters or widening the page.
   */
  for (const { path } of LOCALES) {
    test(`${path}: at 320 px nothing in the header scrolls sideways and the Menu's switcher and currency lie inside its gutters`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 568 });
      await page.goto(path);
      // Below `md` the switcher and the currency are in the Menu (§14 A24 clause 3).
      await page.locator(MENU_SUMMARY).click();
      await expect(page.locator("[data-fo-menu-switcher]")).toBeVisible();
      await expect(page.locator("[data-fo-menu-currency]")).toBeVisible();

      const measured = await page.evaluate(() => {
        const widths = (selector: string) => {
          const node = document.querySelector(selector);
          return {
            scroll: node?.scrollWidth ?? Number.NaN,
            client: node?.clientWidth ?? Number.NaN,
          };
        };
        // The Menu panel's content box: its box minus the gutters. A row that does not wrap
        // still fits the 320 px viewport on a narrow rasteriser, so "inside the viewport" alone
        // cannot tell a wrapped row from one that overflows its box.
        const frame = document.querySelector("[data-fo-menu-panel]");
        const frameBox = frame?.getBoundingClientRect();
        const frameStyle = frame === null ? null : getComputedStyle(frame);
        const start =
          (frameBox?.left ?? Number.NaN) +
          Number.parseFloat(frameStyle?.paddingInlineStart ?? "");
        const end =
          (frameBox?.right ?? Number.NaN) -
          Number.parseFloat(frameStyle?.paddingInlineEnd ?? "");
        const outside = (selector: string) =>
          [...document.querySelectorAll(selector)]
            .map((node) => node.getBoundingClientRect())
            .filter(
              (box) =>
                box.width === 0 ||
                !(Math.round(box.left) >= Math.floor(start)) ||
                !(Math.round(box.right) <= Math.ceil(end)) ||
                Math.round(box.right) > window.innerWidth,
            ).length;
        return {
          panel: widths("[data-fo-menu-panel]"),
          header: widths("[data-fo-header]"),
          document: document.documentElement.scrollWidth - window.innerWidth,
          // The switcher, each of its links, and the currency, inside the panel's gutters and so
          // inside the 320 px viewport.
          outside:
            outside("[data-fo-menu-switcher]") +
            outside("[data-fo-menu-switcher] a") +
            outside("[data-fo-menu-currency]"),
          links: document.querySelectorAll("[data-fo-menu-switcher] a").length,
        };
      });
      expect(measured.panel.scroll).toBe(measured.panel.client);
      expect(measured.header.scroll).toBe(measured.header.client);
      expect(measured.document).toBeLessThanOrEqual(0);
      expect(measured.links).toBeGreaterThan(0);
      expect(measured.outside).toBe(0);
    });
  }

  test("draws no dead menu glyph: the one Menu is a disclosure that opens a real panel (§14 A20, A24 clause 3)", async ({
    page,
  }) => {
    await page.goto("/en");
    // `/review 31` turned a dead button into decoration; spec 004 §14 A20 removes the decoration
    // too, because a glyph that looks like a menu and opens nothing is the defect itself. A24
    // clause 3 brings a Menu back as a native `<details>` with something real inside it.
    await expect(page.locator("[data-fo-header-menu]")).toHaveCount(0);
    await expect(page.locator(`${HEADER} details${MENU}`)).toHaveCount(1);
    // Nothing that looks pressable and is not: the header's buttons are the search's and the
    // selector's submits (spec 045 AC-41, TASK-520; AC-93, TASK-384), each inside its form, and
    // none is a `type="button"` waiting for a script (TASK-604).
    const buttons = await page
      .locator("[data-fo-header] button")
      .evaluateAll((nodes) =>
        nodes.map((node) => ({
          type: node.getAttribute("type"),
          inForm:
            node.closest(
              "form[data-fo-header-search-form], [data-fo-selector] form",
            ) !== null,
        })),
      );
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      expect(button).toEqual({ type: "submit", inForm: true });
    }
  });
});

test.describe("the currency chip (AC-8)", () => {
  for (const { path, currency } of LOCALES) {
    test(`${path} prints ${currency} with a localised label and no cookie`, async ({
      page,
    }) => {
      await page.goto(path);

      const chip = page.locator("[data-fo-header-currency]");
      await expect(chip).toHaveText(currency);
      await expect(chip).toHaveAttribute(
        "aria-label",
        new RegExp(`${currency}$`),
      );
    });
  }

  test("the document is byte-identical with and without an `fo_currency` cookie", async ({
    request,
  }) => {
    for (const { path } of LOCALES) {
      const plain = await request.get(path);
      const withCookie = await request.get(path, {
        headers: { cookie: "fo_currency=PLN" },
      });

      expect(plain.status()).toBe(200);
      expect(withCookie.status()).toBe(200);
      const hash = (body: string) =>
        createHash("sha256").update(body).digest("hex");
      expect(hash(await withCookie.text()), path).toBe(
        hash(await plain.text()),
      );
      // And no response writes one either (spec 001 AC-15, spec 003 AC-12 stay green).
      expect(
        Object.keys(withCookie.headers()).map((name) => name.toLowerCase()),
        path,
      ).not.toContain("set-cookie");
    }
  });
});

/**
 * Founder, 2026-10-04: "Every price includes VAT and delivery. dont write this on home". The
 * notice bar's price claim is decided by the route (the `@header` slot, `src/app/[locale]/route-header.tsx`): absent on the
 * locale home, present beside prices — here, a product page reached from the home's own trending
 * row, so the URL is the one the site links to. Desktop width, where the claims are printed.
 */
test.describe("the notice bar's price claim follows the route", () => {
  for (const { path } of LOCALES) {
    test(`${path}: absent on the home, present on a product page, with no layout shift`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await recordLayoutShifts(page);
      await page.goto(path);
      const notice = page.locator(UTILITY);
      await expect(notice.locator("[data-fo-price-claim]")).toHaveCount(0);
      await expect(notice).toBeVisible();
      expect(await headerShift(page)).toBe(0);

      // v3 (TASK-386, AC-76): a home card leads through the chooser; one country button there
      // lands on the product at that country's price.
      const chooser = await page
        .locator('[data-fo-home-section="selection"] article a[href]')
        .first()
        .getAttribute("href");
      expect(
        chooser,
        "the home links a product through the chooser",
      ).toBeTruthy();
      const response = await page.goto(chooser ?? "");
      expect(response?.status()).toBe(200);
      await Promise.all([
        page.waitForURL(
          (url) => url.pathname !== (chooser ?? "").split("?")[0],
        ),
        page.locator('main button[name="to"]').first().click(),
      ]);
      await expect(
        page.locator("main [data-fo-pdp-price]").first(),
      ).toBeVisible();
      await expect(notice.locator("[data-fo-price-claim]")).toHaveCount(1);
      await expect(notice.locator("[data-fo-price-claim]")).toBeVisible();
      // The bar is the same reserved box with or without the claim: its height is the 44 px
      // utility links, so the claim never moves the page.
      expect(Math.round((await notice.boundingBox())?.height ?? 0)).toBe(
        UTILITY_HEIGHTS.desktop,
      );
      // The product page's own font swap is not the header's: the printed-card preview's sample
      // line re-wraps when Caveat swaps in, which in German and Polish moves the buy form's lower
      // controls. That shift is the product page's to bound (TASK-636 brief, carry-forward);
      // this test owns the header's.
      expect(await headerShift(page, PDP_BUY_FORM)).toBe(0);
    });
  }
});

/**
 * The claim on every page below the home (PR 172 breaker hole H2). The `@header` slot passes it
 * at every depth but the home (TASK-288, formerly the `@notice` slot's `default.tsx`), so a slot
 * page that dropped it for one depth (say a `[segment]/page.tsx` passing `home`) would silently drop it from every
 * document of that depth. So each depth is visited: one segment (the occasions index and the
 * destinations hub), two (a country shop root and a corridor guide), three (a country category
 * and a country occasion listing), plus the de and pl shop roots in their own words.
 */
const CLAIM_PAGES = [
  { path: "/en/occasions", kind: "occasions index", token: "VAT" },
  { path: "/en/send-flowers-to", kind: "destinations hub", token: "VAT" },
  { path: "/en/poland/flowers", kind: "shop root", token: "VAT" },
  { path: "/en/send-flowers-to/poland", kind: "corridor guide", token: "VAT" },
  { path: "/en/poland/flowers/roses", kind: "category listing", token: "VAT" },
  {
    path: "/en/poland/occasions/mothers-day",
    kind: "occasion listing",
    token: "VAT",
  },
  { path: "/de/polen/blumen", kind: "shop root", token: "MwSt." },
  { path: "/pl/polska/kwiaty", kind: "shop root", token: "VAT" },
] as const;

/**
 * The de and pl shop roots' claim, as the whole sentence (PR 172 breaker round 2, accepted
 * carry-forward a). A token would survive "Preise inkl. MwSt. und Versand nicht enthalten" or
 * "Ceny zawierają dostawę i VAT, koszt dostawy doliczamy"; the exact text does not.
 */
const EXACT_CLAIM: Readonly<Record<string, string>> = {
  "/de/polen/blumen": "Preise inkl. MwSt. und Versand",
  "/pl/polska/kwiaty": "Ceny zawierają dostawę i VAT",
};

test.describe("the notice bar's price claim on listing and guide pages", () => {
  for (const { path, kind, token } of CLAIM_PAGES) {
    test(`${path} (${kind}) carries the price claim`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      const claim = page.locator(`${UTILITY} [data-fo-price-claim]`);
      await expect(claim).toHaveCount(1);
      await expect(claim).toBeVisible();
      await expect(claim).toContainText(token);
      const exact = EXACT_CLAIM[path];
      if (exact !== undefined) {
        // The claim's own words, after its decorative " · " separator.
        const words = ((await claim.textContent()) ?? "").replace(
          /^[\s·]+/u,
          "",
        );
        expect(words, path).toBe(exact);
      }
    });
  }
});
