/**
 * The supply views and the CSV (spec 030b §14.4: `supplyMatrix`, `productSuppliers`,
 * `partnerSupply`, `supplyCsv`; AC-45 to AC-50; TASK-443).
 *
 * A money flag asked for by a viewer without `finance.view` is a field error and runs no supply
 * query (AC-48). The matrix renders in six statements whatever the number of products (AC-49).
 * The CSV download writes one audit row (`audit_record_view('supply_export', scope)`) in the
 * same admin transaction as its read.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { SUPPLY_CONFIG } from "@/config/finance";
import type { DbTransaction } from "@/lib/db";

import type { AdminRunner } from "../users";

import {
  buildMatrix,
  type MappingLine,
  mappingLines,
  MONEY_FLAGS,
  PRODUCT_STATUSES,
  SUPPLY_FLAGS,
  type SupplyMatrix,
  type SupplyOptions,
} from "./core";
import { supplyCsv, supplyCsvFilename } from "./csv";
import {
  readSupply,
  type SupplyCountry,
  supplyCountries,
  type SupplyExecutor,
  supplyFacts,
} from "./queries";

/** The audit action and entity of a CSV download (`audit_record_view` needs `.viewed`). */
export const SUPPLY_EXPORT_ACTION = "supply_export.viewed";
export const SUPPLY_EXPORT_ENTITY = "supply_export";

const Iso2 = z.string().regex(/^[A-Z]{2}$/u);
const PartnerCode = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/u);
const Flag = z.enum(SUPPLY_FLAGS);
const BoolParam = z
  .enum(["1", "true", "on"])
  .optional()
  .transform((value) => value !== undefined);

/** `?country=&flag=&status=&includeDemo=` (§14.4 `SupplyQuerySchema`). */
export const SupplyQuerySchema = z.object({
  country: Iso2.optional(),
  flag: Flag.optional(),
  status: z.array(z.enum(PRODUCT_STATUSES)).min(1).default(["active", "draft"]),
  includeDemo: BoolParam,
});
export type SupplyQuery = z.infer<typeof SupplyQuerySchema>;

/** `?country=` or `?partner=` (at least one), plus `includeDemo`. */
export const SupplyExportQuerySchema = z
  .object({
    country: Iso2.optional(),
    partner: PartnerCode.optional(),
    includeDemo: BoolParam,
  })
  .refine(
    (query) => query.country !== undefined || query.partner !== undefined,
  );
export type SupplyExportQuery = z.infer<typeof SupplyExportQuerySchema>;

export type SupplyQueryResult =
  | { readonly ok: true; readonly query: SupplyQuery }
  | { readonly ok: false; readonly field: "country" | "flag" | "status" };

/** Search params to a query; a money flag without `finance.view` is a `flag` field error. */
export function parseSupplyQuery(
  params: Readonly<Record<string, string | string[] | undefined>>,
  money: boolean,
): SupplyQueryResult {
  const one = (name: string): string | undefined => {
    const value = params[name];
    return Array.isArray(value) ? value[0] : value === "" ? undefined : value;
  };
  const status = [params.status ?? []].flat().filter((value) => value !== "");
  const parsed = SupplyQuerySchema.safeParse({
    country: one("country"),
    flag: one("flag"),
    status: status.length === 0 ? undefined : status,
    includeDemo: one("includeDemo"),
  });
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0];
    return {
      ok: false,
      field: field === "country" || field === "status" ? field : "flag",
    };
  }
  const { flag } = parsed.data;
  if (!money && flag !== undefined && MONEY_FLAGS.includes(flag)) {
    return { ok: false, field: "flag" };
  }
  return { ok: true, query: parsed.data };
}

function optionsFor(money: boolean): SupplyOptions {
  return { money, priceSpreadBp: SUPPLY_CONFIG.priceSpreadBp };
}

/** The first `live` country by ISO code, else the first `demo` one. */
export function defaultCountry(
  countries: readonly SupplyCountry[],
): string | undefined {
  return (
    countries.find((c) => c.status === "live") ??
    countries.find((c) => c.status === "demo")
  )?.iso2;
}

export interface SupplyMatrixView {
  readonly countries: readonly SupplyCountry[];
  readonly matrix: SupplyMatrix | null;
}

/** §14.4 `supplyMatrix`: countries, then the matrix of the chosen one (six statements). */
export async function supplyMatrix(
  db: SupplyExecutor,
  query: SupplyQuery,
  money: boolean,
  today: string,
): Promise<SupplyMatrixView> {
  const countries = await supplyCountries(db);
  const country = query.country ?? defaultCountry(countries);
  if (country === undefined) return { countries, matrix: null };
  const facts = await supplyFacts(
    db,
    { kind: "country", iso2: country, status: query.status },
    today,
  );
  return {
    countries,
    matrix: buildMatrix(
      facts,
      {
        country,
        status: query.status,
        includeDemo: query.includeDemo,
        ...(query.flag === undefined ? {} : { flag: query.flag }),
      },
      optionsFor(money),
    ),
  };
}

/** §14.4 `productSuppliers`: every mapping of one product (demo only with `includeDemo`). */
export async function productSuppliers(
  db: SupplyExecutor,
  productId: string,
  money: boolean,
  includeDemo: boolean,
  today: string,
): Promise<MappingLine[]> {
  const facts = await supplyFacts(db, { kind: "product", productId }, today);
  return mappingLines(
    facts,
    optionsFor(money),
    (_mapping, partner) => includeDemo || partner.status !== "demo",
  );
}

/** The Products and prices tab: every mapping of one florist, flags over every florist. */
export async function partnerSupply(
  db: SupplyExecutor,
  partnerId: string,
  today: string,
): Promise<MappingLine[]> {
  const facts = await supplyFacts(db, { kind: "partner", partnerId }, today);
  return mappingLines(
    facts,
    optionsFor(true),
    (mapping) => mapping.partnerId === partnerId,
  );
}

export interface SupplyCsvFile {
  readonly filename: string;
  readonly body: string;
}

const PartnerIdRow = z.object({ id: z.uuid() });

/** The CSV of a country or a florist; `null` for an unknown florist code. One audit row. */
export async function exportSupplyCsv(
  actor: { readonly userId: string; readonly requestId: string },
  query: SupplyExportQuery,
  today: string,
  run?: AdminRunner,
): Promise<SupplyCsvFile | null> {
  const scope = query.partner ?? query.country ?? "";
  return readSupply(
    actor,
    SUPPLY_EXPORT_ACTION,
    async (db: DbTransaction) => {
      let lines: MappingLine[];
      if (query.partner !== undefined) {
        const [row] = await db.execute(sql`
        SELECT id FROM fulfillment_partner WHERE code = ${query.partner}`);
        if (row === undefined) return null;
        const partnerId = PartnerIdRow.parse(row).id;
        lines = await partnerSupply(db, partnerId, today);
      } else {
        const facts = await supplyFacts(
          db,
          { kind: "country", iso2: scope, status: [...PRODUCT_STATUSES] },
          today,
        );
        lines = mappingLines(facts, optionsFor(true), () => true);
      }
      const kept = lines.filter(
        (line) => query.includeDemo || line.partner.status !== "demo",
      );
      await db.execute(
        sql`SELECT public.audit_record_view(${SUPPLY_EXPORT_ENTITY}, ${scope})`,
      );
      return {
        filename: supplyCsvFilename(scope),
        body: supplyCsv(kept, query.partner === undefined ? scope : undefined),
      };
    },
    run,
  );
}
