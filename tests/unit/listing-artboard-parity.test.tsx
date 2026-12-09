/**
 * **T-28 / AC-27** (spec 008 §9 L297, §10 L331, §12 items 1 to 6; TASK-118): the six listing page
 * types and their artboards agree.
 *
 * What the spec names, and where each part is asserted:
 *
 *  - **the artboards exist and are placed**: the twelve `wireframes/{type}-{desktop,mobile}`
 *    files exist, both `canvas.json` files place each one, and the `docs/design/README.md`
 *    page-type table names each pair on its `plan/05` row (here);
 *  - **no colour literal, no banned word outside `[internal]`**: `tests/unit/design-docs.test.ts`,
 *    which runs over every artboard, these twelve included (AC-27 names that file as the gate);
 *  - **the six component drawings are on `system/components.dc.html` and exported by
 *    `src/modules/ui`**: each component is a function on the barrel, and the copy it renders, in
 *    the shipped `en` catalogue, is the copy drawn on the sheet (here);
 *  - **the benchmark rows** (§12 item 8): `docs/design/benchmarks/README.md` has one filled row
 *    per listing and hub artboard pair (here);
 *  - **the shipped pages match their block order and copy**: each page type is rendered from the
 *    real view model and the real `messages/en.json`, and a list of message keys, in the order the
 *    page shows them, is found in that order in the page **and** in both of its artboards (here).
 *
 * The anchors are copy the page and both drawings carry today. Where a drawing and the build
 * differ by a recorded ruling (the README's "where the sheet and the code differ" rows), the
 * anchor is left out and the difference stays on that row; `docs/tasks/TASK-118.md` lists the
 * ones this test found.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { NextIntlClientProvider, createTranslator } from "next-intl";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { type ListingView, listingView } from "../../src/modules/catalog";
import { CategoryHubPage } from "../../src/modules/catalog/ui/CategoryHubPage.tsx";
import { CountryCategoryPage } from "../../src/modules/catalog/ui/CountryCategoryPage.tsx";
import { CountryOccasionPage } from "../../src/modules/catalog/ui/CountryOccasionPage.tsx";
import { CountryShopRootPage } from "../../src/modules/catalog/ui/CountryShopRootPage.tsx";
import { OccasionHubPage } from "../../src/modules/catalog/ui/OccasionHubPage.tsx";
import { OccasionsIndexPage } from "../../src/modules/catalog/ui/OccasionsIndexPage.tsx";
import { loadMessages } from "../../src/modules/i18n";
import * as ui from "../../src/modules/ui";

const ROOT = resolve(import.meta.dirname, "../..");
const DESIGN = resolve(ROOT, "docs/design");
const read = (path: string): string => readFileSync(path, "utf8");

/** Every namespace the six listing documents resolve. */
const NAMESPACES = [
  "shop",
  "breadcrumb",
  "catalog",
  "common",
  "a11y",
  "media",
  "occasions",
  "destinations",
  "nav",
  "home",
  "categoryHub",
  "occasionHub",
  "occasionsIndex",
] as const;

const MESSAGES = loadMessages("en", [...NAMESPACES]);
const t = createTranslator({
  locale: "en",
  messages: MESSAGES,
} as Parameters<typeof createTranslator>[0]) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;

/** The window start every rendered date is computed from, so nothing reads the clock. */
const FROM = "2026-10-01";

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
    .replaceAll(" ", " ")
    .replaceAll(/\s+/gu, " ")
    .trim();
}

/** The values of `keys` that occur in `text` one after another, each after the one before. */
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

function render(node: ReactElement): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={MESSAGES} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );
}

async function view(
  request: Omit<Parameters<typeof listingView>[0], "locale">,
): Promise<ListingView> {
  const resolved = await listingView(
    { locale: "en", ...request } as Parameters<typeof listingView>[0],
    { from: FROM },
  );
  if (resolved === undefined) {
    throw new Error(`the en ${JSON.stringify(request)} listing must exist`);
  }
  return resolved;
}

interface PageType {
  /** `wireframes/{board}-{desktop,mobile}.dc.html`. */
  readonly board: string;
  /** The `plan/05` row the README's page-type table files the pair under. */
  readonly inventoryRow: number;
  readonly html: string;
  /** Message keys, in the order the page and both artboards show them. */
  readonly blockOrder: readonly string[];
  /** Message keys both artboards and the page carry, where order is not the point. */
  readonly copy: readonly string[];
}

/**
 * The sort form: the same five strings on every country-scoped listing. The disclosure is the
 * margin one: `ranking.margin_preference` is on by default (spec 045 §2.5; TASK-406).
 */
const SORT_FORM = [
  "shop.toolbar.disclosureWithMargin",
  "shop.sort.default",
  "shop.sort.priceAsc",
  "shop.sort.priceDesc",
  "shop.toolbar.submit",
];

/** A country listing's first screen: state line, ranking disclosure, sort form, first card. */
const COUNTRY_LISTING_ORDER = [
  "destinations.state.guideNotDelivering",
  "shop.toolbar.howWeSort",
  "shop.toolbar.sortLabel",
  "catalog.price.inclusive",
  "media.provenance.aiExample",
];

/** A country-less hub: the no-money sentence, the picker, then the priceless cards. */
const HUB_ORDER = [
  "shop.hub.noMoney",
  "home.picker.label",
  "shop.choose.remember",
  "shop.price.choose",
  "shop.cta.chooseCountry",
];

const PAGE_TYPES: readonly PageType[] = [
  {
    board: "country-shop",
    inventoryRow: 6,
    html: render(
      <CountryShopRootPage
        view={await view({ pageType: "countryShopRoot", country: "poland" })}
      />,
    ),
    blockOrder: [...COUNTRY_LISTING_ORDER, "shop.pagination.next"],
    copy: [...SORT_FORM, "shop.root.tilesHeading", "home.occasions.eyebrow"],
  },
  {
    board: "country-category",
    inventoryRow: 7,
    html: render(
      <CountryCategoryPage
        view={await view({
          pageType: "countryCategory",
          country: "poland",
          entity: "roses",
        })}
      />,
    ),
    blockOrder: COUNTRY_LISTING_ORDER,
    copy: [...SORT_FORM, "shop.root.tilesHeading", "home.occasions.eyebrow"],
  },
  {
    board: "country-occasion",
    inventoryRow: 8,
    html: render(
      <CountryOccasionPage
        view={await view({
          pageType: "countryOccasion",
          country: "poland",
          entity: "mothers-day",
        })}
      />,
    ),
    blockOrder: COUNTRY_LISTING_ORDER,
    copy: SORT_FORM,
  },
  {
    board: "category-hub",
    inventoryRow: 10,
    html: render(
      <CategoryHubPage
        view={await view({ pageType: "categoryHub", entity: "roses" })}
      />,
    ),
    blockOrder: [
      ...HUB_ORDER,
      "categoryHub.destinationsEyebrow",
      "categoryHub.destinationsHeading",
    ],
    copy: ["media.provenance.aiExample", "home.picker.submit"],
  },
  {
    board: "occasion-hub",
    inventoryRow: 13,
    html: render(
      <OccasionHubPage
        view={await view({ pageType: "occasionHub", entity: "mothers-day" })}
      />,
    ),
    blockOrder: [
      ...HUB_ORDER,
      "occasionHub.datesEyebrow",
      "occasionHub.datesHeading",
    ],
    copy: [
      "media.provenance.aiExample",
      "home.picker.submit",
      "occasionHub.countryColumn",
      "occasionHub.destinationsHeading",
      "occasionHub.aboutHeading",
    ],
  },
  {
    board: "occasions-index",
    inventoryRow: 14,
    html: render(
      <OccasionsIndexPage view={await view({ pageType: "occasionsIndex" })} />,
    ),
    blockOrder: [
      "occasionsIndex.everydayHeading",
      "occasionsIndex.occasionColumn",
    ],
    copy: ["occasions.birthday.subtitle"],
  },
];

const boardFile = (board: string, width: string): string =>
  `wireframes/${board}-${width}.dc.html`;
const WIDTHS = ["desktop", "mobile"] as const;

describe("T-28 / AC-27: the twelve listing artboards exist and are placed", () => {
  const rootCanvas = read(resolve(DESIGN, "canvas.json"));
  const wireframeCanvas = read(resolve(DESIGN, "wireframes/canvas.json"));
  const readme = read(resolve(DESIGN, "README.md"));

  for (const { board, inventoryRow } of PAGE_TYPES) {
    for (const width of WIDTHS) {
      const file = boardFile(board, width);

      it(`${file} exists and both canvases place it`, () => {
        expect(existsSync(resolve(DESIGN, file)), file).toBe(true);
        expect(rootCanvas).toContain(`"file": "${file}"`);
        expect(wireframeCanvas).toContain(
          `"file": "${board}-${width}.dc.html"`,
        );
      });
    }

    it(`the README's plan/05 row ${String(inventoryRow)} names both ${board} artboards`, () => {
      // The page-type table's row: its first cell is the plan/05 number, its last the owning spec.
      const row = readme
        .split("\n")
        .find(
          (line) =>
            line.startsWith(`| ${String(inventoryRow)} |`) &&
            line.trimEnd().endsWith("| 008 |"),
        );
      expect(row, `README row ${String(inventoryRow)}`).toBeDefined();
      for (const width of WIDTHS) {
        expect(row).toContain(`\`${boardFile(board, width)}\``);
      }
    });
  }
});

describe("spec 008 §12 item 8: one benchmark row per listing and hub page type", () => {
  const benchmarks = read(resolve(DESIGN, "benchmarks/README.md"));
  const start = benchmarks.indexOf(
    "## Spec 008's five listing and hub page types, one row each",
  );
  const rows = benchmarks
    .slice(start, benchmarks.indexOf("\n## ", start + 1))
    .split("\n")
    .filter((line) => line.startsWith("| `wireframes/"));

  it("has the section", () => {
    expect(start).toBeGreaterThan(-1);
  });

  // The occasions index shares the occasion hub's study row in the table above this section.
  for (const { board } of PAGE_TYPES.filter(
    (one) => one.board !== "occasions-index",
  )) {
    it(`${board}: one row, with what we took, what we dropped and why`, () => {
      const mine = rows.filter((line) =>
        line.startsWith(`| \`wireframes/${board}-*.dc.html\` |`),
      );
      expect(mine).toHaveLength(1);
      const cells = (mine[0] ?? "").split(" | ");
      expect(cells.length).toBeGreaterThanOrEqual(5);
      for (const cell of cells.slice(2)) expect(cell.trim()).not.toBe("");
    });
  }
});

describe("T-28 / AC-27: the six component drawings are on the sheet and on the barrel", () => {
  const sheet = visibleText(read(resolve(DESIGN, "system/components.dc.html")));
  const shopDesktop = visibleText(
    read(resolve(DESIGN, boardFile("country-shop", "desktop"))),
  );

  it("exports the six components from src/modules/ui", () => {
    for (const component of [
      ui.ProductCard,
      ui.ListingGrid,
      ui.ListingToolbar,
      ui.Pagination,
      ui.ListingEmpty,
      ui.FromPriceChip,
    ]) {
      expect(typeof component).toBe("function");
    }
  });

  it("product card: the inclusive wording and the example label, as the catalogue words them", () => {
    expect(sheet).toContain(t("catalog.price.inclusive"));
    expect(sheet).toContain(t("media.provenance.aiExample"));
  });

  it("listing grid: the count line over the grid is the toolbar summary's own words", () => {
    expect(sheet).toContain(
      t("shop.toolbar.summary", { count: 84, page: 1, pageCount: 7 }),
    );
  });

  it("listing toolbar: the label, the three orders and the button", () => {
    expect(
      foundInOrder(sheet, [
        t("shop.toolbar.sortLabel"),
        t("shop.sort.default"),
        t("shop.sort.priceAsc"),
        t("shop.sort.priceDesc"),
        t("shop.toolbar.submit"),
      ]),
    ).toEqual([
      "Sort by",
      "Our order",
      "Price: low to high",
      "Price: high to low",
      "Sort",
    ]);
  });

  it("pagination: previous, then next", () => {
    expect(
      foundInOrder(sheet, [
        t("shop.pagination.previous"),
        t("shop.pagination.next"),
      ]),
    ).toEqual(["Previous", "Next"]);
  });

  it("from-price chip: the tile's price inside catalog.price.from", () => {
    expect(sheet).toContain(t("catalog.price.from", { price: "€35.90" }));
  });

  it("listing empty: drawn on the country shop artboard, in the catalogue's words", () => {
    expect(shopDesktop).toContain(
      t("shop.empty.heading", { country: "Poland" }),
    );
    expect(shopDesktop).toContain(
      t("shop.empty.corridorLink", { country: "Poland" }),
    );
    expect(shopDesktop).toContain(t("shop.empty.destinationsLink"));
  });
});

describe("T-28 / AC-27: each shipped page matches its artboards' block order and copy", () => {
  for (const page of PAGE_TYPES) {
    const pageText = visibleText(page.html);
    const order = page.blockOrder.map((key) => t(key));

    it(`${page.board}: the page shows its blocks in the order listed`, () => {
      expect(foundInOrder(pageText, order)).toEqual(order);
    });

    for (const width of WIDTHS) {
      const file = boardFile(page.board, width);
      const boardText = visibleText(read(resolve(DESIGN, file)));

      it(`${file}: draws the same blocks in the same order`, () => {
        expect(foundInOrder(boardText, order)).toEqual(order);
      });

      it(`${file}: draws the page's copy word for word`, () => {
        for (const key of page.copy) {
          const value = t(key);
          expect(pageText, `the page renders ${key}`).toContain(value);
          expect(boardText, `${file} draws ${key}`).toContain(value);
        }
      });
    }
  }
});
