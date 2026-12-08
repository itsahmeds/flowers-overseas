/**
 * `productView()` is the **only** input to the page, the JSON-LD builders and the sitemap row
 * (spec 009 §5.2, **T-32**; covers AC-18/AC-19's single-source clause; TASK-125).
 *
 * Two halves, and both can fail:
 *
 *  1. **A fake provider moves every consumer together.** The price provider is swapped for one
 *     that charges 100 zł more for Amber Hour's 15 stems in Poland. Every value a consumer reads —
 *     the summary total and the tier row the page prints, and the `Offer.price` spec 005's
 *     `offerProjection()` derives from the view's own projection for the JSON-LD (TASK-130) — moves
 *     by exactly that amount, and nothing else moves. A consumer holding its own copy of the price
 *     would stay at 239 zł and fail here.
 *  2. **No second derivation exists in `src/`.** The derivations only `productView()` may make —
 *     the price projection, the date surcharges, the delivery grid, the PDP's indexability
 *     verdict, the totals table and the tier ladder — are called from `catalog/product.ts` (and,
 *     for the projection, from the listings' `catalog/listing.ts`) and from nowhere else. The PDP route (TASK-127), the schema builder (TASK-130) and the products
 *     sitemap (TASK-131) are not written yet; the day one of them computes a chip, a grid or a
 *     verdict of its own instead of reading the view, this goes red and names the file.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

/** Added to one retail row by the fake provider; 0 is the committed dataset. */
let bumpMinor = 0;

vi.mock("../../src/modules/catalog/providers.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../../src/modules/catalog/providers.ts")
  >("../../src/modules/catalog/providers.ts");
  return {
    ...actual,
    catalogProviders: () => {
      const real = actual.catalogProviders();
      return {
        ...real,
        price: {
          ...real.price,
          countryPrices: async () =>
            (await real.price.countryPrices()).map((row) =>
              row.sku === "FO-BQ-001" &&
              row.countryIso2 === "PL" &&
              row.tierKey === "stems_15" &&
              row.surchargeKind === null &&
              row.activeTo === null
                ? { ...row, retailMinor: row.retailMinor + bumpMinor }
                : row,
            ),
        },
      };
    },
  };
});

const { productView } = await import("../../src/modules/catalog/product.ts");
const { offerProjection } =
  await import("../../src/modules/catalog/pricing/project.ts");
const { productJsonLd } =
  await import("../../src/modules/catalog/productSchema.ts");

/**
 * The view with the gate open (TASK-130): a florist, a live picker, an indexable page. The builder
 * reads only the view, so opening the gate on the view is opening it for the builder; the price,
 * the tiers and the cutoff it reads are the view's own.
 */
function gateOpen(view: NonNullable<Awaited<ReturnType<typeof productView>>>) {
  return {
    ...view,
    country: { ...view.country, state: "live" as const },
    delivery: { ...view.delivery, state: "live" as const },
    indexability: { ...view.indexability, indexable: true },
  };
}

/** The `Offer.price` of the PDP's own JSON-LD, as the route builds it (spec 009 AC-18, T-32). */
function servedOfferPrice(
  view: NonNullable<Awaited<ReturnType<typeof productView>>>,
): unknown {
  const product = productJsonLd(gateOpen(view), (key) => key, {
    baseUrl: "https://flowersoverseas.com",
  }).find((node) => node?.["@type"] === "Product");
  return (product?.["offers"] as Record<string, unknown> | undefined)?.[
    "price"
  ];
}

afterEach(() => {
  bumpMinor = 0;
});

const NOW = new Date("2026-09-09T07:00:00Z");

/** What each consumer reads from the view — and only from the view. */
async function consumers() {
  const view = await productView(
    { locale: "pl", countryIso: "PL", sku: "FO-BQ-001" },
    { parameterised: false, now: NOW },
  );
  if (view === undefined) throw new Error("no view");
  return {
    pageSummary: view.price.displayPrice.amountMinor,
    pageTierRow: view.tiers.find((tier) => tier.tierKey === "stems_15")?.price
      .amountMinor,
    pageOtherTier: view.tiers.find((tier) => tier.tierKey === "stems_11")?.price
      .amountMinor,
    jsonLdOfferPrice: offerProjection(view.price)?.price,
    jsonLdServedOfferPrice: servedOfferPrice(view),
    sitemapRow: {
      loc: view.path,
      indexable: view.indexability.indexable,
    },
  };
}

describe("a fake provider moves every consumer together (T-32)", () => {
  it("reads the committed price through every consumer", async () => {
    await expect(consumers()).resolves.toEqual({
      pageSummary: 23_900,
      pageTierRow: 23_900,
      pageOtherTier: 19_900,
      jsonLdOfferPrice: "239.00",
      jsonLdServedOfferPrice: "239.00",
      sitemapRow: { loc: "/pl/polska/produkt/amber-hour", indexable: false },
    });
  });

  it("moves the page's summary, its tier row and the Offer by exactly the provider's change", async () => {
    bumpMinor = 10_000;
    await expect(consumers()).resolves.toEqual({
      pageSummary: 33_900,
      pageTierRow: 33_900,
      // The other tiers are other rows: a consumer that moved them would be computing, not reading.
      pageOtherTier: 19_900,
      jsonLdOfferPrice: "339.00",
      jsonLdServedOfferPrice: "339.00",
      sitemapRow: { loc: "/pl/polska/produkt/amber-hour", indexable: false },
    });
  });
});

/* -------------------------------------------------------------------------- */
/* No second derivation (the structural half).                                */
/* -------------------------------------------------------------------------- */

const repoRoot = new URL("../../", import.meta.url).pathname;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.(?:ts|tsx)$/.test(name)) out.push(path);
  }
  return out;
}

/** Code with comments removed: prose may name a function, only code may call it. */
function codeOf(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

/**
 * Files under `src/` that **call** `name(…)` — a definition (`function name(`) is not a call. A
 * namespace call (`geo.deliveryWindow(`) counts; an aliased import (`import { deliveryWindow as
 * grid }`) does not, and is left to review — modules here import named symbols from barrels
 * (`/review 101`, hole 6).
 */
function callersOf(name: string, files: readonly string[]): string[] {
  const call = new RegExp(`(?<![\\w$])${name}\\s*\\(`, "g");
  const definition = new RegExp(`function\\s+${name}\\s*\\(`, "g");
  return files
    .filter((file) => {
      const code = codeOf(file);
      const calls = code.match(call)?.length ?? 0;
      const definitions = code.match(definition)?.length ?? 0;
      return calls > definitions;
    })
    .map((file) => relative(repoRoot, file))
    .sort();
}

/**
 * The derivations `productView()` owns, and the only files allowed to call each. The definitions'
 * own files appear where the function calls itself or a sibling does (none today).
 */
const OWNED: Readonly<Record<string, readonly string[]>> = {
  // The listings price their own cards (spec 008); every PDP figure is the view's. The TASK-127
  // route calling it to print a price of its own goes red here, naming the route file.
  // The checkout signs the same projection into its quote (spec 010 §2 "Money", TASK-203): it
  // prices a draft, never a PDP figure.
  priceProjection: [
    "src/modules/catalog/listing.ts",
    // A monthly-flowers plan prices its bouquet through the same projection (spec 049; TASK-481).
    "src/modules/catalog/pricing/plan.ts",
    "src/modules/catalog/product.ts",
    "src/modules/checkout/pricing.ts",
    // The florist inbox's demo order (TASK-214) prices its bouquet through the same provider;
    // listed by TASK-522.
    "src/modules/orders/demo/place-demo-order.ts",
  ],
  dateSurcharges: [
    // A plan's dates avoid surcharge days (spec 049 §2 "Dates and cutoffs"; TASK-481), read in
    // the catalogue since TASK-482.
    "src/modules/catalog/plan-dates.ts",
    // Its own file: `dateSurchargeLabelKey` names a checkout line's fee by its date (TASK-540).
    "src/modules/catalog/pricing/resolve.ts",
    // The fee no selectable date avoids, for a "from" figure (spec 024 AC-10; TASK-497).
    "src/modules/catalog/pricing/unavoidable.ts",
    "src/modules/catalog/product.ts",
  ],
  deliveryWindow: [
    // A product card's countdown slots (spec 004 item 10; TASK-393), not a PDP figure.
    "src/modules/catalog/listing.ts",
    // The dates a "from" figure is priced over (spec 024 AC-10; TASK-497).
    "src/modules/catalog/pricing/unavoidable.ts",
    "src/modules/catalog/product.ts",
  ],
  productPageIndexability: ["src/modules/catalog/product.ts"],
  productDescriptor: ["src/modules/catalog/product.ts"],
  dateTotals: [],
  tierOptions: [],
};

describe("no file in `src/` derives what the view already carries (T-32)", () => {
  const files = sourceFiles(join(repoRoot, "src"));

  it("walks the real tree (a scan over nothing proves nothing)", () => {
    expect(files).toContain(join(repoRoot, "src/modules/catalog/product.ts"));
    expect(files.length).toBeGreaterThan(200);
  });

  it("finds a call it is looking for — the scanner bites", () => {
    // `priceProjection(` has callers outside the PDP (listings), so it is the positive control.
    expect(callersOf("priceProjection", files)).toContain(
      "src/modules/catalog/listing.ts",
    );
    expect(callersOf("priceProjection", files)).toContain(
      "src/modules/catalog/product.ts",
    );
  });

  for (const [name, allowed] of Object.entries(OWNED)) {
    it(`\`${name}(\` is called from ${allowed.length === 0 ? "no file but its definition" : allowed.join(", ")}`, () => {
      expect(callersOf(name, files)).toEqual([...allowed]);
    });
  }
});
