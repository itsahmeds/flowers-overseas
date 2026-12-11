/**
 * The frame, the breadcrumb, the laptop band and the phone (spec 004 §14 A23 clauses 2, 3 and 9,
 * A24 clauses 4 (e), 4 (f), 5 and 8; TASK-186):
 *
 *  - **T-33 / AC-31.** On the eleven page types at 1440, 1024, 768 and 390 px, the inline-start
 *    edge of the first block in `<main>` equals the header logo's within 0.5 px (x 56 at 1440, x 20
 *    at 390), skipping full-bleed media (A24 clause 4 (f)); at 1440 a listing's column is 1,328 px.
 *    Above the frame's maximum (1512 and 1920) the frame itself is measured: 1,440 px box, 1,328 px
 *    column, logo and first block centred with it.
 *  - **T-34 / AC-32.** On every page type with a breadcrumb, at 1440 × 900, 1024 and 768, the
 *    trail's top edge is 20 ± 1 px under the sticky header's bottom edge. The 390 case is T-55's
 *    (TASK-195), because below `md` a back link replaces the trail.
 *  - **T-43 / AC-41.** At 1280 × 800 and 1512 × 945 on AC-41's nine URLs: the H1 and the page's
 *    primary action lie inside the viewport, the H1's computed `font-size` equals clause 9's value
 *    for its step within 0.5 px, and no lead photograph is taller than `--hero-photo-max` resolved
 *    (`/en-gb` exempt, A24 clause 5).
 *  - **T-45 / AC-43.** At 390 × 844 on the same nine: no horizontal overflow, no visible text
 *    under 13 px, every `<a>`/`<button>` in `<main>` at least 24 × 24 and each primary action at
 *    least 44 px tall, each fluid step at its unchanged minimum, the H1 in the first viewport.
 *
 * The expected values are **restated** from clause 9's formulas, never read from the stylesheet: a
 * test that resolves `var(--text-hero-fluid)` to learn what `--text-hero-fluid` should be agrees
 * with any value by construction. The geometry runs once, in `e2e-desktop`: each case sets its own
 * viewport, so the Pixel 7 project would measure the same boxes a second time.
 */
import { expect, type Page, test } from "@playwright/test";

/** The eleven page types of AC-31 (the home, the seven listings, the guide, a product, the 404). */
const PAGE_TYPES = {
  home: "/en-gb",
  countryShop: "/en-gb/poland/flowers",
  countryCategory: "/en-gb/poland/flowers/roses",
  countryOccasion: "/en-gb/poland/occasions/mothers-day",
  occasionHub: "/en-gb/occasions/birthday",
  categoryHub: "/en-gb/flowers/roses",
  occasionsIndex: "/en-gb/occasions",
  destinationsHub: "/en-gb/send-flowers-to",
  guide: "/en-gb/send-flowers-to/poland",
  product: "/en-gb/poland/product/anthurium",
  notFound: "/en-gb/does-not-exist",
} as const;
type PageType = keyof typeof PAGE_TYPES;

const LISTINGS: readonly PageType[] = [
  "countryShop",
  "countryCategory",
  "countryOccasion",
  "occasionHub",
  "categoryHub",
  "occasionsIndex",
  "destinationsHub",
];

/** Page types that render a breadcrumb trail (AC-32). */
const WITH_BREADCRUMB: readonly PageType[] = [...LISTINGS, "guide", "product"];

/** AC-41's nine URLs, in its order. */
const LAPTOP_SET: readonly PageType[] = [
  "home",
  "countryShop",
  "countryCategory",
  "countryOccasion",
  "occasionHub",
  "categoryHub",
  "occasionsIndex",
  "destinationsHub",
  "guide",
];

/**
 * Clause 9's fluid steps as functions of the viewport, restated from the spec's table. A step is
 * `clamp(min, min(a·vw, b·vh), max)`; `--text-2xl-fluid` has no height term (`b` = ∞).
 */
const STEPS = {
  hero: { min: 50, vw: 5.2, vh: 8.6, max: 76 },
  display: { min: 42, vw: 5, vh: 8, max: 70 },
  title: { min: 44, vw: 4.2, vh: 6.8, max: 58 },
  "3xl": { min: 32, vw: 3.6, vh: 5.8, max: 46 },
  "2xl": { min: 30, vw: 3, vh: Number.POSITIVE_INFINITY, max: 38 },
  section: { min: 64, vw: 7, vh: 11, max: 104 },
} as const;
type Step = keyof typeof STEPS;

/**
 * The v3 home's H1 from `md` up: 56 px at every width, as `home-desktop.dc.html` draws it
 * (`.cm-hero h1`), so the first product card stays in the first screen (AC-94). The title step's
 * 58 px at 1440 would push it to the bound. Recorded in `docs/tasks/TASK-386.md` "Escalations".
 */
const HOME_V3_H1_PX = 56;

function resolveStep(step: Step, width: number, height: number): number {
  const { min, vw, vh, max } = STEPS[step];
  const preferred = Math.min((vw * width) / 100, (vh * height) / 100);
  return Math.min(Math.max(preferred, min), max);
}

/**
 * The page's hero or lead photograph, found by its **place** in the page, not by the
 * `data-fo-lead-photo` marker the cap adds: a test that finds the photo through the same prop that
 * caps it goes green when the prop is removed (`/break` round 1, hole 1). The home hero is exempt
 * (A24 clause 5); TASK-187 and TASK-188 added their lead figures here.
 */
const LEAD_PHOTO: Readonly<Partial<Record<PageType, string>>> = {
  // TASK-189: the guide draws no photograph any more (spec 007 §14 A11 (b)); its first screen is
  // the state and the calendar's next three dates, pinned by `corridor-first-screen.spec.ts`.
  // TASK-289: no country listing draws a lead figure any more; the country occasion's went with
  // spec 043 §14 A-founder-2026-10-22 item 7 (revised 2026-10-24, AC-54).
  // TASK-388: the hubs draw no lead figure any more. Their head is the products-first head of
  // spec 008 §14 A-founder-2026-10-24a (AC-89): breadcrumb, eyebrow, H1, lede, the no-money
  // sentence and the picker, then the grid; the `cm:2026-10-24a` block of
  // `docs/design/wireframes/{occasion,category}-hub-desktop.dc.html` "supersedes the earlier
  // drawing" that had TASK-188's lead figure (R2).
};

/** `--hero-photo-max`: `min(520px, 60svh)`. No browser chrome in a headless window, so svh = vh. */
const heroPhotoMax = (height: number): number => Math.min(520, 0.6 * height);

/**
 * Which step each page's H1 is set in, and what its primary action is (clause 9 "What the first
 * screen shows"): the home's "Show prices" (the picker's submit since TASK-386), the first price on a
 * country page, the way to a price on a hub, and on the guide its way into the shop.
 */
const FIRST_SCREEN: Readonly<
  Record<PageType, { readonly h1: Step; readonly action: string }>
> = {
  // The v3 home (TASK-386; spec 004 §14 A-founder-2026-10-24a item 4.2): the action is the
  // picker's "Show prices". Its H1 is the board's fixed 56 px from `md` (`HOME_V3_H1_PX`), not a
  // fluid step: `home-desktop.dc.html` `.cm-hero h1`.
  home: {
    h1: "title",
    action: "main [data-fo-home-picker] button[type='submit']:not([name])",
  },
  // The first price line: the amount, its "Includes VAT and delivery" visually hidden in it (spec
  // 008 §14 A-orchestrator-2026-12-10l amends spec 004 §14 A-founder-2026-10-19b clause 1; no card
  // carries an equivalents line).
  // Spec 043 §14 A-founder-2026-10-22 item 5 (revised 2026-10-24, AC-51; TASK-289) amends spec
  // 004 §14 A-founder-2026-10-18b on the three country listings: the short H1 takes
  // `--text-3xl-fluid` (46 px at 1280 × 800 and 1440 × 900), so the first row's prices stay on
  // the first screen (spec 043 AC-41, rebound AC-34).
  countryShop: { h1: "3xl", action: "main [data-fo-price] > :first-child" },
  countryCategory: {
    h1: "3xl",
    action: "main [data-fo-price] > :first-child",
  },
  countryOccasion: { h1: "3xl", action: "main [data-fo-price]" },
  // TASK-388 (spec 008 §14 A-founder-2026-10-24a, AC-89; the `cm:2026-10-24a` hub boards): a
  // hub's way to a price is the picker above the grid, "the chooser's form", whose "Show prices"
  // is its primary action, as on the v3 home; the destination rows moved under the grid and the
  // copy. The H1 is the board's `.cm-h1`, `--text-3xl-fluid` (46 px at 1280 × 800), drawn by
  // `HubHead` as `Display size="display-s"` (`text-3xl-fluid`), not TASK-188's display step.
  occasionHub: {
    h1: "3xl",
    action: "main form[data-fo-hub-picker] button[type='submit']:not([name])",
  },
  categoryHub: {
    h1: "3xl",
    action: "main form[data-fo-hub-picker] button[type='submit']:not([name])",
  },
  // R5's "next six": each card links its hub (the first-screen block, TASK-188).
  occasionsIndex: {
    h1: "display",
    action:
      "main a[data-fo-next-occasion]:visible, main [data-fo-phone-date-cards] a:visible",
  },
  destinationsHub: {
    h1: "display",
    // Spec 051 (TASK-662): the region jump list replaced the pills.
    action: "main a[data-fo-hub-jump]:visible, main a[data-fo-hub-row]:visible",
  },
  guide: { h1: "display", action: "main [data-fo-corridor-shop] a" },
  product: { h1: "title", action: "main [data-fo-pdp-price]" },
  notFound: { h1: "title", action: "main a" },
};

/**
 * The primary-action checks that **cannot pass until a later task rebuilds that first screen**, each
 * with its owner. They are declared as expected failures (`test.fail`), not skipped: the case
 * still runs, and the day the owning task makes it pass, Playwright reports the unexpected pass and
 * that task must delete its row here. Recorded as an escalation in `docs/tasks/TASK-186.md`
 * ("AC-41's primary action on first screens TASK-186 does not own"); measured on the TASK-186 build:
 *
 *  - the `en-gb` birthday hub renders no way to a price in `<main>` (TASK-188's hub first
 *    screens; the destinations hub's first destination came into view at 1280 × 800 when TASK-226
 *    shortened its intro, so its row left this list); the occasions
 *    index's occasion links are 21 px inline links, and at 390 the category hub's destination link
 *    is 26 px tall where a primary action needs 44 (TASK-188's hub first screens);
 *  - the guide's way into the shop is still at the foot of the page. TASK-189 rebuilt the guide's
 *    first screen to its round-2 artboard (`corridor-country-desktop`), which draws the state,
 *    the next three dates and a link to the calendar there and the shop pill at the foot, after
 *    the related destinations; on phones the artboard docks it. Whether the desktop first screen
 *    should carry the shop pill as well is the founder's call, recorded as a carry-forward in
 *    `docs/tasks/TASK-189.md`; the row leaves when that is decided and built.
 */
type Check = "inView" | "target" | "primaryTarget";
const PENDING: Readonly<
  Partial<
    Record<
      PageType,
      Readonly<Partial<Record<Check | `inView@${number}`, string>>>
    >
  >
> = {
  guide: {
    inView: "the founder's call on the guide's shop pill (TASK-189 brief)",
  },
};

function pendingOwner(
  type: PageType,
  check: Check,
  width?: number,
): string | undefined {
  const row = PENDING[type];
  if (row === undefined) return undefined;
  return (
    row[check] ??
    (width === undefined
      ? undefined
      : row[`${check}@${String(width)}` as `inView@${number}`])
  );
}

test.beforeEach(({}, testInfo) => {
  // One run of the geometry, not two: every case below sets its own viewport.
  test.skip(
    testInfo.project.name !== "e2e-desktop",
    "viewport-explicit geometry; measured once, in e2e-desktop",
  );
});

async function open(page: Page, type: PageType): Promise<void> {
  const response = await page.goto(PAGE_TYPES[type]);
  expect(response?.status(), PAGE_TYPES[type]).toBe(
    type === "notFound" ? 404 : 200,
  );
  await page.evaluate(() => document.fonts.ready);
}

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/**
 * AC-31's probe. The first rendered element in `<main>`, depth first, that is not full-bleed: an
 * element whose inline size equals the viewport's is media or a band, not "the first block" (A24
 * clause 4 (f)), so the walk descends into it. Out-of-flow and invisible elements are skipped.
 */
async function firstBlock(page: Page): Promise<Box & { tag: string }> {
  return page.evaluate(() => {
    const main = document.querySelector("main");
    if (main === null) throw new Error("no <main>");
    const viewport = document.documentElement.clientWidth;
    const walk = (parent: Element): Element | null => {
      for (const child of Array.from(parent.children)) {
        const style = getComputedStyle(child);
        if (style.display === "none" || style.visibility === "hidden") continue;
        if (style.position === "absolute" || style.position === "fixed")
          continue;
        const box = child.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        if (box.width >= viewport - 0.5) {
          const inner = walk(child);
          if (inner !== null) return inner;
          continue;
        }
        return child;
      }
      return null;
    };
    const block = walk(main);
    if (block === null) throw new Error("no block in <main>");
    const b = block.getBoundingClientRect();
    return {
      tag: `${block.tagName.toLowerCase()}${block.id === "" ? "" : `#${block.id}`}`,
      left: b.left,
      top: b.top,
      right: b.right,
      bottom: b.bottom,
      width: b.width,
      height: b.height,
    };
  });
}

async function boxOf(page: Page, selector: string): Promise<Box> {
  const locator = page.locator(selector).first();
  await expect(locator, selector).toBeAttached();
  return locator.evaluate((element) => {
    const b = element.getBoundingClientRect();
    return {
      left: b.left,
      top: b.top,
      right: b.right,
      bottom: b.bottom,
      width: b.width,
      height: b.height,
    };
  });
}

/**
 * The header logo. The 404 letter has no site header: its lockup is `<main>`'s first link, so on
 * that page the logo *is* the first block and the frame is asserted through its x alone.
 */
const logoOf = (type: PageType): string =>
  type === "notFound" ? "main#main > header a" : "[data-fo-header-logo]";

test.describe("T-33: the first block in <main> starts at the logo's edge (AC-31)", () => {
  for (const width of [1440, 1024, 768, 390] as const) {
    for (const type of Object.keys(PAGE_TYPES) as PageType[]) {
      test(`${PAGE_TYPES[type]} at ${String(width)} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await open(page, type);
        const logo = await boxOf(page, logoOf(type));
        const block = await firstBlock(page);
        const gutter = width >= 768 ? 56 : 20;
        expect(logo.left, "logo x").toBeCloseTo(
          width >= 1440 ? (width - 1328) / 2 : gutter,
          0,
        );
        expect(
          Math.abs(block.left - logo.left),
          `${block.tag} x ${String(block.left)} vs logo x ${String(logo.left)}`,
        ).toBeLessThanOrEqual(0.5);
        if (width === 1440 && LISTINGS.includes(type)) {
          expect(
            Math.abs(block.width - 1328),
            `${block.tag} is ${String(block.width)} px wide`,
          ).toBeLessThanOrEqual(0.5);
        }
      });
    }
  }
});

/**
 * Above the frame's maximum (`/break` round 1, hole 2; `/review` round 1). At 1440 and below the
 * frame's max width never binds, so a `PAGE_FRAME` without it measures the same; at 1512 and 1920
 * it must: the frame box is 1,440 px (`--container-page` plus both gutters), its column 1,328 px,
 * centred, so the logo and the first block sit at x 92 and x 296. The home joined the set with
 * TASK-196 (the PR 199 carry-forward): its bands are full-bleed by design (A24 clause 4 (f)), so
 * `<main>` is not the frame there, and what is measured is the logo and the first block (option A's
 * white card) on the frame's edge.
 */
test.describe("T-33: above the frame's maximum, at 1512 and 1920 px (AC-31)", () => {
  for (const width of [1512, 1920] as const) {
    const frameX = (width - 1328) / 2;
    for (const type of Object.keys(PAGE_TYPES) as PageType[]) {
      test(`${PAGE_TYPES[type]} at ${String(width)} px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 945 });
        await open(page, type);
        if (type !== "home") {
          const frame = await page.locator("main").evaluate((main) => {
            const box = main.getBoundingClientRect();
            const style = getComputedStyle(main);
            return {
              width: box.width,
              content:
                box.width -
                Number.parseFloat(style.paddingInlineStart) -
                Number.parseFloat(style.paddingInlineEnd),
            };
          });
          expect(frame.width, "<main>'s frame box").toBeCloseTo(
            1328 + 2 * 56,
            0,
          );
          expect(frame.content, "<main>'s column").toBeCloseTo(1328, 0);
        }
        if (type !== "notFound") {
          const masthead = await boxOf(
            page,
            '[data-fo-header-band="masthead"]',
          );
          expect(masthead.width, "the header's frame").toBeCloseTo(
            1328 + 2 * 56,
            0,
          );
        }
        const logo = await boxOf(page, logoOf(type));
        expect(logo.left, "logo x").toBeCloseTo(frameX, 0);
        const block = await firstBlock(page);
        expect(
          Math.abs(block.left - logo.left),
          `${block.tag} x ${String(block.left)} vs logo x ${String(logo.left)}`,
        ).toBeLessThanOrEqual(0.5);
      });
    }
  }
});

/**
 * The three country listings draw the quiet trail (spec 043 §14 A-founder-2026-10-22 item 1, revised
 * 2026-10-24), 8 px under the header since spec 004 §14 A-orchestrator-2026-12-10m clause 3 (the
 * `d1210` boards; TASK-628; was 16); every other page keeps AC-32's 20 px.
 */
const QUIET_TRAIL: readonly PageType[] = [
  "countryShop",
  "countryCategory",
  "countryOccasion",
];
const trailGap = (type: PageType): number =>
  QUIET_TRAIL.includes(type) ? 8 : 20;

test.describe("T-34: the breadcrumb under the sticky header (AC-32, md and up; 8 px on the country listings)", () => {
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 900 },
    { width: 768, height: 1024 },
  ] as const) {
    for (const type of WITH_BREADCRUMB) {
      test(`${PAGE_TYPES[type]} at ${String(viewport.width)} × ${String(viewport.height)}`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await open(page, type);
        const header = await boxOf(page, "[data-fo-header]");
        const trail = await boxOf(page, "main [data-fo-breadcrumb]");
        expect(
          Math.abs(trail.top - header.bottom - trailGap(type)),
          `trail top ${String(trail.top)} − header bottom ${String(header.bottom)}, want ${String(trailGap(type))}`,
        ).toBeLessThanOrEqual(1);
      });
    }
  }
});

const inViewport = (
  box: Box,
  viewport: { readonly width: number; readonly height: number },
): boolean =>
  box.top >= 0 &&
  box.left >= 0 &&
  box.bottom <= viewport.height &&
  box.right <= viewport.width;

/**
 * Spec 004 §14 A-founder-2026-10-18c (AC-43 and T-43 amended): below `md` the shop root's and the
 * country category's H1 take `--text-3xl-fluid` (its 32 px minimum, the phone artboards' size);
 * spec 043 §14 A-founder-2026-10-22 item 2 (revised 2026-10-24, AC-51; TASK-289) keeps
 * `--text-3xl-fluid` at every width for the short H1, so 768 reads 32 px too (red with the old title
 * step, 44 ≠ 32), and the laptop block pins 46 px at 1280.
 */
const PHONE_H1_CASES = [
  { width: 390, height: 844, step: "3xl", expected: 32 },
  { width: 767, height: 1024, step: "3xl", expected: 32 },
  { width: 768, height: 1024, step: "3xl", expected: 32 },
] as const satisfies readonly {
  width: number;
  height: number;
  step: Step;
  expected: number;
}[];

test.describe("T-43: the shop root's and the category's H1 on the phone (A-founder-2026-10-18c)", () => {
  for (const type of ["countryShop", "countryCategory"] as const) {
    for (const { width, height, step, expected } of PHONE_H1_CASES) {
      test(`${PAGE_TYPES[type]} at ${String(width)} × ${String(height)}: H1 at ${String(expected)} px (--text-${step}-fluid)`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await open(page, type);
        const fontSize = await page
          .locator("main h1")
          .evaluate((element) =>
            parseFloat(getComputedStyle(element).fontSize),
          );
        // The restated formula agrees with the spec's table, so a drifted step fails here too.
        expect(resolveStep(step, width, height)).toBe(expected);
        expect(
          Math.abs(fontSize - expected),
          `H1 ${String(fontSize)} px, clause 9 --text-${step}-fluid = ${String(expected)} px`,
        ).toBeLessThanOrEqual(0.5);
      });
    }
  }
});

test.describe("T-43: the laptop band's first screen (AC-41)", () => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 1512, height: 945 },
  ] as const) {
    const size = `${String(viewport.width)} × ${String(viewport.height)}`;
    for (const type of LAPTOP_SET) {
      test(`${PAGE_TYPES[type]} at ${size}: H1 in view at clause 9's size, photographs capped`, async ({
        page,
      }) => {
        await page.setViewportSize(viewport);
        await open(page, type);

        const h1 = await boxOf(page, "main h1");
        expect(inViewport(h1, viewport), `H1 ${JSON.stringify(h1)}`).toBe(true);
        const step = FIRST_SCREEN[type].h1;
        const fontSize = await page
          .locator("main h1")
          .evaluate((element) =>
            parseFloat(getComputedStyle(element).fontSize),
          );
        const expected =
          type === "home"
            ? HOME_V3_H1_PX
            : resolveStep(step, viewport.width, viewport.height);
        expect(
          Math.abs(fontSize - expected),
          `H1 ${String(fontSize)} px, clause 9 --text-${step}-fluid = ${expected.toFixed(1)} px`,
        ).toBeLessThanOrEqual(0.5);

        // A24 clause 5: the home hero has its own bound (AC-46, TASK-196).
        if (type !== "home") {
          const cap = heroPhotoMax(viewport.height);
          const lead = LEAD_PHOTO[type];
          if (lead !== undefined) {
            await expect(
              page.locator(lead),
              `${type}'s lead photograph`,
            ).toHaveCount(1);
            const box = await boxOf(page, lead);
            expect(box.height, `${type}'s lead photograph`).toBeLessThanOrEqual(
              cap + 0.5,
            );
          }
          const heights = await page
            .locator("main [data-fo-lead-photo], main img")
            .evaluateAll(
              (elements, fold) =>
                elements
                  .map((element) => element.getBoundingClientRect())
                  .filter((b) => b.top < fold && b.height > 0)
                  .map((b) => b.height),
              viewport.height,
            );
          for (const height of heights) {
            expect(height, "a first-screen photograph").toBeLessThanOrEqual(
              cap + 0.5,
            );
          }
        }
      });

      test(`${PAGE_TYPES[type]} at ${size}: the primary action in view`, async ({
        page,
      }) => {
        const owner = pendingOwner(type, "inView", viewport.width);
        test.fail(
          owner !== undefined,
          `first screen not yet rebuilt; owned by ${owner ?? ""}`,
        );
        await page.setViewportSize(viewport);
        await open(page, type);
        const { action } = FIRST_SCREEN[type];
        const primary = await boxOf(page, action);
        expect(
          inViewport(primary, viewport),
          `${action} ${JSON.stringify(primary)}`,
        ).toBe(true);
      });
    }
  }
});

const PHONE = { width: 390, height: 844 } as const;

test.describe("T-45: the phone at 390 × 844 (AC-43)", () => {
  for (const type of LAPTOP_SET) {
    test(`${PAGE_TYPES[type]}: no overflow, no text under 13 px, minima, H1 in view`, async ({
      page,
    }) => {
      await page.setViewportSize(PHONE);
      await open(page, type);

      const scrollWidth = await page.evaluate(
        () => document.documentElement.scrollWidth,
      );
      expect(scrollWidth, "horizontal overflow").toBe(PHONE.width);

      const tooSmall = await page.evaluate(() => {
        const found: string[] = [];
        const walker = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT,
        );
        for (
          let node = walker.nextNode();
          node !== null;
          node = walker.nextNode()
        ) {
          const text = node.textContent?.trim() ?? "";
          const parent = node.parentElement;
          if (text === "" || parent === null) continue;
          if (
            !parent.checkVisibility({
              visibilityProperty: true,
              opacityProperty: true,
            })
          )
            continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          // A 1 px clip (`VisuallyHidden`) is for assistive technology, not rendered text.
          if (rect.width <= 1 || rect.height <= 1) continue;
          const size = parseFloat(getComputedStyle(parent).fontSize);
          if (size < 13) found.push(`${String(size)}px "${text.slice(0, 40)}"`);
        }
        return found;
      });
      expect(tooSmall, "text under 13 px").toEqual([]);

      const resolved = await page.evaluate(() => {
        const probe = document.createElement("div");
        document.body.append(probe);
        const read = (property: string): number => {
          probe.style.fontSize = `var(${property})`;
          return parseFloat(getComputedStyle(probe).fontSize);
        };
        const values = {
          hero: read("--text-hero-fluid"),
          display: read("--text-display-fluid"),
          title: read("--text-title-fluid"),
          "3xl": read("--text-3xl-fluid"),
          "2xl": read("--text-2xl-fluid"),
          section: read("--section-fluid"),
        };
        probe.remove();
        return values;
      });
      expect(resolved, "each fluid step at its unchanged minimum").toEqual({
        hero: STEPS.hero.min,
        display: STEPS.display.min,
        title: STEPS.title.min,
        "3xl": STEPS["3xl"].min,
        "2xl": STEPS["2xl"].min,
        section: STEPS.section.min,
      });

      const h1 = await boxOf(page, "main h1");
      expect(
        h1.top >= 0 && h1.bottom <= PHONE.height,
        `H1 ${JSON.stringify(h1)}`,
      ).toBe(true);
    });

    test(`${PAGE_TYPES[type]}: every <a> and <button> in <main> at least 24 × 24`, async ({
      page,
    }) => {
      const owner = pendingOwner(type, "target");
      test.fail(
        owner !== undefined,
        `first screen not yet rebuilt; owned by ${owner ?? ""}`,
      );
      await page.setViewportSize(PHONE);
      await open(page, type);

      const smallTargets = await page
        .locator("main a, main button")
        .evaluateAll((elements) =>
          elements
            .filter((element) =>
              element.checkVisibility({ visibilityProperty: true }),
            )
            .map((element) => ({
              text: (element.textContent ?? "").trim().slice(0, 40),
              box: element.getBoundingClientRect(),
            }))
            .filter(({ box }) => box.width > 0 && box.height > 0)
            .filter(({ box }) => box.width < 24 || box.height < 24)
            .map(
              ({ text, box }) =>
                `"${text}" ${box.width.toFixed(1)} × ${box.height.toFixed(1)}`,
            ),
        );
      expect(smallTargets, "targets under 24 × 24 px").toEqual([]);
    });

    test(`${PAGE_TYPES[type]}: the primary action at least 44 px tall`, async ({
      page,
    }) => {
      const owner = pendingOwner(type, "primaryTarget");
      test.fail(
        owner !== undefined,
        `first screen not yet rebuilt; owned by ${owner ?? ""}`,
      );
      await page.setViewportSize(PHONE);
      await open(page, type);
      // A price is not a control: the target that carries it is its link (the product card).
      const { action } = FIRST_SCREEN[type];
      await expect(page.locator(action).first(), action).toBeAttached();
      const height = await page
        .locator(action)
        .first()
        .evaluate(
          (element) =>
            (element.closest("a, button") ?? element).getBoundingClientRect()
              .height,
        );
      expect(height, `${action}'s target height`).toBeGreaterThanOrEqual(44);
    });
  }
});
