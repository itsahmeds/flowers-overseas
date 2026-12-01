/**
 * The supply picture, pure (spec 030b §14.2 B, §14.4; AC-45 to AC-50; TASK-443): which florist
 * makes which bouquet size, where it can be sold, and what is wrong with a row.
 *
 * Facts in (read by `queries.ts` in a fixed number of statements), figures out. Saleability is
 * spec 012b's rule (`saleable_offer`): an `active` florist (never `demo`) with a mapping that can
 * fulfil the size and coverage in the country, plus an open price there. Money figures come only
 * from `mappingMarginRow`, so the Products and prices tab, the Made by tab and the matrix show the
 * same numbers; without `money` no figure and no money flag is computed at all.
 *
 * Integers only: amounts in minor units beside an ISO currency, shares and thresholds in basis
 * points, rates in parts per million.
 */
import { isCurrencyCode } from "@/config/currencies";
import type { DatedRates } from "@/modules/catalog";
import type { PartnerStatus } from "@/modules/partners";

import { exponentOf, toReporting } from "../finance/margin";
import {
  type MappingMarginFigures,
  mappingMarginRow,
} from "../finance/mapping-margin";

/** The row flags, in display order; the last two need `finance.view`. */
export const SUPPLY_FLAGS = [
  "no_active_florist",
  "single_florist",
  "unpriced",
  "payout_share_high",
  "price_spread",
] as const;
export type SupplyFlag = (typeof SUPPLY_FLAGS)[number];
export const MONEY_FLAGS: readonly SupplyFlag[] = [
  "payout_share_high",
  "price_spread",
];

/** Why a mapping does not sell in a country, in the order they are checked. */
export const SALE_REASONS = [
  "demo",
  "not_active",
  "cannot_make",
  "no_coverage",
  "no_price",
] as const;
export type SaleReason = (typeof SALE_REASONS)[number];

export const PRODUCT_STATUSES = ["draft", "active", "retired"] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

/** One product size. `tierKey` is `""` for a product without sizes. */
export interface SupplyProduct {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly status: ProductStatus;
  readonly originPartnerId: string | null;
  /** The origin row's `updated_at` (ISO), the version `setProductOrigin` compares. */
  readonly originUpdatedAt: string | null;
  readonly tiers: readonly {
    readonly tierKey: string;
    readonly sort: number;
    /** The product's default size (`product_tier.is_default`); a product without sizes: true. */
    readonly isDefault?: boolean | undefined;
  }[];
}

export interface SupplyPartner {
  readonly id: string;
  readonly code: string;
  readonly status: PartnerStatus;
  readonly cityLabel: string;
}

/** A mapping expanded to one size (a null-tier mapping lists every size, as `saleable_offer`). */
export interface SupplyMapping {
  readonly partnerId: string;
  readonly productId: string;
  readonly tierKey: string;
  readonly canFulfil: boolean;
  readonly payoutMinor: number;
  readonly currency: string;
}

/** The open `country_price` of (product, size, country), VAT and delivery included. */
export interface SupplyPrice {
  readonly productId: string;
  readonly tierKey: string;
  readonly iso2: string;
  readonly grossMinor: number;
  readonly currency: string;
  readonly vatRateBp: number;
}

/** A florist's coverage in one country: the number of cities or zones and up to three names. */
export interface SupplyCoverage {
  readonly partnerId: string;
  readonly iso2: string;
  readonly areas: number;
  readonly names: readonly string[];
}

export interface SupplyFacts {
  readonly products: readonly SupplyProduct[];
  readonly partners: readonly SupplyPartner[];
  readonly mappings: readonly SupplyMapping[];
  readonly prices: readonly SupplyPrice[];
  readonly coverage: readonly SupplyCoverage[];
  readonly rates: DatedRates;
}

export interface SupplyOptions {
  /** `finance.view`: figures and the money flags. */
  readonly money: boolean;
  readonly priceSpreadBp: number;
}

/** One mapping in one country. `figures` only with `money` and an open price. */
export interface SupplyCell {
  readonly mapping: SupplyMapping;
  readonly partner: SupplyPartner;
  readonly reason: SaleReason | null;
  readonly figures: MappingMarginFigures | null;
  readonly flags: readonly SupplyFlag[];
}

/** One (product, size) in one country. */
export interface SupplyRow {
  readonly product: SupplyProduct;
  readonly tierKey: string;
  readonly tierSort: number;
  readonly iso2: string;
  readonly price: SupplyPrice | null;
  readonly cells: readonly SupplyCell[];
  readonly flags: readonly SupplyFlag[];
}

const key = (...parts: readonly string[]): string => parts.join("\u0000");

/** The facts indexed for lookups by (product, size, country) and (florist, country). */
export interface SupplyIndex {
  readonly facts: SupplyFacts;
  readonly partner: ReadonlyMap<string, SupplyPartner>;
  readonly price: ReadonlyMap<string, SupplyPrice>;
  readonly coverage: ReadonlyMap<string, SupplyCoverage>;
  readonly mappingsOf: ReadonlyMap<string, readonly SupplyMapping[]>;
}

export function indexFacts(facts: SupplyFacts): SupplyIndex {
  const mappingsOf = new Map<string, SupplyMapping[]>();
  for (const mapping of facts.mappings) {
    const id = key(mapping.productId, mapping.tierKey);
    mappingsOf.set(id, [...(mappingsOf.get(id) ?? []), mapping]);
  }
  return {
    facts,
    partner: new Map(facts.partners.map((p) => [p.id, p])),
    price: new Map(
      facts.prices.map((p) => [key(p.productId, p.tierKey, p.iso2), p]),
    ),
    coverage: new Map(facts.coverage.map((c) => [key(c.partnerId, c.iso2), c])),
    mappingsOf,
  };
}

export function priceOf(
  index: SupplyIndex,
  productId: string,
  tierKey: string,
  iso2: string,
): SupplyPrice | null {
  return index.price.get(key(productId, tierKey, iso2)) ?? null;
}

export function coverageOf(
  index: SupplyIndex,
  partnerId: string,
  iso2: string,
): SupplyCoverage | null {
  return index.coverage.get(key(partnerId, iso2)) ?? null;
}

/** `null` when the mapping sells in the country, else the first reason it does not. */
export function saleReason(
  partner: SupplyPartner,
  mapping: SupplyMapping,
  covered: boolean,
  priced: boolean,
): SaleReason | null {
  if (partner.status === "demo") return "demo";
  if (partner.status !== "active") return "not_active";
  if (!mapping.canFulfil) return "cannot_make";
  if (!covered) return "no_coverage";
  if (!priced) return "no_price";
  return null;
}

/** A payout in EUR minor units at the newest ECB rate; `null` without a rate. */
function payoutInEur(cell: SupplyCell, rates: DatedRates): bigint | null {
  const { payoutMinor, currency } = cell.mapping;
  if (!isCurrencyCode(currency)) return null;
  const ppm = currency === rates.base ? 1_000_000 : rates.ratePpm[currency];
  if (ppm === undefined) return null;
  return toReporting(
    BigInt(payoutMinor),
    exponentOf(currency),
    exponentOf(rates.base),
    BigInt(ppm),
  );
}

/**
 * The comparable payout of each saleable cell: the payout itself when every saleable cell is in
 * one currency, else its EUR value (`toReporting`, newest ECB rate).
 */
function comparablePayouts(
  saleable: readonly SupplyCell[],
  rates: DatedRates,
): ReadonlyMap<SupplyCell, bigint> {
  const currencies = new Set(saleable.map((cell) => cell.mapping.currency));
  const out = new Map<SupplyCell, bigint>();
  for (const cell of saleable) {
    const value =
      currencies.size === 1
        ? BigInt(cell.mapping.payoutMinor)
        : payoutInEur(cell, rates);
    if (value !== null) out.set(cell, value);
  }
  return out;
}

/**
 * §14.4 `supplyFlags`: each cell's money flags and the row's flags. Integers only:
 * `price_spread` when `payout × 10 000 > lowest × (10 000 + priceSpreadBp)` among two or more
 * saleable florists; `payout_share_high` when the saleable mapping's share is above spec 012b's
 * warning constant, strictly (`MappingMarginFigures.shareHigh`).
 */
export function supplyFlags(
  cells: readonly Omit<SupplyCell, "flags">[],
  priced: boolean,
  options: SupplyOptions,
  rates: DatedRates,
): { cells: readonly SupplyCell[]; flags: readonly SupplyFlag[] } {
  const withFlags: SupplyCell[] = cells.map((cell) => ({ ...cell, flags: [] }));
  const saleable = withFlags.filter((cell) => cell.reason === null);
  const rowFlags = new Set<SupplyFlag>();
  if (priced && saleable.length === 0) rowFlags.add("no_active_florist");
  if (saleable.length === 1) rowFlags.add("single_florist");
  if (!priced && cells.length > 0) rowFlags.add("unpriced");
  if (!options.money) {
    return { cells: withFlags, flags: ordered(rowFlags) };
  }
  const spread = new Set<SupplyCell>();
  if (saleable.length >= 2) {
    const values = comparablePayouts(saleable, rates);
    const lowest = [...values.values()].reduce<bigint | null>(
      (min, value) => (min === null || value < min ? value : min),
      null,
    );
    for (const [cell, value] of values) {
      if (
        lowest !== null &&
        value * 10_000n > lowest * (10_000n + BigInt(options.priceSpreadBp))
      ) {
        spread.add(cell);
      }
    }
  }
  const flagged = withFlags.map((cell) => {
    const flags: SupplyFlag[] = [];
    if (cell.reason === null && cell.figures?.shareHigh === true) {
      flags.push("payout_share_high");
    }
    if (spread.has(cell)) flags.push("price_spread");
    for (const flag of flags) rowFlags.add(flag);
    return { ...cell, flags };
  });
  return { cells: flagged, flags: ordered(rowFlags) };
}

function ordered(flags: ReadonlySet<SupplyFlag>): SupplyFlag[] {
  return SUPPLY_FLAGS.filter((flag) => flags.has(flag));
}

/** One (product, size) in one country, over the given florists' mappings. */
export function supplyRow(
  index: SupplyIndex,
  product: SupplyProduct,
  tier: { readonly tierKey: string; readonly sort: number },
  iso2: string,
  options: SupplyOptions,
  include: (partner: SupplyPartner) => boolean = () => true,
): SupplyRow {
  const price = priceOf(index, product.id, tier.tierKey, iso2);
  const cells = (index.mappingsOf.get(key(product.id, tier.tierKey)) ?? [])
    .flatMap((mapping) => {
      const partner = index.partner.get(mapping.partnerId);
      if (partner === undefined || !include(partner)) return [];
      const covered = coverageOf(index, partner.id, iso2) !== null;
      return [
        {
          mapping,
          partner,
          reason: saleReason(partner, mapping, covered, price !== null),
          figures:
            options.money && price !== null && mapping.canFulfil
              ? mappingMarginRow(
                  {
                    partnerCode: partner.code,
                    payoutMinor: mapping.payoutMinor,
                    currency: mapping.currency,
                  },
                  price,
                  index.facts.rates,
                )
              : null,
        },
      ];
    })
    .sort((a, b) => compareText(a.partner.code, b.partner.code));
  const flagged = supplyFlags(
    cells,
    price !== null,
    options,
    index.facts.rates,
  );
  return {
    product,
    tierKey: tier.tierKey,
    tierSort: tier.sort,
    iso2,
    price,
    cells: flagged.cells,
    flags: flagged.flags,
  };
}

export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** SKU, then size sort. */
export function compareRows(
  a: Pick<SupplyRow, "product" | "tierSort">,
  b: Pick<SupplyRow, "product" | "tierSort">,
): number {
  return compareText(a.product.sku, b.product.sku) || a.tierSort - b.tierSort;
}

/* -------------------------------------------------------------------------- */
/* the matrix                                                                 */
/* -------------------------------------------------------------------------- */

export interface MatrixFilter {
  readonly country: string;
  readonly status: readonly ProductStatus[];
  readonly includeDemo: boolean;
  readonly flag?: SupplyFlag;
}

export interface SupplyMatrix {
  readonly country: string;
  readonly columns: readonly SupplyPartner[];
  /** The rows after the flag filter. */
  readonly rows: readonly SupplyRow[];
  /** Rows per flag, counted before the flag filter. */
  readonly counts: Readonly<Record<SupplyFlag, number>>;
}

/** A matrix column: covers the country, not offboarded, demo only with `includeDemo`. */
function isColumn(
  index: SupplyIndex,
  partner: SupplyPartner,
  filter: MatrixFilter,
): boolean {
  return (
    partner.status !== "offboarded" &&
    (filter.includeDemo || partner.status !== "demo") &&
    coverageOf(index, partner.id, filter.country) !== null
  );
}

/**
 * §14.2 B: rows are the (product, size) pairs of the chosen statuses with an open price in the
 * country or a mapping by a column florist; columns are the column florists by code.
 */
export function buildMatrix(
  facts: SupplyFacts,
  filter: MatrixFilter,
  options: SupplyOptions,
): SupplyMatrix {
  const index = indexFacts(facts);
  const columns = facts.partners
    .filter((partner) => isColumn(index, partner, filter))
    .sort((a, b) => compareText(a.code, b.code));
  const columnIds = new Set(columns.map((partner) => partner.id));
  const statuses = new Set(filter.status);
  const all = facts.products
    .filter((product) => statuses.has(product.status))
    .flatMap((product) =>
      product.tiers.map((tier) =>
        supplyRow(index, product, tier, filter.country, options, (partner) =>
          columnIds.has(partner.id),
        ),
      ),
    )
    .filter((row) => row.price !== null || row.cells.length > 0)
    .sort(compareRows);
  const counts = Object.fromEntries(
    SUPPLY_FLAGS.map((flag) => [
      flag,
      all.filter((row) => row.flags.includes(flag)).length,
    ]),
  ) as Record<SupplyFlag, number>;
  const { flag } = filter;
  return {
    country: filter.country,
    columns,
    rows:
      flag === undefined ? all : all.filter((row) => row.flags.includes(flag)),
    counts,
  };
}

/** Every country a (product, size) is priced in or a mapped florist covers, sorted. */
export function countriesOf(
  index: SupplyIndex,
  productId: string,
  tierKey: string,
): string[] {
  const countries = new Set<string>();
  for (const price of index.facts.prices) {
    if (price.productId === productId && price.tierKey === tierKey) {
      countries.add(price.iso2);
    }
  }
  for (const mapping of index.mappingsOf.get(key(productId, tierKey)) ?? []) {
    for (const cover of index.facts.coverage) {
      if (cover.partnerId === mapping.partnerId) countries.add(cover.iso2);
    }
  }
  return [...countries].sort(compareText);
}

/* -------------------------------------------------------------------------- */
/* one line per mapping (Made by, Products and prices, the CSV)               */
/* -------------------------------------------------------------------------- */

/** One mapping with its cell in every country the size is priced in or the florist covers. */
export interface MappingLine {
  readonly product: SupplyProduct;
  readonly tierKey: string;
  readonly tierSort: number;
  readonly partner: SupplyPartner;
  readonly mapping: SupplyMapping;
  /** `product_origin` names this florist. */
  readonly origin: boolean;
  readonly coverage: readonly SupplyCoverage[];
  readonly countries: readonly {
    readonly iso2: string;
    readonly price: SupplyPrice | null;
    readonly cell: SupplyCell;
    /** The row's flags and this cell's, in display order. */
    readonly flags: readonly SupplyFlag[];
  }[];
}

/** Every mapping `select` keeps, by SKU, size sort and florist code; flags over all florists. */
export function mappingLines(
  facts: SupplyFacts,
  options: SupplyOptions,
  select: (mapping: SupplyMapping, partner: SupplyPartner) => boolean,
): MappingLine[] {
  const index = indexFacts(facts);
  const lines: MappingLine[] = [];
  for (const product of facts.products) {
    for (const tier of product.tiers) {
      const mappings = index.mappingsOf.get(key(product.id, tier.tierKey));
      const rows = countriesOf(index, product.id, tier.tierKey).map((iso2) =>
        supplyRow(index, product, tier, iso2, options),
      );
      for (const mapping of mappings ?? []) {
        const partner = index.partner.get(mapping.partnerId);
        if (partner === undefined || !select(mapping, partner)) continue;
        lines.push({
          product,
          tierKey: tier.tierKey,
          tierSort: tier.sort,
          partner,
          mapping,
          origin: product.originPartnerId === partner.id,
          coverage: facts.coverage.filter((c) => c.partnerId === partner.id),
          countries: rows.flatMap((row) => {
            const cell = row.cells.find((c) => c.mapping === mapping);
            return cell === undefined
              ? []
              : [
                  {
                    iso2: row.iso2,
                    price: row.price,
                    cell,
                    flags: ordered(new Set([...row.flags, ...cell.flags])),
                  },
                ];
          }),
        });
      }
    }
  }
  return lines.sort(
    (a, b) => compareRows(a, b) || compareText(a.partner.code, b.partner.code),
  );
}
