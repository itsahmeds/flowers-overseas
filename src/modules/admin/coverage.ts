/**
 * Coverage in the admin (spec 004 §14 A-founder-2026-10-24a item 12, AC-113, AC-86's admin clause;
 * spec 012b §14 A-founder-2026-10-24a pointer; TASK-396).
 *
 * The product × country matrix of `/admin/coverage`: rows are the core range in rank order, then
 * every other active product by name; columns are the shop countries (in the shop's order), then
 * every other country with an active florist. A cell is the number of **active** florists linked
 * to the product (`can_fulfil`) with coverage in the country: a `demo`, `paused` or `onboarding`
 * florist does not count. A core cell under `CORE_MIN_FLORISTS` carries a warning; a core cell at
 * 0 in a shop country says the product is hidden from country-less pages. Which core products the
 * country-less pages show is asked of the shop's own `coreRange()`, so the two cannot disagree.
 *
 * The confirmed waitlist counts per country sit on the same page: counts only, never an address.
 *
 * The same florist count feeds the go-live preflight's "Core range in {country}" item
 * (`coreFloristsIn`, read by `./countries.ts`). Read-only: nothing here writes.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { CORE_MIN_FLORISTS } from "@/config/commerce";
import type { DbActor, DbTransaction } from "@/lib/db";
import { coreRange, shopCountries } from "@/modules/catalog";
import type { CoreFlorists } from "@/modules/geo";

import { type AdminRunner, adminRunner } from "./users";

/** The audit action of the page's read (no trigger records a read). */
export const COVERAGE_READ_ACTION = "coverage.read";

/* -------------------------------------------------------------------------- */
/* The matrix: pure                                                           */
/* -------------------------------------------------------------------------- */

/** One active product as the matrix reads it. */
export interface CoverageProduct {
  readonly sku: string;
  readonly name: string;
  /** `product.core_rank`: null is "not core". */
  readonly coreRank: number | null;
}

/** Everything the matrix is built from. */
export interface CoverageFacts {
  readonly products: readonly CoverageProduct[];
  /** The shop set, in the shop's order. */
  readonly shopCountries: readonly string[];
  /** Active florists with coverage, per country (countries with none are absent). */
  readonly floristsByCountry: ReadonlyMap<string, number>;
  /** Active linked florists per product and country, keyed by `cellKey`. */
  readonly cellFlorists: ReadonlyMap<string, number>;
  /** The SKUs `coreRange()` shows before a country is chosen. */
  readonly shownBeforeChoice: ReadonlySet<string>;
  /** Confirmed, still subscribed waitlist sign-ups per country. */
  readonly waitlist: ReadonlyMap<string, number>;
}

/** The key of one cell in `CoverageFacts.cellFlorists`. */
export function cellKey(sku: string, iso2: string): string {
  return `${sku}|${iso2}`;
}

/** A core cell's warning: none, under `CORE_MIN_FLORISTS`, or hidden from country-less pages. */
export type CoverageWarning = "none" | "underMin" | "hidden";

/** The warning of one cell. Only a core cell is warned; only a shop country hides a product. */
export function cellWarning(
  florists: number,
  core: boolean,
  shopCountry: boolean,
): CoverageWarning {
  if (!core || florists >= CORE_MIN_FLORISTS) return "none";
  return florists === 0 && shopCountry ? "hidden" : "underMin";
}

export interface CoverageColumn {
  readonly iso2: string;
  readonly shop: boolean;
  readonly florists: number;
  readonly waitlist: number;
}

export interface CoverageCell {
  readonly iso2: string;
  readonly florists: number;
  readonly warning: CoverageWarning;
}

export interface CoverageRow {
  readonly sku: string;
  readonly name: string;
  readonly coreRank: number | null;
  /** A core product that `coreRange()` shows before a country is chosen. */
  readonly shownBeforeChoice: boolean;
  readonly cells: readonly CoverageCell[];
  /** Columns where no florist makes it. */
  readonly countriesWithout: number;
}

export interface CoverageMatrix {
  readonly columns: readonly CoverageColumn[];
  readonly rows: readonly CoverageRow[];
  /** Waitlist counts of countries that are not columns, by code. */
  readonly waitlistElsewhere: readonly { iso2: string; count: number }[];
}

/** The columns: the shop set in its order, then every other florist country by code. */
function columnsOf(facts: CoverageFacts): CoverageColumn[] {
  const shop = new Set(facts.shopCountries);
  const others = [...facts.floristsByCountry.keys()]
    .filter((iso2) => !shop.has(iso2))
    .sort();
  return [...facts.shopCountries, ...others].map((iso2) => ({
    iso2,
    shop: shop.has(iso2),
    florists: facts.floristsByCountry.get(iso2) ?? 0,
    waitlist: facts.waitlist.get(iso2) ?? 0,
  }));
}

/** The rows' order: core by rank, then every other product by name, then SKU. */
function rowOrder(left: CoverageProduct, right: CoverageProduct): number {
  if (left.coreRank !== null && right.coreRank !== null) {
    return left.coreRank - right.coreRank;
  }
  if (left.coreRank !== null) return -1;
  if (right.coreRank !== null) return 1;
  return (
    left.name.localeCompare(right.name, "en") ||
    left.sku.localeCompare(right.sku, "en")
  );
}

export function coverageMatrix(facts: CoverageFacts): CoverageMatrix {
  const columns = columnsOf(facts);
  const rows = [...facts.products].sort(rowOrder).map((product) => {
    const core = product.coreRank !== null;
    const cells = columns.map((column) => {
      const florists =
        facts.cellFlorists.get(cellKey(product.sku, column.iso2)) ?? 0;
      return {
        iso2: column.iso2,
        florists,
        warning: cellWarning(florists, core, column.shop),
      };
    });
    return {
      sku: product.sku,
      name: product.name,
      coreRank: product.coreRank,
      shownBeforeChoice: core && facts.shownBeforeChoice.has(product.sku),
      cells,
      countriesWithout: cells.filter((cell) => cell.florists === 0).length,
    };
  });
  const columnCodes = new Set(columns.map((column) => column.iso2));
  const waitlistElsewhere = [...facts.waitlist]
    .filter(([iso2, count]) => !columnCodes.has(iso2) && count > 0)
    .map(([iso2, count]) => ({ iso2, count }))
    .sort((left, right) => left.iso2.localeCompare(right.iso2, "en"));
  return { columns, rows, waitlistElsewhere };
}

/** The page's four views (the board's "Show" filter). */
export const coverageViews = [
  "all",
  "core",
  "coreMissingOne",
  "thinCountries",
] as const;
export type CoverageView = (typeof coverageViews)[number];

export const CoverageViewSchema = z.enum(coverageViews).catch("all");

/**
 * One view of the matrix: every row; the core rows; the core rows missing in exactly one column;
 * or every row against only the countries with fewer than `CORE_MIN_FLORISTS` florists.
 */
export function coverageViewOf(
  matrix: CoverageMatrix,
  view: CoverageView,
): CoverageMatrix {
  switch (view) {
    case "all":
      return matrix;
    case "core":
      return {
        ...matrix,
        rows: matrix.rows.filter((row) => row.coreRank !== null),
      };
    case "coreMissingOne":
      return {
        ...matrix,
        rows: matrix.rows.filter(
          (row) => row.coreRank !== null && row.countriesWithout === 1,
        ),
      };
    case "thinCountries": {
      const thin = new Set(
        matrix.columns
          .filter((column) => column.florists < CORE_MIN_FLORISTS)
          .map((column) => column.iso2),
      );
      return {
        ...matrix,
        columns: matrix.columns.filter((column) => thin.has(column.iso2)),
        rows: matrix.rows.map((row) => ({
          ...row,
          cells: row.cells.filter((cell) => thin.has(cell.iso2)),
        })),
      };
    }
  }
}

/** The core products, in rank order. */
export function coreProductsOf(
  products: readonly CoverageProduct[],
): CoverageProduct[] {
  return products
    .filter((product) => product.coreRank !== null)
    .sort((left, right) => (left.coreRank ?? 0) - (right.coreRank ?? 0));
}

/** Each core product (in the order given) with its florist count in `iso2` (0 where none). */
export function coreFloristsIn(
  core: readonly CoverageProduct[],
  cellFlorists: ReadonlyMap<string, number>,
  iso2: string,
): readonly CoreFlorists[] {
  return core.map((product) => ({
    sku: product.sku,
    name: product.name,
    florists: cellFlorists.get(cellKey(product.sku, iso2)) ?? 0,
  }));
}

/* -------------------------------------------------------------------------- */
/* The reads                                                                  */
/* -------------------------------------------------------------------------- */

const Iso2Schema = z.string().regex(/^[A-Z]{2}$/u);

const ProductRowSchema = z.object({
  sku: z.string(),
  name: z.string().nullable(),
  core_rank: z.coerce.number().int().nullable(),
});

const CellRowSchema = z.object({
  sku: z.string(),
  iso2: Iso2Schema,
  florists: z.coerce.number().int().min(0),
});

const CountRowSchema = z.object({
  iso2: Iso2Schema,
  count: z.coerce.number().int().min(0),
});

/** Where an active florist's coverage lies: its zones' and cities' countries. */
const ACTIVE_COVERAGE = sql`
  public.fulfillment_partner fp
  JOIN public.partner_coverage pc ON pc.partner_id = fp.id
  LEFT JOIN public.postcode_zone z ON z.id = pc.postcode_zone_id
  JOIN public.city ci ON ci.id = coalesce(pc.city_id, z.city_id)
  JOIN public.country c ON c.id = ci.country_id`;

/** Active products: SKU, `en` name, core rank. */
export async function readActiveProducts(
  db: DbTransaction,
): Promise<readonly CoverageProduct[]> {
  const rows = await db.execute(sql`
    SELECT p.sku, t.name, p.core_rank
      FROM public.product p
      LEFT JOIN public.product_translation t
        ON t.product_id = p.id AND t.locale_code = 'en'
     WHERE p.status = 'active'`);
  return rows.map((row) => {
    const parsed = ProductRowSchema.parse(row);
    return {
      sku: parsed.sku,
      name: parsed.name ?? parsed.sku,
      coreRank: parsed.core_rank,
    };
  });
}

/** Active linked florists per active product and country, keyed by `cellKey`. */
export async function readCellFlorists(
  db: DbTransaction,
  iso2?: string,
): Promise<ReadonlyMap<string, number>> {
  const where = iso2 === undefined ? sql`` : sql` AND c.iso2 = ${iso2}`;
  const rows = await db.execute(sql`
    SELECT p.sku, c.iso2, count(DISTINCT fp.id) AS florists
      FROM public.partner_catalog_mapping m
      JOIN public.product p ON p.id = m.product_id AND p.status = 'active'
      JOIN ${ACTIVE_COVERAGE} ON fp.id = m.partner_id
     WHERE m.can_fulfil AND fp.status = 'active'${where}
     GROUP BY p.sku, c.iso2`);
  return new Map(
    rows.map((row) => {
      const parsed = CellRowSchema.parse(row);
      return [cellKey(parsed.sku, parsed.iso2), parsed.florists] as const;
    }),
  );
}

async function readFloristsByCountry(
  db: DbTransaction,
): Promise<ReadonlyMap<string, number>> {
  const rows = await db.execute(sql`
    SELECT c.iso2, count(DISTINCT fp.id) AS count
      FROM ${ACTIVE_COVERAGE}
     WHERE fp.status = 'active'
     GROUP BY c.iso2`);
  return countMap(rows);
}

/** Confirmed, still subscribed sign-ups per country: counts only, no address is selected. */
async function readWaitlistCounts(
  db: DbTransaction,
): Promise<ReadonlyMap<string, number>> {
  const rows = await db.execute(sql`
    SELECT country_iso2 AS iso2, count(*) AS count
      FROM public.waitlist_signup
     WHERE confirmed_at IS NOT NULL AND unsubscribed_at IS NULL
     GROUP BY country_iso2`);
  return countMap(rows);
}

function countMap(rows: readonly unknown[]): ReadonlyMap<string, number> {
  return new Map(
    rows.map((row) => {
      const parsed = CountRowSchema.parse(row);
      return [parsed.iso2, parsed.count] as const;
    }),
  );
}

/** The shop's two answers the matrix reads; parameters so a test can set them. */
export interface CoverageSources {
  readonly shopCountries: () => Promise<readonly string[]>;
  readonly shownBeforeChoice: () => Promise<readonly string[]>;
}

export const defaultCoverageSources: CoverageSources = {
  shopCountries: () => shopCountries("en"),
  shownBeforeChoice: async () =>
    (await coreRange("en")).map((entry) => entry.sku),
};

/** `/admin/coverage`'s matrix. */
export async function coverageView(
  actor: DbActor,
  run: AdminRunner = adminRunner,
  sources: CoverageSources = defaultCoverageSources,
): Promise<CoverageMatrix> {
  const [shop, shown] = await Promise.all([
    sources.shopCountries(),
    sources.shownBeforeChoice(),
  ]);
  return run({ ...actor, action: COVERAGE_READ_ACTION }, async (db) =>
    coverageMatrix({
      products: await readActiveProducts(db),
      shopCountries: shop,
      floristsByCountry: await readFloristsByCountry(db),
      cellFlorists: await readCellFlorists(db),
      shownBeforeChoice: new Set(shown),
      waitlist: await readWaitlistCounts(db),
    }),
  );
}
