/**
 * **T-29 / AC-28** (spec 009 §9 L298, §10 L333, §12 items 1, 2, 4 and 5; TASK-133): the product
 * page and its artboards agree.
 *
 * What the spec names, and where each part is asserted:
 *
 *  - **the artboards exist and are placed**: `wireframes/product-{desktop,mobile}` and the
 *    not-available pair exist, both `canvas.json` files place each one, and `docs/design/README.md`'s
 *    page-type row 9 names the pair for spec 009 (here);
 *  - **no colour literal, no banned word outside `[internal]`**: `tests/unit/design-docs.test.ts`,
 *    which runs over every artboard, these four included (AC-28 names that file as the gate);
 *  - **the component drawings are on `system/components.dc.html` and exported by `src/modules/ui`**:
 *    each of the six is a function on the barrel, and the copy it renders, in the shipped `en`
 *    catalogue, is drawn on the sheet. The seventh drawing §12 lists, the delivery-facts summary,
 *    left the product page with spec 009 §14 A-founder-2026-10-14d, so it is on no barrel (here);
 *  - **the benchmark row** (§12 item 4): `docs/design/benchmarks/README.md` has spec 009's row
 *    (here);
 *  - **the shipped page matches their block order**: the page is rendered from the real
 *    `productView()` and the real `messages/en.json`, and a list of message values, in the order
 *    the page shows them, is found in that order in the page **and** in each artboard (here). This
 *    is the check `/review 135` HOLE 6 asked for: the price summary moved above the sizes, or the
 *    related heading moved above the add-ons, is red.
 *
 * Two parts of AC-28 no longer hold as written and are not asserted: "no countdown" (spec 004 §14
 * A-founder-2026-10-24a item 10 put one on the price block, served hidden and judged after paint),
 * and "the shipped page matches their copy" wherever a later ruling changed the words and the
 * boards were not redrawn. `docs/tasks/TASK-133.md` lists those drifts for a designer.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { NextIntlClientProvider, createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ListingBreadcrumb, productView } from "../../src/modules/catalog";
import { loadMessages } from "../../src/modules/i18n";
import * as ui from "../../src/modules/ui";
import { ProductPage } from "../../src/modules/ui/product/ProductPage.tsx";

const ROOT = resolve(import.meta.dirname, "../..");
const DESIGN = resolve(ROOT, "docs/design");
const read = (path: string): string => readFileSync(path, "utf8");

/** Every namespace the product page resolves. */
const NAMESPACES = [
  "product",
  "delivery",
  "catalog",
  "corridor",
  "breadcrumb",
  "shop",
  "media",
  "a11y",
  "destinations",
  "occasions",
  "common",
  "nav",
] as const;

const MESSAGES = loadMessages("en", [...NAMESPACES]);
const t = createTranslator({
  locale: "en",
  messages: MESSAGES,
} as Parameters<typeof createTranslator>[0]) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** Wednesday 9 September 2026, 09:00 Warsaw: inside the committed FX snapshot's window. */
const NOW = new Date("2026-09-09T07:00:00Z");

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  middot: "·",
};

/**
 * The words a reader sees, from a page or from an artboard: no `<style>`, no `<script>`, no
 * `[internal]` annotation block (`<section class="note">`), entities decoded, whitespace folded.
 */
function visibleText(html: string): string {
  return html
    .replaceAll(/<style[\s\S]*?<\/style>/gu, " ")
    .replaceAll(/<script[\s\S]*?<\/script>/gu, " ")
    .replaceAll(/<section class="note"[\s\S]*?<\/section>/gu, " ")
    .replaceAll(/<[^>]+>/gu, " ")
    .replaceAll(/&#x([0-9a-f]+);/giu, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replaceAll(/&#(\d+);/gu, (_, dec: string) =>
      String.fromCodePoint(Number(dec)),
    )
    .replaceAll(
      /&([a-z]+);/giu,
      (whole, name: string) => ENTITIES[name] ?? whole,
    )
    .replaceAll(" ", " ")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

/** The values that occur in `text` one after another, each after the one before. */
function foundInOrder(text: string, values: readonly string[]): string[] {
  const found: string[] = [];
  let cursor = 0;
  for (const value of values) {
    const at = text.indexOf(value, cursor);
    if (at === -1) break;
    found.push(value);
    cursor = at + value.length;
  }
  return found;
}

const view = await productView(
  { locale: "en", countryIso: "PL", sku: "FO-BQ-001" },
  { parameterised: false, productLinks: true, now: NOW },
);
if (view === undefined) throw new Error("en/PL/FO-BQ-001 must be a page");

const PAGE = visibleText(
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={MESSAGES} timeZone="UTC">
      <ProductPage
        breadcrumb={<ListingBreadcrumb crumbs={view.breadcrumb} />}
        view={view}
      />
    </NextIntlClientProvider>,
  ),
);

/** The summary's delivery row as both the page and the drawings print it. */
const DELIVERY_ROW = `${t("product.summary.delivery")} ${t("product.included")}`;

/**
 * The page's blocks, top to bottom: sizes, dates, the card (between the dates and the action,
 * spec 009 §14 A-orchestrator-2026-12-10d; the boards' `d1210` blocks, TASK-627), destination,
 * the price exclusion, the promise, the add-ons, the price summary, the related row. The phone
 * board draws no exclusion sentence and puts the promise after the add-ons, so its list leaves
 * both out (TASK-133 drift list); the order of everything else is the same.
 */
const DESKTOP_ORDER = [
  t("product.tier.legend"),
  t("delivery.legend"),
  t("product.card.legend"),
  t("product.destination.label"),
  t("product.excludes"),
  t("product.trust.label"),
  t("product.addons.label"),
  DELIVERY_ROW,
  t("product.related.heading"),
];
const MOBILE_ORDER = DESKTOP_ORDER.filter(
  (value) =>
    value !== t("product.excludes") && value !== t("product.trust.label"),
);

const BOARDS = [
  { width: "desktop", order: DESKTOP_ORDER },
  { width: "mobile", order: MOBILE_ORDER },
] as const;

describe("T-29 / AC-28: the product artboards exist and are placed", () => {
  const rootCanvas = read(resolve(DESIGN, "canvas.json"));
  const wireframeCanvas = read(resolve(DESIGN, "wireframes/canvas.json"));

  for (const board of ["product", "product-unavailable"]) {
    for (const width of ["desktop", "mobile"]) {
      const file = `wireframes/${board}-${width}.dc.html`;
      it(`${file} exists and both canvases place it`, () => {
        expect(existsSync(resolve(DESIGN, file)), file).toBe(true);
        expect(rootCanvas).toContain(`"file": "${file}"`);
        expect(wireframeCanvas).toContain(
          `"file": "${board}-${width}.dc.html"`,
        );
      });
    }
  }

  it("the README's plan/05 row 9 names both product artboards for spec 009", () => {
    const row = read(resolve(DESIGN, "README.md"))
      .split("\n")
      .find(
        (line) =>
          line.startsWith("| 9 | Product (country-scoped) |") &&
          line.includes("| 009"),
      );
    expect(row).toBeDefined();
    expect(row).toContain("`wireframes/product-desktop.dc.html`");
    expect(row).toContain("`wireframes/product-mobile.dc.html`");
  });

  it("the benchmarks README has spec 009's row", () => {
    const benchmarks = read(resolve(DESIGN, "benchmarks/README.md"));
    const start = benchmarks.indexOf("## Spec 009's product page, one row");
    expect(start).toBeGreaterThan(-1);
    const rows = benchmarks
      .slice(start, benchmarks.indexOf("\n## ", start + 1))
      .split("\n")
      .filter((line) => line.startsWith("| `wireframes/product-*.dc.html` |"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("`01-product-page.md`");
  });
});

describe("T-29 / AC-28: the component drawings are on the sheet and on the barrel", () => {
  const sheet = visibleText(read(resolve(DESIGN, "system/components.dc.html")));

  /** Each component, and shipped `en` copy it renders that the sheet draws for it. */
  const DRAWINGS: readonly (readonly [keyof typeof ui, readonly string[]])[] = [
    ["Gallery", [t("media.provenance.aiExample")]],
    [
      "TierSelector",
      [t("catalog.tier.stems", { count: 12 }), t("catalog.tier.single")],
    ],
    [
      "DeliveryDatePicker",
      [
        t("delivery.legend"),
        t("delivery.picker.unavailable", { inCountry: "in Germany" }),
        t("delivery.corridorLink", { country: "Germany" }),
      ],
    ],
    [
      "DateChip",
      [t("delivery.reason.sundayClosed", { inCountry: "in Poland" })],
    ],
    [
      "AddonPriceList",
      [t("product.addons.label"), t("nav.utility.pricesInclude")],
    ],
    [
      "PriceSummary",
      [t("product.summary.total"), DELIVERY_ROW, t("product.demo.body")],
    ],
  ];

  for (const [name, copy] of DRAWINGS) {
    it(`${name} is a function on the ui barrel, and the sheet draws its copy`, () => {
      expect(typeof ui[name], name).toBe("function");
      for (const value of copy) {
        expect(sheet, `${name}: ${value}`).toContain(value);
      }
    });
  }

  it("the delivery-facts summary is on no barrel (spec 009 §14 A-founder-2026-10-14d)", () => {
    expect(Object.keys(ui)).not.toContain("DeliveryFacts");
  });
});

describe("T-29 / AC-28: the shipped page keeps the artboards' block order", () => {
  it("the page shows the blocks in the order the desktop board draws them", () => {
    expect(foundInOrder(PAGE, DESKTOP_ORDER)).toEqual(DESKTOP_ORDER);
  });

  for (const { width, order } of BOARDS) {
    it(`wireframes/product-${width}.dc.html draws them in that order`, () => {
      const board = visibleText(
        read(resolve(DESIGN, `wireframes/product-${width}.dc.html`)),
      );
      expect(foundInOrder(board, order)).toEqual(order);
    });
  }
});
