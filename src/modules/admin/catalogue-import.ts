/**
 * @purpose The bulk upload's database half: the read snapshot, the `previewed` import row, its view, reasons and the florist export (012b AC-40, AC-42, AC-47)
 * @spec 012b
 *
 * Spec 012b §14.4, §14.9, §14.10 (TASK-319). The pure work is `@/modules/catalog`'s
 * (`parseImportFile`, `planImport`, `floristExportRows`); this file reads the snapshot they run
 * over and writes the one row a preview writes. Building a preview reads catalogue, price,
 * mapping, country and flag tables and writes **only** the `catalogue_import` row (status
 * `previewed`, its counts and plan hash, the normalised cell text as `payload`), in one admin
 * transaction under `catalogue.import.preview`. The file and its name are never passed here.
 * Apply is TASK-320's.
 */
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { isCurrencyCode } from "@/config/currencies";
import { launchLocales, type LocaleCode } from "@/config/locales";
import type { DbTransaction } from "@/lib/db";
import { appEnvironment, type DeploymentEnvironment } from "@/lib/env.schema";
import {
  type DatedRates,
  type ImportActor,
  type ImportPlan,
  type ImportSnapshot,
  type ParsedImport,
  type SnapshotCopy,
  type SnapshotProduct,
  IMPORT_COLUMNS,
  ParsedImportSchema,
  floristExportRows,
  planImport,
} from "@/modules/catalog";

import { catalogueImport } from "../../../db/schema/catalogue-import";

import { adminT } from "./messages";
import { can } from "./permissions";
import { type AdminRunner, adminRunner } from "./users";

export const IMPORT_ACTIONS = Object.freeze({
  preview: "catalogue.import.preview",
  view: "catalogue.import.view",
  reasons: "catalogue.import.reasons",
  export: "catalogue.import.export",
} as const);

export interface ImportUser {
  readonly userId: string;
  readonly requestId?: string;
  readonly roles: readonly string[];
}

export interface ImportDeps {
  readonly run: AdminRunner;
  readonly now: () => Date;
  readonly environment: () => DeploymentEnvironment;
}

const defaults: ImportDeps = {
  run: adminRunner,
  now: () => new Date(),
  environment: () => appEnvironment(process.env),
};

function context(
  user: ImportUser,
  action: string,
): {
  userId: string;
  requestId?: string;
  action: string;
} {
  return {
    userId: user.userId,
    ...(user.requestId === undefined ? {} : { requestId: user.requestId }),
    action,
  };
}

/* -------------------------------------------------------------------------- */
/* the snapshot                                                               */
/* -------------------------------------------------------------------------- */

interface ProductRow extends Record<string, unknown> {
  id: string;
  sku: string;
  source: string;
  firstActive: boolean;
  exposed: boolean;
  productType: string;
  primaryFlower: string;
  colourPrimary: string;
  style: string;
  priceTier: string;
  substitutionClass: string;
  stemCount: number | null;
  vaseIncluded: boolean;
  freshnessDays: number;
  partnerOnly: boolean;
}

function details(row: ProductRow): Record<string, string> {
  return {
    product_type: row.productType,
    primary_flower: row.primaryFlower,
    colour_primary: row.colourPrimary,
    style: row.style,
    price_tier: row.priceTier,
    substitution_class: row.substitutionClass,
    stem_count: row.stemCount === null ? "" : String(row.stemCount),
    vase: row.vaseIncluded ? "yes" : "no",
    freshness_days: String(row.freshnessDays),
    partner_only: row.partnerOnly ? "yes" : "no",
  };
}

/** The EUR mid rates in force on `today` (spec 005's `fx_rate`), as the editor reads them. */
async function ratesOn(db: DbTransaction, today: string): Promise<DatedRates> {
  const rows = await db.execute<{
    quote: string;
    ppm: string;
    asOf: string;
  }>(sql`
    SELECT quote_code AS quote, rate_ppm::text AS ppm, to_char(as_of, 'YYYY-MM-DD') AS "asOf"
      FROM fx_rate
     WHERE base_code = 'EUR'
       AND as_of = (SELECT max(as_of) FROM fx_rate WHERE base_code = 'EUR' AND as_of <= ${today}::date)`);
  const ratePpm: Partial<Record<string, number>> = {};
  for (const row of rows) {
    if (isCurrencyCode(row.quote))
      ratePpm[row.quote] = Number.parseInt(row.ppm, 10);
  }
  return { base: "EUR", asOf: rows[0]?.asOf ?? today, ratePpm };
}

/**
 * Everything `planImport` reads, in one pass: the named products (by SKU, or every product the
 * florist is mapped to), the florists, the countries with today in their zone and VAT rate, every
 * product slug per locale, the florist terms the copy rule refuses, and the day's rates.
 */
export async function readImportSnapshot(
  db: DbTransaction,
  select: { readonly skus: readonly string[] } | { readonly florist: string },
  now: Date,
  environment: DeploymentEnvironment,
): Promise<ImportSnapshot> {
  const at = now.toISOString();
  const skuFilter =
    "skus" in select
      ? sql`p.sku IN (${sql.join(
          (select.skus.length === 0 ? [""] : select.skus).map(
            (sku) => sql`${sku}`,
          ),
          sql`, `,
        )})`
      : sql`EXISTS (SELECT 1 FROM partner_catalog_mapping m JOIN fulfillment_partner fp ON fp.id = m.partner_id
                     WHERE m.product_id = p.id AND fp.code = ${select.florist})`;
  const products = await db.execute<ProductRow>(sql`
    SELECT p.id, p.sku, p.source, p.first_active_at IS NOT NULL AS "firstActive",
           (p.source = 'real' AND EXISTS (
              SELECT 1 FROM country_price cp JOIN country c ON c.id = cp.country_id
               WHERE cp.product_id = p.id AND c.first_live_at IS NOT NULL)) AS exposed,
           p.product_type AS "productType", p.primary_flower AS "primaryFlower",
           p.colour_primary AS "colourPrimary", p.style, p.price_tier AS "priceTier",
           p.substitution_class AS "substitutionClass", p.stem_count AS "stemCount",
           p.vase_included AS "vaseIncluded", p.freshness_days AS "freshnessDays",
           p.partner_only AS "partnerOnly"
      FROM product p WHERE ${skuFilter}`);
  const ids = products.map((row) => row.id);
  const idList = sql.join(
    (ids.length === 0 ? ["00000000-0000-0000-0000-000000000000"] : ids).map(
      (id) => sql`${id}::uuid`,
    ),
    sql`, `,
  );
  const countries = await db.execute<{
    id: string;
    iso2: string;
    currency: string;
    vatRateBp: number | null;
    today: string;
  }>(sql`
    SELECT c.id, c.iso2, c.currency_code AS currency,
           COALESCE((SELECT cp.vat_rate_bp FROM country_price cp
                      WHERE cp.country_id = c.id AND cp.surcharge_kind IS NULL
                      ORDER BY cp.active_from DESC LIMIT 1), c.vat_rate_bp) AS "vatRateBp",
           to_char((${at}::timestamptz AT TIME ZONE c.iana_zone)::date, 'YYYY-MM-DD') AS today
      FROM country c WHERE c.status <> 'disabled'`);
  const tiers = await db.execute<{
    productId: string;
    tierKey: string;
    stems: number | null;
    sort: number;
    isDefault: boolean;
  }>(sql`
    SELECT product_id AS "productId", tier_key AS "tierKey", stems, sort, is_default AS "isDefault"
      FROM product_tier WHERE product_id IN (${idList}) ORDER BY sort, tier_key`);
  const copy = await db.execute<{
    productId: string;
    locale: string;
    name: string;
    slug: string;
    description: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
    reviewed: boolean;
  }>(sql`
    SELECT product_id AS "productId", locale_code AS locale, name, slug,
           description_md AS description, seo_title AS "seoTitle",
           seo_description AS "seoDescription", reviewed
      FROM product_translation WHERE product_id IN (${idList})`);
  const prices = await db.execute<{
    productId: string;
    iso2: string;
    tierKey: string;
    retailMinor: number;
    activeFrom: string;
    lowestMinor: number | null;
  }>(sql`
    SELECT cp.product_id AS "productId", c.iso2, cp.tier_key AS "tierKey",
           cp.retail_minor::int AS "retailMinor", to_char(cp.active_from, 'YYYY-MM-DD') AS "activeFrom",
           (SELECT min(h.retail_minor)::int FROM country_price h
             WHERE h.product_id = cp.product_id AND h.country_id = cp.country_id
               AND h.tier_key = cp.tier_key AND h.surcharge_kind IS NULL
               AND h.active_from <= (${at}::timestamptz AT TIME ZONE c.iana_zone)::date
               AND (h.active_to IS NULL
                    OR h.active_to > (${at}::timestamptz AT TIME ZONE c.iana_zone)::date - 30)) AS "lowestMinor"
      FROM country_price cp JOIN country c ON c.id = cp.country_id
     WHERE cp.product_id IN (${idList}) AND cp.active_to IS NULL
       AND cp.surcharge_kind IS NULL AND cp.tier_key IS NOT NULL`);
  const mappings = await db.execute<{
    productId: string;
    code: string;
    tierKey: string | null;
    payoutMinor: number;
    currency: string;
  }>(sql`
    SELECT m.product_id AS "productId", fp.code, m.tier_key AS "tierKey",
           m.partner_payout_minor::int AS "payoutMinor", m.currency_code AS currency
      FROM partner_catalog_mapping m JOIN fulfillment_partner fp ON fp.id = m.partner_id
     WHERE m.product_id IN (${idList}) AND m.can_fulfil
       AND fp.status IN ('active', 'onboarding', 'demo')`);
  const florists = await db.execute<{
    code: string;
    status: string;
    currency: string;
    legalName: string;
    cityLabel: string;
  }>(sql`
    SELECT code, status, payout_currency_code AS currency, legal_name AS "legalName", city_label AS "cityLabel"
      FROM fulfillment_partner`);
  const slugs = await db.execute<{
    locale: string;
    slug: string;
    sku: string;
  }>(sql`
    SELECT t.locale_code AS locale, t.slug, p.sku
      FROM product_translation t JOIN product p ON p.id = t.product_id`);

  const today = countries[0]?.today ?? at.slice(0, 10);
  const byProduct = <T extends { productId: string }>(
    rows: readonly T[],
    id: string,
  ): T[] => rows.filter((row) => row.productId === id);
  const snapshotProducts = new Map<string, SnapshotProduct>();
  for (const row of products) {
    const ownCopy: Partial<Record<LocaleCode, SnapshotCopy>> = {};
    for (const text of byProduct(copy, row.id)) {
      const locale = launchLocales.find((code) => code === text.locale);
      if (locale === undefined) continue;
      ownCopy[locale] = {
        name: text.name,
        slug: text.slug,
        description: text.description ?? "",
        seoTitle: text.seoTitle ?? "",
        seoDescription: text.seoDescription ?? "",
        reviewed: text.reviewed,
      };
    }
    snapshotProducts.set(row.sku, {
      sku: row.sku,
      source: row.source === "seed" ? "seed" : "real",
      firstActive: row.firstActive,
      exposed: row.exposed,
      details: details(row),
      tiers: byProduct(tiers, row.id).map(
        ({ tierKey, stems, sort, isDefault }) => ({
          tierKey,
          stems,
          sort,
          isDefault,
        }),
      ),
      copy: ownCopy,
      prices: byProduct(prices, row.id).map(
        ({ iso2, tierKey, retailMinor, activeFrom, lowestMinor }) => ({
          iso2,
          tierKey,
          retailMinor,
          activeFrom,
          lowestMinor,
        }),
      ),
      mappings: byProduct(mappings, row.id).map((mapping) => ({
        floristCode: mapping.code,
        tierKey: mapping.tierKey,
        payoutMinor: mapping.payoutMinor,
        currency: mapping.currency,
      })),
    });
  }
  const slugMap = new Map<string, Map<string, string>>();
  for (const row of slugs) {
    const locale = slugMap.get(row.locale) ?? new Map<string, string>();
    locale.set(row.slug, row.sku);
    slugMap.set(row.locale, locale);
  }
  return {
    products: snapshotProducts,
    florists: new Map(
      florists.map((row) => [
        row.code,
        { code: row.code, status: row.status, currency: row.currency },
      ]),
    ),
    countries: new Map(
      countries.map((row) => [
        row.iso2,
        {
          iso2: row.iso2,
          currency: row.currency,
          vatRateBp: row.vatRateBp,
          today: row.today,
        },
      ]),
    ),
    slugs: slugMap,
    floristTerms: florists
      .filter((row) => row.status !== "demo")
      .flatMap((row) => [row.legalName, row.cityLabel]),
    rates: await ratesOn(db, today),
    production: environment === "production",
  };
}

/** What the uploader may write: prices, florist prices, and which copy locales. */
export async function importActor(
  db: DbTransaction,
  user: ImportUser,
): Promise<ImportActor> {
  const admin = user.roles.includes("admin");
  const granted = admin
    ? [...launchLocales]
    : (
        await db.execute<{ locale: string }>(sql`
          SELECT locale_code AS locale FROM reviewer_locale WHERE user_id = ${user.userId}`)
      ).map((row) => row.locale);
  return {
    mayPrice: can(user.roles, "price.edit"),
    maySupplier:
      can(user.roles, "catalogue.supplier") &&
      can(user.roles, "partner.payout"),
    locales: granted,
  };
}

/* -------------------------------------------------------------------------- */
/* commands and reads                                                         */
/* -------------------------------------------------------------------------- */

export interface ImportUploadMeta {
  readonly fileSha256: string;
  readonly byteSize: number;
}

function skusOf(parsed: ParsedImport): string[] {
  return [
    ...new Set(
      parsed.rows.flatMap((row) =>
        row.cells["sku"] === undefined ? [] : [row.cells["sku"]],
      ),
    ),
  ];
}

/**
 * Builds the preview of a parsed upload and writes its one `catalogue_import` row (`previewed`).
 * Reads the snapshot and writes the row in the same admin transaction; returns the import id.
 */
export async function createImportPreview(
  user: ImportUser,
  parsed: ParsedImport,
  meta: ImportUploadMeta,
  deps: Partial<ImportDeps> = {},
): Promise<{ readonly id: string; readonly plan: ImportPlan }> {
  const all = { ...defaults, ...deps };
  const payload = ParsedImportSchema.parse(parsed);
  return all.run(context(user, IMPORT_ACTIONS.preview), async (db) => {
    const snapshot = await readImportSnapshot(
      db,
      { skus: skusOf(payload) },
      all.now(),
      all.environment(),
    );
    const plan = planImport(payload, snapshot, await importActor(db, user));
    const [row] = await db
      .insert(catalogueImport)
      .values({
        createdBy: user.userId,
        format: payload.format,
        fileSha256: meta.fileSha256,
        byteSize: meta.byteSize,
        rowCount: plan.counts.rows,
        skuCount: plan.counts.skus,
        createCount: plan.counts.create,
        updateCount: plan.counts.update,
        skipCount: plan.counts.skip,
        errorCount: plan.counts.error,
        warningCount: plan.counts.warning,
        planHash: plan.hash,
        payload,
        status: "previewed",
      })
      .returning({ id: catalogueImport.id });
    if (row === undefined)
      throw new Error("catalogue_import insert returned no row");
    return { id: row.id, plan };
  });
}

export const ImportReasonsSchema = z.record(
  z.string().regex(/^[a-z_]+\.[a-z_0-9]+$/u),
  z.string().trim().min(3).max(500),
);
export type ImportReasons = z.infer<typeof ImportReasonsSchema>;

export interface ImportSummary {
  readonly id: string;
  readonly createdAt: Date;
  readonly createdBy: string;
  readonly format: "csv" | "xlsx";
  readonly status: "previewed" | "applied" | "expired";
  readonly counts: ImportPlan["counts"];
  readonly planHash: string;
  readonly reasons: ImportReasons;
}

export interface ImportView extends ImportSummary {
  /** The plan recomputed from the held payload over today's data; null once the payload is purged. */
  readonly plan: ImportPlan | null;
}

const summaryColumns = {
  id: catalogueImport.id,
  createdAt: catalogueImport.createdAt,
  createdBy: sql<
    string | null
  >`(SELECT a.display_name FROM admin_profile a WHERE a.user_id = ${catalogueImport.createdBy})`,
  format: catalogueImport.format,
  status: catalogueImport.status,
  rows: catalogueImport.rowCount,
  skus: catalogueImport.skuCount,
  create: catalogueImport.createCount,
  update: catalogueImport.updateCount,
  skip: catalogueImport.skipCount,
  error: catalogueImport.errorCount,
  warning: catalogueImport.warningCount,
  planHash: catalogueImport.planHash,
  reasons: catalogueImport.overrideReasons,
};

type SummaryRow = {
  id: string;
  createdAt: Date;
  createdBy: string | null;
  format: "csv" | "xlsx";
  status: "previewed" | "applied" | "expired";
  rows: number;
  skus: number;
  create: number;
  update: number;
  skip: number;
  error: number;
  warning: number;
  planHash: string;
  reasons: unknown;
};

function summary(row: SummaryRow): ImportSummary {
  const reasons = ImportReasonsSchema.safeParse(row.reasons ?? {});
  return {
    id: row.id,
    createdAt: row.createdAt,
    createdBy: row.createdBy ?? "",
    format: row.format,
    status: row.status,
    counts: {
      rows: row.rows,
      skus: row.skus,
      create: row.create,
      update: row.update,
      skip: row.skip,
      error: row.error,
      warning: row.warning,
    },
    planHash: row.planHash,
    reasons: reasons.success ? reasons.data : {},
  };
}

/** The latest uploads, newest first (the upload page's list). */
export async function recentImports(
  user: ImportUser,
  limit = 20,
  run: AdminRunner = adminRunner,
): Promise<ImportSummary[]> {
  return run(context(user, IMPORT_ACTIONS.view), async (db) => {
    const rows = await db
      .select(summaryColumns)
      .from(catalogueImport)
      .orderBy(desc(catalogueImport.createdAt))
      .limit(limit);
    return rows.map(summary);
  });
}

/** One upload with its plan recomputed from the held payload (null once purged). */
export async function importView(
  user: ImportUser,
  id: string,
  deps: Partial<ImportDeps> = {},
): Promise<ImportView | undefined> {
  if (!z.uuid().safeParse(id).success) return undefined;
  const all = { ...defaults, ...deps };
  return all.run(context(user, IMPORT_ACTIONS.view), async (db) => {
    const [row] = await db
      .select({ ...summaryColumns, payload: catalogueImport.payload })
      .from(catalogueImport)
      .where(eq(catalogueImport.id, id));
    if (row === undefined) return undefined;
    const parsed =
      row.payload === null
        ? undefined
        : ParsedImportSchema.safeParse(row.payload);
    if (parsed?.success !== true) return { ...summary(row), plan: null };
    const snapshot = await readImportSnapshot(
      db,
      { skus: skusOf(parsed.data) },
      all.now(),
      all.environment(),
    );
    return {
      ...summary(row),
      plan: planImport(parsed.data, snapshot, await importActor(db, user)),
    };
  });
}

/** Stores the typed reasons of a `previewed` import (one per soft rule id). */
export async function saveImportReasons(
  user: ImportUser,
  id: string,
  input: unknown,
  run: AdminRunner = adminRunner,
): Promise<{ readonly ok: boolean }> {
  const reasons = ImportReasonsSchema.safeParse(input);
  if (!reasons.success || !z.uuid().safeParse(id).success) return { ok: false };
  return run(context(user, IMPORT_ACTIONS.reasons), async (db) => {
    const updated = await db
      .update(catalogueImport)
      .set({ overrideReasons: reasons.data })
      .where(
        and(
          eq(catalogueImport.id, id),
          eq(catalogueImport.status, "previewed"),
        ),
      )
      .returning({ id: catalogueImport.id });
    return { ok: updated.length === 1 };
  });
}

/** `exportFloristRows(code)`: the florist's current list as template rows, copy in the user's locales. */
export async function exportFloristRows(
  user: ImportUser,
  code: string,
  deps: Partial<ImportDeps> = {},
): Promise<Record<string, string>[]> {
  const all = { ...defaults, ...deps };
  return all.run(context(user, IMPORT_ACTIONS.export), async (db) => {
    const snapshot = await readImportSnapshot(
      db,
      { florist: code },
      all.now(),
      all.environment(),
    );
    const actor = await importActor(db, user);
    const rows = floristExportRows(snapshot, code, actor.locales);
    // Payouts are `partner.payout`'s: without it the export carries no florist price.
    return actor.maySupplier
      ? rows
      : rows.map((row) =>
          Object.fromEntries(
            Object.entries(row).filter(
              ([key]) => key !== "florist_price" && key !== "florist_currency",
            ),
          ),
        );
  });
}

/** Florists whose list can be exported: active and onboarding, by code. */
export async function importFlorists(
  user: ImportUser,
  run: AdminRunner = adminRunner,
): Promise<{ code: string; name: string }[]> {
  return run(context(user, IMPORT_ACTIONS.view), async (db) => {
    const rows = await db.execute<{ code: string; name: string }>(sql`
      SELECT code, legal_name AS name FROM fulfillment_partner
       WHERE status IN ('active', 'onboarding') ORDER BY code`);
    return [...rows];
  });
}

const INSTRUCTION_KEYS = [
  "sku",
  "florist",
  "product_type",
  "primary_flower",
  "colour_primary",
  "style",
  "price_tier",
  "substitution_class",
  "stem_count",
  "vase",
  "freshness_days",
  "partner_only",
  "size",
  "size_stems",
  "size_sort",
  "size_default",
  "florist_price",
  "florist_currency",
  "country",
  "price",
  "currency",
  "name",
  "slug",
  "description",
  "seo_title",
  "seo_description",
  "primary_photo",
  "primary_alt",
] as const;
type InstructionKey = (typeof INSTRUCTION_KEYS)[number];

/** A column id's instruction key and copy locale (`name_pl` → `name`, `pl`). */
function instructionFor(
  id: string,
): { key: InstructionKey; locale: string } | undefined {
  const match =
    /^(name|slug|description|seo_title|seo_description|primary_alt)_(.+)$/u.exec(
      id,
    );
  const key = match?.[1] ?? id;
  const found = INSTRUCTION_KEYS.find((item) => item === key);
  return found === undefined
    ? undefined
    : { key: found, locale: match?.[2] ?? "" };
}

/** The template's `instructions` sheet: the intro line, then one line per column (§14.2). */
export function importInstructions(): string[][] {
  return [
    [adminT("admin.catalogue.import.instructions.intro")],
    [],
    [
      adminT("admin.catalogue.import.instructions.headerColumn"),
      adminT("admin.catalogue.import.instructions.headerMeaning"),
    ],
    ...IMPORT_COLUMNS.flatMap((column) => {
      const found = instructionFor(column.id);
      return found === undefined
        ? []
        : [
            [
              column.id,
              adminT(
                `admin.catalogue.import.instructions.column.${found.key}`,
                { locale: found.locale },
              ),
            ],
          ];
    }),
  ];
}
