/**
 * Spec 030b supply on migrated PG16 scratch databases, never the shared database (§14.2 B, §14.3;
 * AC-25, AC-43, AC-45, AC-49, AC-50, AC-51, AC-57; TASK-443):
 *
 *  - AC-45: product P (sizes S and M, open PL prices) mapped by A (active, Warsaw), B (active,
 *    Kraków, S only), C (paused), D (demo) and E (active, cannot make): one line per mapping, the
 *    reasons in order, and A's figures equal `mappingMarginRow` for the same inputs;
 *  - AC-49: the matrix read issues the same number of statements, at most 6, for 10 and 300
 *    products;
 *  - AC-25: a price changed twice shows two history entries with the before and after amounts;
 *  - AC-50: the PL CSV has the configured header, one record per mapping, one audit row, and two
 *    downloads are byte-identical;
 *  - AC-51: the supplier save writes `supplier_save`; `setProductOrigin` refuses not mapped, a demo
 *    florist under production, a stale version; `null` deletes; each write one audit row;
 *  - AC-43: `product_origin` under `partner`, `customer` and `public` reads nothing and refuses an
 *    insert; `app_build` has no grant;
 *  - AC-57: the backfill writes rows exactly for real products with one non-demo florist; the
 *    clean round trip; the guarded down file with one non-backfill row.
 */
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { SUPPLY_CONFIG } from "@/config/finance";
import type { DbTransaction } from "@/lib/db";
import {
  type CatalogueDeps,
  saveProduct,
  setProductOrigin,
} from "@/modules/admin";
import { mappingMarginRow } from "@/modules/admin/finance";
import {
  exportSupplyCsv,
  partnerPriceHistory,
  productSuppliers,
  supplyMatrix,
} from "@/modules/admin/supply";

import { readCatalogue } from "../../scripts/db-check-live.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import * as make from "./support/rows.ts";
import {
  MIGRATE_LOCK,
  asApp,
  pgFailure,
  probeLocalServer,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const MIGRATIONS = resolve(import.meta.dirname, "../../db/migrations");
const FORWARD = readdirSync(MIGRATIONS)
  .filter(
    (name) => /^\d{4}_.+\.sql$/u.test(name) && !name.endsWith(".down.sql"),
  )
  .sort();
const MINE = FORWARD.find((name) => name.endsWith("_product_origin.sql")) ?? "";
const MY_VERSION = MINE.slice(0, 4);
const BEFORE = FORWARD[FORWARD.indexOf(MINE) - 1]?.slice(0, 4) ?? "";
const TODAY = "2026-11-28";

function adminRun(scratch: ScratchDatabase): AdminRunner {
  return ((context, fn) =>
    scratch.sql.begin(async (tx) => {
      await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
      await tx`SELECT set_config('app.audit_reason', ${context.reason ?? ""}, true)`;
      await asApp(tx, {
        role: "admin",
        ...(context.userId === undefined ? {} : { userId: context.userId }),
      });
      return fn(drizzleOver(tx, scratch.sql));
    })) as AdminRunner;
}

let skuCounter = 100;
const nextSku = (): string => {
  skuCounter += 1;
  return `FO-BQ-${String(skuCounter)}`;
};

async function product(
  tx: Tx,
  options: { source?: "real" | "seed"; tiers?: readonly string[] } = {},
): Promise<string> {
  const sku = nextSku();
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                         price_tier, substitution_class, freshness_days, source, status)
    VALUES (${sku}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5,
            ${options.source ?? "real"}, 'active')
    RETURNING id`;
  const id = row?.id ?? "";
  for (const [index, tier] of (options.tiers ?? ["size_s"]).entries()) {
    await tx`INSERT INTO product_tier (product_id, tier_key, label_key, sort, is_default)
             VALUES (${id}, ${tier}, ${`catalog.tier.size.${tier.slice(5)}`}, ${index}, ${index === 0})`;
  }
  return id;
}

async function mapping(
  tx: Tx,
  partnerId: string,
  productId: string,
  tier: string,
  payout: number,
  canFulfil = true,
): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO partner_catalog_mapping (partner_id, product_id, tier_key, can_fulfil,
                                         partner_payout_minor, currency_code)
    VALUES (${partnerId}, ${productId}, ${tier}, ${canFulfil}, ${payout}, 'PLN')
    RETURNING id`;
  return row?.id ?? "";
}

async function city(tx: Tx, countryId: string, name: string): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
  const id = row?.id ?? "";
  await tx`INSERT INTO city_translation (city_id, country_id, locale_code, name, slug)
           VALUES (${id}, ${countryId}, 'en', ${name}, ${make.unique("city-")})`;
  return id;
}

async function codeOf(sql: Sql, partnerId: string): Promise<string> {
  const [row] = await sql<{ code: string }[]>`
    SELECT code FROM fulfillment_partner WHERE id = ${partnerId}`;
  return row?.code ?? "";
}

describe.skipIf(server.url === undefined)(
  `spec 030b supply${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AdminRunner;
    let plId = "";
    let warsaw = "";
    const adminId = randomUUID();
    const actor = { userId: adminId, requestId: "it-supply" };
    const ids = { a: "", b: "", c: "", d: "", e: "", p: "", aSmall: "" };

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "supply");
      run = adminRun(scratch);
      await scratch.sql.begin(async (tx) => {
        plId = await make.country(tx, "PL");
        await tx`INSERT INTO users (id, email) VALUES (${adminId}, 'founder@example.test')`;
        await tx`INSERT INTO fx_rate (base_code, quote_code, rate_ppm, as_of, source)
                 VALUES ('EUR', 'PLN', 4250000, '2026-11-27', 'ecb')`;
        warsaw = await city(tx, plId, "Warszawa");
        const krakow = await city(tx, plId, "Kraków");
        ids.a = await make.partner(tx, plId, "active");
        ids.b = await make.partner(tx, plId, "active");
        ids.c = await make.partner(tx, plId, "paused");
        ids.d = await make.partner(tx, plId, "demo");
        ids.e = await make.partner(tx, plId, "active");
        for (const [partnerId, cityId] of [
          [ids.a, warsaw],
          [ids.b, krakow],
          [ids.c, warsaw],
          [ids.d, warsaw],
          [ids.e, warsaw],
        ] as const) {
          await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${partnerId}, ${cityId})`;
        }
        ids.p = await product(tx, { tiers: ["size_s", "size_m"] });
        await tx`INSERT INTO product_translation (product_id, locale_code, name, slug)
                 VALUES (${ids.p}, 'en', 'Peony Hour', 'peony-hour')`;
        await tx`INSERT INTO country_price (product_id, country_id, tier_key, retail_minor,
                   currency_code, vat_rate_bp, active_from)
                 VALUES (${ids.p}, ${plId}, 'size_s', 20000, 'PLN', 800, '2026-10-01'),
                        (${ids.p}, ${plId}, 'size_m', 25000, 'PLN', 800, '2026-10-01')`;
        ids.aSmall = await mapping(tx, ids.a, ids.p, "size_s", 10000);
        await mapping(tx, ids.a, ids.p, "size_m", 12000);
        await mapping(tx, ids.b, ids.p, "size_s", 11000);
        await mapping(tx, ids.c, ids.p, "size_s", 9000);
        await mapping(tx, ids.d, ids.p, "size_s", 9000);
        await mapping(tx, ids.e, ids.p, "size_s", 9000, false);
      });
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("AC-45: one line per mapping, the reasons in order, A's figures equal mappingMarginRow", async () => {
      const lines = await run(
        { action: "supply.view", userId: adminId },
        (db) => productSuppliers(db, ids.p, true, true, TODAY),
      );
      const codes = Object.fromEntries(
        Object.entries(ids).map(([key, id]) => [id, key]),
      );
      expect(
        lines.map((line) => [
          codes[line.partner.id],
          line.tierKey,
          line.countries.map((c) => c.cell.reason),
        ]),
      ).toEqual(
        expect.arrayContaining([
          ["a", "size_s", [null]],
          ["a", "size_m", [null]],
          ["b", "size_s", [null]],
          ["c", "size_s", ["not_active"]],
          ["d", "size_s", ["demo"]],
          ["e", "size_s", ["cannot_make"]],
        ]),
      );
      expect(lines).toHaveLength(6);
      const aSmall = lines.find(
        (line) => line.partner.id === ids.a && line.tierKey === "size_s",
      );
      expect(aSmall?.countries[0]?.cell.figures).toEqual(
        mappingMarginRow(
          {
            partnerCode: await codeOf(scratch.sql, ids.a),
            payoutMinor: 10000,
            currency: "PLN",
          },
          { grossMinor: 20000, currency: "PLN", vatRateBp: 800 },
          { base: "EUR", asOf: "2026-11-27", ratePpm: { PLN: 4250000 } },
        ),
      );
      const ops = await run({ action: "supply.view", userId: adminId }, (db) =>
        productSuppliers(db, ids.p, false, false, TODAY),
      );
      expect(ops.every((line) => line.partner.status !== "demo")).toBe(true);
      expect(
        ops.flatMap((l) => l.countries).every((c) => c.cell.figures === null),
      ).toBe(true);
    });

    it("AC-49: the matrix read issues the same statements, at most 6, for 10 and 300 products", async () => {
      async function count(): Promise<number> {
        let statements = 0;
        await run({ action: "supply.view", userId: adminId }, async (db) => {
          const counting = {
            execute: ((query: Parameters<DbTransaction["execute"]>[0]) => {
              statements += 1;
              return db.execute(query);
            }) as DbTransaction["execute"],
          };
          const view = await supplyMatrix(
            counting,
            { country: "PL", status: ["active", "draft"], includeDemo: false },
            true,
            TODAY,
          );
          expect(view.matrix?.rows.length).toBeGreaterThan(0);
        });
        return statements;
      }
      await scratch.sql.begin(async (tx) => {
        for (let i = 0; i < 8; i += 1) {
          const id = await product(tx);
          await mapping(tx, ids.a, id, "size_s", 9000);
        }
      });
      const ten = await count();
      await scratch.sql.begin(async (tx) => {
        for (let i = 0; i < 290; i += 1) {
          const id = await product(tx);
          await mapping(tx, ids.b, id, "size_s", 9000);
        }
      });
      const many = await count();
      expect(ten).toBeLessThanOrEqual(6);
      expect(many).toBe(ten);
    }, 120_000);

    it("AC-25: a price changed twice shows two entries with before and after", async () => {
      for (const payout of [10500, 11000]) {
        await run({ action: "partners.mapping_save", userId: adminId }, (db) =>
          db.execute(
            sql`UPDATE partner_catalog_mapping SET partner_payout_minor = ${payout}
                 WHERE id = ${ids.aSmall}`,
          ),
        );
      }
      const history = await run(
        { action: "supply.view", userId: adminId },
        (db) => partnerPriceHistory(db, ids.a),
      );
      expect(
        history.map((h) => [h.tierKey, h.beforeMinor, h.afterMinor]),
      ).toEqual([
        ["size_s", 10500, 11000],
        ["size_s", 10000, 10500],
      ]);
    });

    it("AC-50: header, one record per mapping, one audit row, byte-identical", async () => {
      const audits = async () =>
        (
          await scratch.sql<{ n: number }[]>`
            SELECT count(*)::int AS n FROM audit_log
             WHERE entity_table = 'supply_export' AND entity_id = 'PL'`
        )[0]?.n ?? 0;
      const before = await audits();
      const first = await exportSupplyCsv(
        actor,
        { country: "PL", includeDemo: false },
        TODAY,
        run,
      );
      expect(await audits()).toBe(before + 1);
      const second = await exportSupplyCsv(
        actor,
        { country: "PL", includeDemo: false },
        TODAY,
        run,
      );
      expect(second?.body).toBe(first?.body);
      const lines = (first?.body ?? "").split("\r\n");
      expect(lines[0]).toBe(SUPPLY_CONFIG.csvHeader.join(","));
      const peony = lines.filter((line) => line.includes("Peony Hour"));
      // A S and M, B S, C S, E S (D is demo and left out).
      expect(peony).toHaveLength(5);
      expect(first?.body).not.toContain("Test Florist");
      expect(first?.body).not.toContain("florist@example.test");
    });

    describe("AC-51: origin", () => {
      const deps = (environment = "staging"): Partial<CatalogueDeps> => ({
        run,
        invalidate: () => Promise.resolve(),
        now: () => new Date(`${TODAY}T10:00:00Z`),
        environment: () => environment as never,
      });
      const admin = {
        userId: adminId,
        requestId: "it-origin",
        roles: ["admin"],
      };
      const origin = async (productId: string) =>
        (
          await scratch.sql<
            { partner_id: string; source: string; updated_at: string }[]
          >`SELECT partner_id, source,
                   to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at
              FROM product_origin WHERE product_id = ${productId}`
        )[0];
      const auditRows = async (productId: string) =>
        (
          await scratch.sql<{ n: number }[]>`
            SELECT count(*)::int AS n FROM audit_log
             WHERE entity_table = 'product_origin' AND entity_id = ${productId}`
        )[0]?.n ?? 0;

      it("a new product saved with a supplier florist writes one supplier_save row", async () => {
        const saved = await saveProduct(
          admin,
          {
            sku: nextSku(),
            productType: "bouquet",
            primaryFlower: "roses",
            colourPrimary: "red",
            style: "classic",
            priceTier: "classic",
            substitutionClass: "main_flower",
            vaseIncluded: false,
            stemCount: null,
            freshnessDays: 7,
            partnerOnly: false,
            supplier: {
              partnerId: ids.a,
              payouts: [{ tierKey: null, payoutText: "99" }],
            },
          },
          deps(),
        );
        expect(saved.ok).toBe(true);
        const productId = saved.ok ? saved.value.productId : "";
        expect(await origin(productId)).toMatchObject({
          partner_id: ids.a,
          source: "supplier_save",
        });
        expect(await auditRows(productId)).toBe(1);
      });

      it("refuses a florist with no mapping, a demo florist in production, a stale version; null deletes", async () => {
        const productId = await scratch.sql.begin((tx) => product(tx));
        await scratch.sql.begin(async (tx) => {
          await mapping(tx, ids.d, productId, "size_s", 9000);
          await mapping(tx, ids.b, productId, "size_s", 9000);
        });
        expect(
          await setProductOrigin(
            admin,
            { productId, partnerId: ids.a, expectedUpdatedAt: null },
            deps(),
          ),
        ).toMatchObject({ ok: false, reason: "origin_not_mapped" });
        expect(
          await setProductOrigin(
            admin,
            { productId, partnerId: ids.d, expectedUpdatedAt: null },
            deps("production"),
          ),
        ).toMatchObject({ ok: false, reason: "origin_demo" });
        expect(await origin(productId)).toBeUndefined();
        expect(await auditRows(productId)).toBe(0);

        expect(
          await setProductOrigin(
            admin,
            { productId, partnerId: ids.b, expectedUpdatedAt: null },
            deps(),
          ),
        ).toMatchObject({ ok: true });
        const set = await origin(productId);
        expect(set).toMatchObject({ partner_id: ids.b, source: "admin" });
        expect(await auditRows(productId)).toBe(1);

        expect(
          await setProductOrigin(
            admin,
            { productId, partnerId: null, expectedUpdatedAt: null },
            deps(),
          ),
        ).toMatchObject({ ok: false, reason: "conflict" });
        expect(
          await setProductOrigin(
            admin,
            {
              productId,
              partnerId: null,
              expectedUpdatedAt: set?.updated_at ?? null,
            },
            deps(),
          ),
        ).toMatchObject({ ok: true });
        expect(await origin(productId)).toBeUndefined();
        expect(await auditRows(productId)).toBe(2);
      });
    });

    it("AC-43: partner, customer and public read nothing and cannot insert; app_build has no grant", async () => {
      for (const role of ["partner", "customer", "public"] as const) {
        const seen = await scratch.sql.begin(async (tx) => {
          await asApp(tx, { role, partnerIds: [ids.a] });
          return tx<
            { n: number }[]
          >`SELECT count(*)::int AS n FROM product_origin`;
        });
        expect(seen[0]?.n, role).toBe(0);
        const failure = await scratch.sql.begin(async (tx) => {
          await asApp(tx, { role, partnerIds: [ids.a] });
          return pgFailure(
            tx,
            (
              sp,
            ) => sp`INSERT INTO product_origin (product_id, partner_id, source)
                       VALUES (${ids.p}, ${ids.a}, 'backfill')`,
          );
        });
        expect(failure.code, role).toBe("42501");
      }
      const [grant] = await scratch.sql<{ ok: boolean }[]>`
        SELECT has_table_privilege('app_build', 'public.product_origin', 'SELECT') AS ok`;
      expect(grant?.ok).toBe(false);
      const staff = await scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "admin", userId: adminId });
        return tx<
          { n: number }[]
        >`SELECT count(*)::int AS n FROM product_origin`;
      });
      expect(staff[0]?.n).toBeGreaterThan(0);
    });

    it("keeps warsaw coverage named in the line", async () => {
      const lines = await run(
        { action: "supply.view", userId: adminId },
        (db) => productSuppliers(db, ids.p, false, false, TODAY),
      );
      const a = lines.find((line) => line.partner.id === ids.a);
      expect(a?.coverage).toEqual([
        { partnerId: ids.a, iso2: "PL", areas: 1, names: ["Warszawa"] },
      ]);
      expect(warsaw).not.toBe("");
    });
  },
);

/* ---------------------------------------------------------------------------------------- */
/* AC-57: backfill, round trip and the guarded down file, on databases of their own          */
/* ---------------------------------------------------------------------------------------- */

describe.skipIf(server.url === undefined)(
  `0048_product_origin migration (AC-51 backfill, AC-57)${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let fresh: ScratchDatabase;

    async function locked<T>(fn: () => Promise<T>): Promise<T> {
      const admin = postgres(server.url as string, {
        max: 1,
        onnotice: () => undefined,
      });
      await admin`SELECT pg_advisory_lock(${MIGRATE_LOCK})`;
      try {
        return await fn();
      } finally {
        await admin`SELECT pg_advisory_unlock(${MIGRATE_LOCK})`;
        await admin.end({ timeout: 5 });
      }
    }

    async function down(db: ScratchDatabase): Promise<string> {
      try {
        await locked(() => runner(db.url, ["--down", "--to", BEFORE]));
        return "rolled back";
      } catch (error) {
        const stderr = (error as { stderr?: string }).stderr ?? "";
        return `${stderr} ${error instanceof Error ? error.message : String(error)}`;
      }
    }

    beforeAll(async () => {
      fresh = await scratchDatabase(server.url as string, "origin_rb", {
        migrate: false,
      });
    }, 600_000);

    afterAll(async () => {
      await fresh.drop();
    });

    it("backfills exactly the real products with one non-demo florist; round trip; guard", async () => {
      expect(MY_VERSION).toBe("0048");
      const later = FORWARD.filter((name) => name.slice(0, 4) >= MY_VERSION);
      await fresh.sql.unsafe(
        `CREATE TABLE public.schema_migrations (
           version text PRIMARY KEY, name text NOT NULL,
           applied_at timestamptz NOT NULL DEFAULT now())`,
      );
      for (const name of later) {
        await fresh.sql`INSERT INTO public.schema_migrations (version, name)
                        VALUES (${name.slice(0, 4)}, ${name.slice(5, -4)})`;
      }
      await locked(() => runner(fresh.url));
      const before = await readCatalogue(fresh.sql);

      const fixture = await fresh.sql.begin(async (tx) => {
        const countryId = await make.country(tx, "PL");
        const one = await make.partner(tx, countryId, "active");
        const two = await make.partner(tx, countryId, "active");
        const demo = await make.partner(tx, countryId, "demo");
        const sized = await product(tx, { tiers: ["size_s", "size_m"] });
        await mapping(tx, one, sized, "size_s", 9000);
        await mapping(tx, one, sized, "size_m", 9900);
        const shared = await product(tx);
        await mapping(tx, one, shared, "size_s", 9000);
        await mapping(tx, two, shared, "size_s", 9000);
        const seeded = await product(tx, { source: "seed" });
        await mapping(tx, one, seeded, "size_s", 9000);
        const withDemo = await product(tx);
        await mapping(tx, two, withDemo, "size_s", 9000);
        await mapping(tx, demo, withDemo, "size_s", 9000);
        const onlyDemo = await product(tx);
        await mapping(tx, demo, onlyDemo, "size_s", 9000);
        return { one, two, sized, withDemo };
      });

      await fresh.sql`DELETE FROM public.schema_migrations WHERE version >= ${MY_VERSION}`;
      await locked(() => runner(fresh.url));
      const withMine = await readCatalogue(fresh.sql);
      const backfilled = await fresh.sql<
        { product_id: string; partner_id: string; source: string }[]
      >`SELECT product_id, partner_id, source FROM product_origin ORDER BY product_id`;
      expect(
        backfilled.map((row) => [row.product_id, row.partner_id, row.source]),
      ).toEqual(
        [
          [fixture.sized, fixture.one, "backfill"],
          [fixture.withDemo, fixture.two, "backfill"],
        ].sort((a, b) => ((a[0] ?? "") < (b[0] ?? "") ? -1 : 1)),
      );

      // A backfilled row is derivable: the down file deletes it and restores the catalogue.
      expect(await down(fresh)).toBe("rolled back");
      expect(await readCatalogue(fresh.sql)).toEqual(before);
      await locked(() => runner(fresh.url));
      expect(await readCatalogue(fresh.sql)).toEqual(withMine);

      // A chosen origin is not: the guard raises and nothing changes. The later migrations roll
      // back first, so "nothing" is measured at this version (TASK-434).
      await locked(() => runner(fresh.url, ["--down", "--to", MY_VERSION]));
      const atMine = await readCatalogue(fresh.sql);
      const userId = randomUUID();
      await fresh.sql`INSERT INTO users (id, email) VALUES (${userId}, 'rb-origin@example.test')`;
      await fresh.sql`UPDATE product_origin SET source = 'admin', set_by = ${userId}
                      WHERE product_id = ${fixture.sized}`;
      const [rowsBefore] = await fresh.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM product_origin`;
      expect(await down(fresh)).toContain(
        "PRODUCT_ORIGIN_ROLLBACK_ROWS_IN_USE",
      );
      expect(await readCatalogue(fresh.sql)).toEqual(atMine);
      const [rowsAfter] = await fresh.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM product_origin`;
      expect(rowsAfter?.n).toBe(rowsBefore?.n);
    }, 600_000);
  },
);
