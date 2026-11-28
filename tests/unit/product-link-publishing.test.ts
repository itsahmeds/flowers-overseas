/**
 * The `product` link id is the one switch for every product card's link (spec 009 **AC-20**,
 * spec 008 AC-12 / §13 Q8; TASK-131).
 *
 * Published, a card carries the `href` of its own product page in the existence set; withdrawn,
 * the same card carries none and renders as a tile, so the flip changes the element and nothing
 * else (`ProductCard` decides `<a>` or `<article>` from `href` alone). Asked of the two card
 * builders that do not take the flag from a route: the mega menu's featured card and the
 * remembered-country prices document. The listing routes pass `isPublished("product")` in.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

const flag = { productPublished: true };

vi.mock("../../src/config/site-links.ts", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/config/site-links.ts")>();
  return {
    ...actual,
    isPublished: (id: Parameters<typeof actual.isPublished>[0]) =>
      id === actual.PRODUCT_LINK_ID
        ? flag.productPublished
        : actual.isPublished(id),
  };
});

const { PRODUCT_LINK_ID, isPublished } =
  await import("../../src/config/site-links.ts");
const { listProductPages, megaMenuModel, rememberedPricesView } =
  await import("../../src/modules/catalog/index.ts");
// The committed inputs, passed explicitly so each case builds its own model rather than reading
// the per-day memo (`catalog-mega-menu.test.ts` reads them the same way).
const { committedMegaMenuData } =
  await import("../../src/modules/catalog/mega-menu.ts");

const NOW = new Date("2026-10-25T09:00:00Z");

afterEach(() => {
  flag.productPublished = true;
});

/** Poland's product pages in `en`, by SKU: the existence set a card's `href` must land in. */
async function polishPages(): Promise<ReadonlyMap<string, string>> {
  return new Map(
    (await listProductPages("en"))
      .filter((page) => page.countryIso === "PL")
      .map((page) => [page.sku, page.path]),
  );
}

describe("the product link id is published (AC-20)", () => {
  it("is published in the registry, not only in this test's mock", async () => {
    const actual = await vi.importActual<
      typeof import("../../src/config/site-links.ts")
    >("../../src/config/site-links.ts");
    expect(actual.isPublished(actual.PRODUCT_LINK_ID)).toBe(true);
  });
});

describe("remembered-country prices: every card links its own product page (AC-20)", () => {
  it("published: each card's href is that product's page in the existence set", async () => {
    const pages = await polishPages();
    const view = await rememberedPricesView("en", "pl", NOW);
    expect(view?.cards.length).toBeGreaterThan(0);
    for (const card of view?.cards ?? []) {
      expect(card.href, card.productId).toBe(pages.get(card.productId));
    }
  });

  it("withdrawn: no card carries an href", async () => {
    flag.productPublished = false;
    expect(isPublished(PRODUCT_LINK_ID)).toBe(false);
    const view = await rememberedPricesView("en", "pl", NOW);
    expect(view?.cards.length).toBeGreaterThan(0);
    expect(view?.cards.filter((card) => card.href !== undefined)).toEqual([]);
  });
});

describe("the mega menu's featured card in a destination (AC-20)", () => {
  async function featured() {
    const model = await megaMenuModel("en", "PL", {
      now: NOW,
      data: committedMegaMenuData,
    });
    return model.panels.flatMap((panel) =>
      panel.featured === null ? [] : [panel.featured],
    );
  }

  it("published: every featured card links its own product page", async () => {
    const pages = await polishPages();
    const cards = await featured();
    expect(cards.length).toBeGreaterThan(0);
    for (const entry of cards) {
      expect(entry.href, entry.card.productId).toBe(
        pages.get(entry.card.productId),
      );
    }
  });

  it("withdrawn: no featured card is drawn, because it would have nowhere to go", async () => {
    flag.productPublished = false;
    expect(await featured()).toEqual([]);
  });
});
