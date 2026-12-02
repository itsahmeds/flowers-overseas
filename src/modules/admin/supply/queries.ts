/**
 * The supply reads (spec 030b §14.2 B, §14.4; AC-45 to AC-50; TASK-443). One admin transaction,
 * a fixed number of statements whatever the number of products (AC-49: at most 6): the countries,
 * the products with their sizes, `en` name and origin, the mappings (a null-tier mapping expanded
 * to every size, as `saleable_offer`), the coverage per florist and country, the open prices and
 * the newest ECB rates. Everything else is `core.ts` in memory.
 *
 * No personal data is selected: no legal name, email, phone or note. The scope narrows the rows:
 * a country (the matrix), a florist (the Products and prices tab: the products it maps and every
 * florist mapping them, so the flags compare like the matrix) or one product (the Made by tab).
 */
import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import type { DbTransaction } from "@/lib/db";

import { partnerStatuses } from "../../../../db/schema/partners";
import type { AdminRunner } from "../users";

import {
  PRODUCT_STATUSES,
  type ProductStatus,
  type SupplyCoverage,
  type SupplyFacts,
  type SupplyMapping,
  type SupplyPartner,
} from "./core";

/** The audit action of a supply page read (no trigger records a read; the name is the label). */
export const SUPPLY_VIEW_ACTION = "supply.view";

export type SupplyScope =
  | {
      readonly kind: "country";
      readonly iso2: string;
      readonly status: readonly ProductStatus[];
    }
  | { readonly kind: "partner"; readonly partnerId: string }
  | { readonly kind: "product"; readonly productId: string };

/** The statements a read may run: `db.execute` only, so a test can count them. */
export type SupplyExecutor = Pick<DbTransaction, "execute">;

export interface SupplyCountry {
  readonly iso2: string;
  readonly status: string;
}

const Int = z.coerce.number().int();
const CountryRow = z.object({ iso2: z.string(), status: z.string() });
const ProductRow = z.object({
  id: z.uuid(),
  sku: z.string(),
  status: z.enum(PRODUCT_STATUSES),
  name: z.string().nullable(),
  origin: z.uuid().nullable(),
  origin_updated_at: z.coerce.date().nullable(),
  tiers: z.array(
    z.object({
      tierKey: z.string(),
      sort: Int,
      isDefault: z.boolean().optional(),
    }),
  ),
});
const PartnerColumns = {
  partner_id: z.uuid(),
  code: z.string(),
  partner_status: z.enum(partnerStatuses),
  city_label: z.string(),
};
const MappingRow = z.object({
  ...PartnerColumns,
  product_id: z.uuid(),
  tier_key: z.string(),
  can_fulfil: z.boolean(),
  payout_minor: Int,
  currency: z.string(),
});
const CoverageRow = z.object({
  ...PartnerColumns,
  iso2: z.string(),
  areas: Int,
  names: z.array(z.string()),
});
const PriceRow = z.object({
  product_id: z.uuid(),
  tier_key: z.string(),
  iso2: z.string(),
  gross_minor: Int,
  currency: z.string(),
  vat_rate_bp: Int,
});
const RateRow = z.object({ quote: z.string(), ppm: Int, as_of: z.string() });

/** `ANY($1::text[])` of statuses, checked against the enum first. */
function statusList(statuses: readonly ProductStatus[]): string {
  return `{${statuses.map((s) => z.enum(PRODUCT_STATUSES).parse(s)).join(",")}}`;
}

/** The products a scope reads, as a predicate on a product id column. */
function productWhere(scope: SupplyScope, column: SQL): SQL {
  if (scope.kind === "product") return sql`${column} = ${scope.productId}`;
  if (scope.kind === "partner") {
    return sql`${column} IN (SELECT product_id FROM partner_catalog_mapping
                              WHERE partner_id = ${scope.partnerId})`;
  }
  return sql`${column} IN (SELECT id FROM product
                            WHERE status = ANY(${statusList(scope.status)}::text[]))`;
}

/** The florists with coverage in `iso2` (cities or zones). */
function coveringPartners(iso2: string): SQL {
  return sql`(SELECT pc.partner_id FROM partner_coverage pc
               LEFT JOIN postcode_zone z ON z.id = pc.postcode_zone_id
               JOIN city ci ON ci.id = coalesce(pc.city_id, z.city_id)
               JOIN country c ON c.id = ci.country_id
              WHERE c.iso2 = ${iso2})`;
}

function partnerOf(row: {
  partner_id: string;
  code: string;
  partner_status: SupplyPartner["status"];
  city_label: string;
}): SupplyPartner {
  return {
    id: row.partner_id,
    code: row.code,
    status: row.partner_status,
    cityLabel: row.city_label,
  };
}

/** Statement 1: the countries a supply page can show (every one not disabled). */
export async function supplyCountries(
  db: SupplyExecutor,
): Promise<SupplyCountry[]> {
  const rows = await db.execute(sql`
    SELECT iso2, status FROM country WHERE status <> 'disabled' ORDER BY iso2`);
  return rows.map((row) => CountryRow.parse(row));
}

/** Statements 2 to 6: the facts of a scope. */
export async function supplyFacts(
  db: SupplyExecutor,
  scope: SupplyScope,
  today: string,
): Promise<SupplyFacts> {
  const country = scope.kind === "country" ? scope.iso2 : null;
  const products = (
    await db.execute(sql`
      SELECT p.id, p.sku, p.status, tr.name, po.partner_id AS origin, po.updated_at AS origin_updated_at,
             coalesce((SELECT json_agg(json_build_object('tierKey', t.tier_key, 'sort', t.sort,
                                                         'isDefault', t.is_default)
                                       ORDER BY t.sort, t.tier_key)
                         FROM product_tier t WHERE t.product_id = p.id),
                      json_build_array(json_build_object('tierKey', '', 'sort', 0,
                                                         'isDefault', true))) AS tiers
        FROM product p
        LEFT JOIN product_translation tr ON tr.product_id = p.id AND tr.locale_code = 'en'
        LEFT JOIN product_origin po ON po.product_id = p.id
       WHERE ${productWhere(scope, sql`p.id`)}
       ORDER BY p.sku`)
  ).map((row) => ProductRow.parse(row));
  const mappings = (
    await db.execute(sql`
      SELECT m.partner_id, fp.code, fp.status AS partner_status, fp.city_label,
             m.product_id, coalesce(t.tier_key, '') AS tier_key, m.can_fulfil,
             m.partner_payout_minor AS payout_minor, m.currency_code AS currency
        FROM partner_catalog_mapping m
        JOIN fulfillment_partner fp ON fp.id = m.partner_id
        LEFT JOIN product_tier t
          ON t.product_id = m.product_id AND (m.tier_key IS NULL OR t.tier_key = m.tier_key)
       WHERE (t.tier_key IS NOT NULL OR m.tier_key IS NULL)
         AND ${productWhere(scope, sql`m.product_id`)}
         ${country === null ? sql`` : sql`AND m.partner_id IN ${coveringPartners(country)}`}`)
  ).map((row) => MappingRow.parse(row));
  const coverage = (
    await db.execute(sql`
      SELECT pc.partner_id, fp.code, fp.status AS partner_status, fp.city_label, c.iso2,
             count(DISTINCT pc.id)::int AS areas,
             coalesce((array_agg(DISTINCT ct.name ORDER BY ct.name)
                         FILTER (WHERE ct.name IS NOT NULL))[1:3], '{}') AS names
        FROM partner_coverage pc
        JOIN fulfillment_partner fp ON fp.id = pc.partner_id
        LEFT JOIN postcode_zone z ON z.id = pc.postcode_zone_id
        JOIN city ci ON ci.id = coalesce(pc.city_id, z.city_id)
        JOIN country c ON c.id = ci.country_id
        LEFT JOIN city_translation ct ON ct.city_id = ci.id AND ct.locale_code = 'en'
       WHERE ${
         country === null
           ? sql`pc.partner_id IN (SELECT partner_id FROM partner_catalog_mapping
                                    WHERE ${productWhere(scope, sql`product_id`)})`
           : sql`c.iso2 = ${country}`
       }
       GROUP BY pc.partner_id, fp.code, fp.status, fp.city_label, c.iso2`)
  ).map((row) => CoverageRow.parse(row));
  const prices = (
    await db.execute(sql`
      SELECT cp.product_id, coalesce(cp.tier_key, '') AS tier_key, c.iso2,
             cp.retail_minor AS gross_minor, cp.currency_code AS currency, cp.vat_rate_bp
        FROM country_price cp JOIN country c ON c.id = cp.country_id
       WHERE cp.active_to IS NULL AND cp.surcharge_kind IS NULL
         AND ${productWhere(scope, sql`cp.product_id`)}
         ${country === null ? sql`` : sql`AND c.iso2 = ${country}`}`)
  ).map((row) => PriceRow.parse(row));
  const rates = (
    await db.execute(sql`
      SELECT quote_code AS quote, rate_ppm AS ppm, to_char(as_of, 'YYYY-MM-DD') AS as_of
        FROM fx_rate
       WHERE base_code = 'EUR'
         AND as_of = (SELECT max(as_of) FROM fx_rate
                       WHERE base_code = 'EUR' AND as_of <= ${today}::date)`)
  ).map((row) => RateRow.parse(row));
  return factsOf(products, mappings, coverage, prices, rates, today);
}

function factsOf(
  products: readonly z.infer<typeof ProductRow>[],
  mappings: readonly z.infer<typeof MappingRow>[],
  coverage: readonly z.infer<typeof CoverageRow>[],
  prices: readonly z.infer<typeof PriceRow>[],
  rates: readonly z.infer<typeof RateRow>[],
  today: string,
): SupplyFacts {
  const partners = new Map<string, SupplyPartner>();
  for (const row of [...mappings, ...coverage]) {
    partners.set(row.partner_id, partnerOf(row));
  }
  const ratePpm: Partial<Record<CurrencyCode, number>> = {};
  for (const row of rates) {
    if (isCurrencyCode(row.quote)) ratePpm[row.quote] = row.ppm;
  }
  return {
    products: products.map((row) => ({
      id: row.id,
      sku: row.sku,
      name: row.name ?? row.sku,
      status: row.status,
      originPartnerId: row.origin,
      originUpdatedAt: row.origin_updated_at?.toISOString() ?? null,
      tiers: row.tiers,
    })),
    partners: [...partners.values()],
    mappings: mappings.map((row): SupplyMapping => ({
      partnerId: row.partner_id,
      productId: row.product_id,
      tierKey: row.tier_key,
      canFulfil: row.can_fulfil,
      payoutMinor: row.payout_minor,
      currency: row.currency,
    })),
    prices: prices.map((row) => ({
      productId: row.product_id,
      tierKey: row.tier_key,
      iso2: row.iso2,
      grossMinor: row.gross_minor,
      currency: row.currency,
      vatRateBp: row.vat_rate_bp,
    })),
    coverage: coverage.map((row): SupplyCoverage => ({
      partnerId: row.partner_id,
      iso2: row.iso2,
      areas: row.areas,
      names: row.names,
    })),
    rates: { base: "EUR", asOf: rates[0]?.as_of ?? today, ratePpm },
  };
}

/** One change of a florist's price for a size, from the audit log (AC-25). */
export interface PriceChange {
  readonly at: Date;
  readonly sku: string;
  readonly name: string;
  readonly tierKey: string;
  readonly currency: string;
  readonly beforeMinor: number;
  readonly afterMinor: number;
}

const PriceChangeRow = z.object({
  at: z.coerce.date(),
  sku: z.string(),
  name: z.string().nullable(),
  tier_key: z.string(),
  currency: z.string(),
  before_minor: Int,
  after_minor: Int,
});

/** Every price change of one florist's mappings, newest first (the mapping's audit rows). */
export async function partnerPriceHistory(
  db: SupplyExecutor,
  partnerId: string,
): Promise<PriceChange[]> {
  const rows = await db.execute(sql`
    SELECT a.at, p.sku, tr.name, coalesce(m.tier_key, '') AS tier_key,
           m.currency_code AS currency,
           a.before ->> 'partner_payout_minor' AS before_minor,
           a.after ->> 'partner_payout_minor' AS after_minor
      FROM audit_log a
      JOIN partner_catalog_mapping m ON m.id::text = a.entity_id
      JOIN product p ON p.id = m.product_id
      LEFT JOIN product_translation tr ON tr.product_id = p.id AND tr.locale_code = 'en'
     WHERE a.entity_table = 'partner_catalog_mapping'
       AND m.partner_id = ${partnerId}
       AND a.before ? 'partner_payout_minor'
       AND a.after ? 'partner_payout_minor'
     ORDER BY a.at DESC, a.id
     LIMIT 200`);
  return rows.map((row) => {
    const parsed = PriceChangeRow.parse(row);
    return {
      at: parsed.at,
      sku: parsed.sku,
      name: parsed.name ?? parsed.sku,
      tierKey: parsed.tier_key,
      currency: parsed.currency,
      beforeMinor: parsed.before_minor,
      afterMinor: parsed.after_minor,
    };
  });
}

/** Runs a supply read in its own admin transaction (`supply.view`, or the export's action). */
export async function readSupply<T>(
  actor: { readonly userId: string; readonly requestId: string },
  action: string,
  read: (db: DbTransaction) => Promise<T>,
  run?: AdminRunner,
): Promise<T> {
  const runner = run ?? (await import("../users")).adminRunner;
  return runner({ ...actor, action }, read);
}
