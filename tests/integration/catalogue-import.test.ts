/**
 * T-44 (database half), T-42 (export round trip), T-47's preview half of AC-47 (no cell value in
 * the audit row, the sweep) for the bulk upload (spec 012b AC-40, AC-42, AC-47; TASK-319).
 *
 * Against a throwaway local Postgres only (`probeLocalServer`): building a preview changes the
 * checksum of no catalogue, price, mapping, media, ledger, country or flag table and writes one
 * `catalogue_import` row, `previewed`, with the plan's counts and hash; its audit row masks the
 * payload; a florist's export uploaded back unchanged previews as all `skip`; 24 hours after the
 * upload the sweep nulls the payload, marks the import `expired` and keeps the counts.
 */
import { randomUUID } from "node:crypto";

import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runRetentionSweep } from "../../src/jobs/retention.ts";
import {
  createImportPreview,
  exportFloristRows,
  importView,
} from "../../src/modules/admin/catalogue-import.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import {
  buildImportFile,
  parseImportFile,
} from "../../src/modules/catalog/index.ts";
import * as make from "./support/rows.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
  withoutTriggers,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();
const dialect = new PgDialect();

const NOW = new Date("2026-12-01T10:00:00Z");
const DESCRIPTION = Array.from({ length: 70 }, () => "bloom").join(" ");

/** The tables a preview must leave byte-identical (AC-42). */
const CHECKED_TABLES = [
  "product",
  "product_tier",
  "product_translation",
  "country_price",
  "partner_catalog_mapping",
  "media_asset",
  "product_media",
  "review_attestation",
  "country",
  "feature_flag",
  "feature_flag_scope",
] as const;

describe.skipIf(server.url === undefined)(
  `the bulk upload's preview${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AdminRunner;
    let floristCode: string;
    const adminId = randomUUID();
    const user = { userId: adminId, roles: ["admin"] as string[] };

    async function checksums(): Promise<Record<string, string>> {
      const out: Record<string, string> = {};
      for (const table of CHECKED_TABLES) {
        const [row] = await scratch.sql.unsafe<{ sum: string | null }[]>(
          `SELECT md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS sum FROM public.${table} t`,
        );
        out[table] = row?.sum ?? "";
      }
      return out;
    }

    function csv(lines: readonly string[]): ReturnType<typeof parseImportFile> {
      return parseImportFile(
        new TextEncoder().encode(`${lines.join("\n")}\n`),
        "csv",
      );
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "catimport");
      let productId = "";
      let floristId = "";
      await scratch.sql.begin(async (tx) => {
        const plId = await make.country(tx, "PL");
        await tx`INSERT INTO users (id, email) VALUES (${adminId}, 'founder@example.test')`;
        await tx`INSERT INTO admin_profile (user_id, display_name) VALUES (${adminId}, 'Founder')`;
        await tx`INSERT INTO fx_rate (base_code, quote_code, rate_ppm, as_of, source)
                 VALUES ('EUR', 'PLN', 4250000, '2026-11-01', 'ecb')`;
        floristId = await make.partner(tx, plId, "onboarding");
        const [florist] = await tx<
          { code: string }[]
        >`SELECT code FROM fulfillment_partner WHERE id = ${floristId}`;
        floristCode = florist?.code ?? "";
        const [made] = await tx<{ id: string }[]>`
          INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                               price_tier, substitution_class, freshness_days, source)
          VALUES ('FO-BQ-850', 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 7, 'real')
          RETURNING id`;
        productId = made?.id ?? "";
        await tx`INSERT INTO product_tier (product_id, tier_key, label_key, stems, sort, is_default)
                 VALUES (${productId}, 'stems_15', 'catalog.tier.stems', 15, 0, true)`;
        await tx`INSERT INTO product_translation (product_id, locale_code, name, slug, description_md, translation_status)
                 VALUES (${productId}, 'en', 'Garden Hour', 'garden-hour', ${DESCRIPTION}, 'human')`;
        await tx`INSERT INTO country_price (product_id, country_id, tier_key, retail_minor,
                   currency_code, vat_rate_bp, active_from, source)
                 VALUES (${productId}, ${plId}, 'stems_15', 26900, 'PLN', 800, '2026-11-01', 'real')`;
      });
      await withoutTriggers(scratch.sql, async (tx) => {
        await tx`INSERT INTO partner_catalog_mapping (partner_id, product_id, tier_key, can_fulfil,
                   partner_payout_minor, currency_code)
                 VALUES (${floristId}, ${productId}, 'stems_15', true, 14900, 'PLN')`;
      });
      run = ((context, fn) =>
        scratch.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await tx`SELECT set_config('app.request_id', ${context.requestId ?? randomUUID()}, true)`;
          await asApp(tx, {
            role: "admin",
            ...(context.userId === undefined ? {} : { userId: context.userId }),
          });
          return fn(drizzleOver(tx, scratch.sql));
        })) as AdminRunner;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-44: a preview changes no checked table and writes one previewed row with its counts and hash", async () => {
      const parsed = csv([
        "sku,florist,size,size_default,florist_price,florist_currency,country,price,currency,name_en,description_en,product_type,primary_flower,colour_primary,style,price_tier,substitution_class,vase,freshness_days,partner_only",
        `FO-BQ-851,${floristCode},stems_15,yes,149.00,PLN,PL,,PLN,Morning Light,${DESCRIPTION},bouquet,roses,red,classic,classic,main_flower,no,7,no`,
        `FO-BQ-850,${floristCode},stems_15,,,,PL,279.00,PLN,,,,,,,,,,,`,
        `FO-BQ-850,${floristCode},stems_15,,,,PL,289.00,PLN,,,,,,,,,,,`,
      ]);
      if (!parsed.ok) throw new Error(parsed.refusal.code);
      const before = await checksums();
      const { id, plan } = await createImportPreview(
        user,
        parsed.parsed,
        { fileSha256: parsed.fileSha256, byteSize: parsed.byteSize },
        { run, now: () => NOW, environment: () => "test" },
      );
      expect(await checksums()).toEqual(before);
      expect(plan.rows.map((row) => row.outcome)).toEqual([
        "create",
        "error",
        "error",
      ]);
      const rows = await scratch.sql<
        {
          status: string;
          row_count: number;
          create_count: number;
          error_count: number;
          plan_hash: string;
          file_sha256: string;
        }[]
      >`SELECT status, row_count, create_count, error_count, plan_hash, file_sha256 FROM catalogue_import`;
      expect(rows).toEqual([
        {
          status: "previewed",
          row_count: 3,
          create_count: 1,
          error_count: 2,
          plan_hash: plan.hash,
          file_sha256: parsed.fileSha256,
        },
      ]);
      const [audit] = await scratch.sql<{ after: Record<string, unknown> }[]>`
        SELECT after FROM audit_log WHERE entity_table = 'catalogue_import' AND entity_id = ${id}`;
      expect(audit?.after["payload"]).toBe("[masked]");
      expect(JSON.stringify(audit)).not.toContain("Morning Light");
      const view = await importView(user, id, {
        run,
        now: () => NOW,
        environment: () => "test",
      });
      expect(view?.plan?.hash).toBe(plan.hash);
    });

    it("T-42: the florist's export, uploaded back unchanged, previews every row as skip", async () => {
      const exported = await exportFloristRows(user, floristCode, {
        run,
        now: () => NOW,
        environment: () => "test",
      });
      expect(
        exported.map((row) => [
          row["sku"],
          row["size"],
          row["country"],
          row["price"],
          row["florist_price"],
        ]),
      ).toEqual([["FO-BQ-850", "stems_15", "PL", "269.00", "149.00"]]);
      for (const format of ["csv", "xlsx"] as const) {
        const parsed = parseImportFile(
          buildImportFile({ format, rows: exported, instructions: [] }),
          format,
        );
        if (!parsed.ok) throw new Error(parsed.refusal.code);
        const { plan } = await createImportPreview(
          user,
          parsed.parsed,
          { fileSha256: parsed.fileSha256, byteSize: parsed.byteSize },
          { run, now: () => NOW, environment: () => "test" },
        );
        expect(plan.rows.map((row) => row.outcome)).toEqual(["skip"]);
      }
    });

    it("AC-47: 24 hours after upload the sweep nulls the payload, expires the preview and keeps the counts", async () => {
      await scratch.sql`UPDATE catalogue_import SET created_at = ${new Date(NOW.getTime() - 25 * 3_600_000).toISOString()}::timestamptz`;
      // One upload 23 hours old: inside the window, untouched.
      await scratch.sql`UPDATE catalogue_import SET created_at = ${new Date(NOW.getTime() - 23 * 3_600_000).toISOString()}::timestamptz WHERE row_count = 3`;
      await scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        await tx`SELECT set_config('app.audit_action', 'retention.sweep', true)`;
        await runRetentionSweep(
          {
            async execute(query: SQL) {
              const { sql, params } = dialect.sqlToQuery(query);
              return tx.unsafe(sql, params as never[]);
            },
          },
          { now: NOW, dryRun: false },
        );
      });
      const rows = await scratch.sql<
        { status: string; payload: unknown; row_count: number }[]
      >`
        SELECT status, payload, row_count FROM catalogue_import ORDER BY row_count DESC`;
      expect(
        rows.map((row) => [row.row_count, row.status, row.payload === null]),
      ).toEqual([
        [3, "previewed", false],
        [1, "expired", true],
        [1, "expired", true],
      ]);
    });
  },
);
