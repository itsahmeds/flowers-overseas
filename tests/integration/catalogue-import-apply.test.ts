/**
 * T-45, T-46 (writes), T-47, T-49 (audit) for the bulk upload's Apply (spec 012b AC-43, AC-44,
 * AC-45, AC-47; TASK-320).
 *
 * Against a throwaway local Postgres only (`probeLocalServer`). Each case uploads a file, builds
 * its preview with TASK-319's `createImportPreview`, then applies it with `applyImport` through a
 * runner that opens the transaction the way `withAdminContext` does (audit action, request id,
 * an empty reason). A fault is injected by a trigger on `country_price` that raises for one
 * amount, so the last planned write fails inside the database, not in a test hook; the fault
 * triggers stay for the file's life and go with its scratch database. Every guard stays on: the
 * live bouquet's price moves only by supersede.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { InMemoryStorage } from "../../src/lib/storage.ts";

import {
  addImportPhoto,
  applyImport,
  createImportPreview,
  importReport,
  saveImportReasons,
} from "../../src/modules/admin/catalogue-import.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import { parseImportFile } from "../../src/modules/catalog/index.ts";
import * as make from "./support/rows.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const NOW = new Date("2026-12-01T10:00:00Z");
const DESCRIPTION = Array.from({ length: 70 }, () => "bloom").join(" ");
const HEADER =
  "sku,florist,size,size_default,florist_price,florist_currency,country,price,currency,name_en,description_en,product_type,primary_flower,colour_primary,style,price_tier,substitution_class,vase,freshness_days,partner_only";

/** Every table an Apply may write, plus the ones it must never touch (AC-43, AC-45). */
const CHECKED_TABLES = [
  "product",
  "product_tier",
  "product_translation",
  "product_origin",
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
  `the bulk upload's Apply${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AdminRunner;
    let floristCode: string;
    const adminId = randomUUID();
    const user = { userId: adminId, roles: ["admin"] as string[] };
    const deps = (invalidated: string[][] = [], now = NOW) => ({
      run,
      now: () => now,
      environment: () => "test" as const,
      invalidate: async (tags: readonly string[]) => {
        invalidated.push([...tags]);
      },
    });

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

    /** A new bouquet's row: every required product column, the florist's price, a blank price. */
    function createRow(sku: string, name: string, price = ""): string {
      return `${sku},${floristCode},stems_15,yes,149.00,PLN,PL,${price},PLN,${name},${DESCRIPTION},bouquet,roses,red,classic,classic,main_flower,no,7,no`;
    }

    /** A price change of the live fixture bouquet. */
    function priceRow(price: string, currency = "PLN"): string {
      return `FO-BQ-850,${floristCode},stems_15,,,,PL,${price},${currency},,,,,,,,,,,`;
    }

    async function preview(
      lines: readonly string[],
      header = HEADER,
    ): Promise<{ id: string; hash: string; errors: number }> {
      const parsed = parseImportFile(
        new TextEncoder().encode(`${[header, ...lines].join("\n")}\n`),
        "csv",
      );
      if (!parsed.ok) throw new Error(parsed.refusal.code);
      const { id, plan } = await createImportPreview(
        user,
        parsed.parsed,
        { fileSha256: parsed.fileSha256, byteSize: parsed.byteSize },
        deps(),
      );
      if (process.env["DEBUG_PLAN"] !== undefined)
        console.log(JSON.stringify(plan.rows.map((row) => row.issues)));
      return { id, hash: plan.hash, errors: plan.counts.error };
    }

    /**
     * The live bouquet's open price closed on `from` and a new open row at `minor` from then: the
     * supersede `0044`'s guard allows on a product that has been on sale.
     */
    async function supersedeOpenPrice(minor: number, from: string) {
      await scratch.sql.begin(async (tx) => {
        const [closed] = await tx<{ id: string }[]>`
          UPDATE country_price SET active_to = ${from}::date
           WHERE active_to IS NULL
             AND product_id = (SELECT id FROM product WHERE sku = 'FO-BQ-850')
          RETURNING id`;
        await tx`INSERT INTO country_price (product_id, country_id, tier_key, retail_minor,
                   currency_code, vat_rate_bp, active_from, source)
                 SELECT product_id, country_id, tier_key, ${minor}, currency_code, vat_rate_bp,
                        ${from}::date, source
                   FROM country_price WHERE id = ${closed?.id ?? ""}`;
      });
    }

    async function openPrice(): Promise<number | undefined> {
      const [row] = await scratch.sql<{ minor: number }[]>`
        SELECT cp.retail_minor::int AS minor FROM country_price cp JOIN product p ON p.id = cp.product_id
         WHERE p.sku = 'FO-BQ-850' AND cp.active_to IS NULL`;
      return row?.minor;
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "catapply");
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
        await tx`UPDATE fulfillment_partner SET terms_version = '2026-10', terms_signed_at = '2026-10-20'
                  WHERE id = ${floristId}`;
        // It has been on sale (a price change supersedes, AC-19) and is a draft again:
        // `first_active_at` is kept from the insert, and the move back to draft keeps it.
        const [made] = await tx<{ id: string }[]>`
          INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                               price_tier, substitution_class, freshness_days, source,
                               status, first_active_at)
          VALUES ('FO-BQ-850', 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 7, 'real',
                  'active', '2026-11-01T00:00:00Z')
          RETURNING id`;
        productId = made?.id ?? "";
        await tx`UPDATE product SET status = 'draft' WHERE id = ${productId}`;
        await tx`INSERT INTO product_tier (product_id, tier_key, label_key, stems, sort, is_default)
                 VALUES (${productId}, 'stems_15', 'catalog.tier.stems', 15, 0, true)`;
        await tx`INSERT INTO product_translation (product_id, locale_code, name, slug, description_md, translation_status)
                 VALUES (${productId}, 'en', 'Garden Hour', 'garden-hour', ${DESCRIPTION}, 'human')`;
        await tx`INSERT INTO country_price (product_id, country_id, tier_key, retail_minor,
                   currency_code, vat_rate_bp, active_from, source)
                 VALUES (${productId}, ${plId}, 'stems_15', 26900, 'PLN', 800, '2026-11-01', 'real')`;
      });
      await scratch.sql`INSERT INTO partner_catalog_mapping (partner_id, product_id, tier_key,
                   can_fulfil, partner_payout_minor, currency_code)
                 VALUES (${floristId}, ${productId}, 'stems_15', true, 14900, 'PLN')`;
      run = ((context, fn) =>
        scratch.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await tx`SELECT set_config('app.audit_reason', ${context.reason ?? ""}, true)`;
          await asApp(tx, {
            role: "admin",
            ...(context.userId === undefined ? {} : { userId: context.userId }),
          });
          await tx`SELECT set_config('app.request_id', ${context.requestId ?? randomUUID()}, true)`;
          return fn(drizzleOver(tx, scratch.sql));
        })) as AdminRunner;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-45: a fault at the last planned write rolls every write back and names the row", async () => {
      await scratch.sql.unsafe(`
        CREATE FUNCTION test_fault() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'injected fault'; END $$;
        CREATE TRIGGER test_fault BEFORE INSERT ON public.country_price
          FOR EACH ROW WHEN (NEW.retail_minor = 27900) EXECUTE FUNCTION test_fault();`);
      const { id, hash } = await preview([
        createRow("FO-BQ-851", "Morning Light"),
        priceRow("279.00"),
      ]);
      const before = await checksums();
      const result = await applyImport(
        user,
        { importId: id, planHash: hash },
        deps(),
      );
      expect(result).toEqual({
        ok: false,
        reason: "fault",
        line: 3,
        sku: "FO-BQ-850",
      });
      expect(await checksums()).toEqual(before);
      const [row] = await scratch.sql<{ status: string }[]>`
        SELECT status FROM catalogue_import WHERE id = ${id}`;
      expect(row?.status).toBe("previewed");
    });

    it("T-45: a fault at row 137 of 150 new bouquets leaves nothing written", async () => {
      await scratch.sql.unsafe(`
        CREATE FUNCTION test_fault_sku() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'injected fault'; END $$;
        CREATE TRIGGER test_fault_sku BEFORE INSERT ON public.product
          FOR EACH ROW WHEN (NEW.sku = 'FO-BQ-835') EXECUTE FUNCTION test_fault_sku();`);
      const lines = Array.from({ length: 150 }, (_, index) =>
        createRow(
          `FO-BQ-${String(700 + index)}`,
          `Hour ${String(700 + index)}`,
        ),
      );
      const { id, hash, errors } = await preview(lines);
      expect(errors).toBe(0);
      const before = await checksums();
      expect(
        await applyImport(user, { importId: id, planHash: hash }, deps()),
      ).toEqual({ ok: false, reason: "fault", line: 137, sku: "FO-BQ-835" });
      expect(await checksums()).toEqual(before);
    }, 120_000);

    it("T-45: a product changed between preview and Apply makes Apply refuse with zero writes", async () => {
      const { id, hash } = await preview([priceRow("275.00")]);
      // Someone supersedes the bouquet's open price in the meantime.
      await supersedeOpenPrice(26800, "2026-11-02");
      const before = await checksums();
      const result = await applyImport(
        user,
        { importId: id, planHash: hash },
        deps(),
      );
      expect(result).toEqual({ ok: false, reason: "stale" });
      expect(await checksums()).toEqual(before);
      await supersedeOpenPrice(26900, "2026-11-03");
    });

    it("T-45: Apply at 24 hours plus one minute is refused as expired", async () => {
      const { id, hash } = await preview([priceRow("276.00")]);
      const [row] = await scratch.sql<{ created: string }[]>`
        SELECT created_at::text AS created FROM catalogue_import WHERE id = ${id}`;
      const late = new Date(
        new Date(row?.created ?? 0).getTime() + 24 * 3_600_000 + 60_000,
      );
      const result = await applyImport(
        user,
        { importId: id, planHash: hash },
        deps([], late),
      );
      expect(result).toEqual({ ok: false, reason: "expired" });
    });

    it("T-45, T-46: an error row (zero price, a currency the country does not use) blocks Apply", async () => {
      for (const line of [priceRow("0.00"), priceRow("279.00", "EUR")]) {
        const { id, hash, errors } = await preview([line]);
        expect(errors).toBe(1);
        const before = await checksums();
        expect(
          await applyImport(user, { importId: id, planHash: hash }, deps()),
        ).toEqual({ ok: false, reason: "blocked" });
        expect(await checksums()).toEqual(before);
      }
    });

    it("T-45, T-46: a change over 30 % on a live bouquet needs its reason, which lands on the audit row", async () => {
      const { id, hash } = await preview([priceRow("359.00")]);
      expect(
        await applyImport(user, { importId: id, planHash: hash }, deps()),
      ).toEqual({ ok: false, reason: "blocked" });
      expect(
        await saveImportReasons(
          user,
          id,
          { "price.change_over_30": "The florist's own price list" },
          run,
        ),
      ).toEqual({ ok: true });
      const invalidated: string[][] = [];
      const result = await applyImport(
        user,
        { importId: id, planHash: hash },
        deps(invalidated),
      );
      expect(result.ok).toBe(true);
      expect(await openPrice()).toBe(35900);
      const audit = await scratch.sql<{ reason: string | null }[]>`
        SELECT reason FROM audit_log
         WHERE request_id = ${result.ok ? result.requestId : ""} AND entity_table = 'country_price'
         ORDER BY at`;
      expect(audit.map((row) => row.reason)).toEqual([
        "The florist's own price list",
        "The florist's own price list",
      ]);
      // One invalidate, with the live bouquet's price tags.
      expect(invalidated).toHaveLength(1);
      expect(invalidated[0]).toEqual(result.ok ? result.tags : []);
      expect(invalidated[0]?.some((tag) => tag.includes("FO-BQ-850"))).toBe(
        true,
      );
    });

    it("T-45, T-46, T-47, T-49: Apply writes through supersede and the slice A commands, once", async () => {
      // Today's change above landed on 2026-12-01: move it back a day so another is allowed.
      await scratch.sql.begin(async (tx) => {
        await tx`UPDATE country_price SET active_from = active_from - 1
                  WHERE active_from = '2026-12-01'`;
        await tx`UPDATE country_price SET active_to = active_to - 1
                  WHERE active_to = '2026-12-01'`;
      });
      const { id, hash } = await preview([
        createRow("FO-BQ-852", "Evening Light"),
        priceRow("369.00"),
      ]);
      const countryBefore = await checksums();
      const invalidated: string[][] = [];
      const result = await applyImport(
        user,
        { importId: id, planHash: hash },
        deps(invalidated),
      );
      if (!result.ok) throw new Error(`apply refused: ${result.reason}`);
      expect(result.created).toBe(1);
      // The new bouquet: a draft, real, with its florist's mapping and the suggested price.
      const [created] = await scratch.sql<
        {
          status: string;
          source: string;
          payout: number;
          price: number;
          origin: string;
        }[]
      >`
        SELECT p.status, p.source, m.partner_payout_minor::int AS payout,
               cp.retail_minor::int AS price, o.source AS origin
          FROM product p
          JOIN partner_catalog_mapping m ON m.product_id = p.id
          JOIN country_price cp ON cp.product_id = p.id AND cp.active_to IS NULL
          JOIN product_origin o ON o.product_id = p.id
         WHERE p.sku = 'FO-BQ-852'`;
      // 149.00 / 0.60 = 248.33, plus 8 % VAT = 268.20, rounded up to the złoty: 269.00.
      expect(created).toEqual({
        status: "draft",
        source: "real",
        payout: 14900,
        price: 26900,
        origin: "import",
      });
      // The live bouquet: superseded, the old row's amount untouched, status unchanged.
      const rows = await scratch.sql<
        { minor: number; from: string; to: string | null }[]
      >`
        SELECT cp.retail_minor::int AS minor, to_char(cp.active_from, 'YYYY-MM-DD') AS from,
               to_char(cp.active_to, 'YYYY-MM-DD') AS to
          FROM country_price cp JOIN product p ON p.id = cp.product_id
         WHERE p.sku = 'FO-BQ-850' AND (cp.active_to IS NULL OR cp.active_to = '2026-12-01')`;
      expect(rows).toEqual(
        expect.arrayContaining([
          { minor: 35900, from: "2026-11-30", to: "2026-12-01" },
          { minor: 36900, from: "2026-12-01", to: null },
        ]),
      );
      const [status] = await scratch.sql<{ status: string }[]>`
        SELECT status FROM product WHERE sku = 'FO-BQ-850'`;
      expect(status?.status).toBe("draft");
      // Country, flags and the ledger are byte-identical (AC-45).
      const after = await checksums();
      for (const table of [
        "country",
        "feature_flag",
        "feature_flag_scope",
        "review_attestation",
        "media_asset",
      ] as const) {
        expect(after[table]).toBe(countryBefore[table]);
      }
      // One invalidate: the live bouquet's tags only, none of the new draft's.
      expect(invalidated).toHaveLength(1);
      expect(invalidated[0]?.some((tag) => tag.includes("FO-BQ-850"))).toBe(
        true,
      );
      expect(invalidated[0]?.some((tag) => tag.includes("FO-BQ-852"))).toBe(
        false,
      );
      // Every entity row written carries Apply's request id, stored on the import (AC-47).
      const [stored] = await scratch.sql<{ rid: string; status: string }[]>`
        SELECT apply_request_id AS rid, status FROM catalogue_import WHERE id = ${id}`;
      expect(stored).toEqual({ rid: result.requestId, status: "applied" });
      const audited = await scratch.sql<{ table: string }[]>`
        SELECT DISTINCT entity_table AS table FROM audit_log WHERE request_id = ${result.requestId}
         ORDER BY 1`;
      expect(audited.map((row) => row.table)).toEqual(
        expect.arrayContaining([
          "catalogue_import",
          "country_price",
          "partner_catalog_mapping",
          "product",
          "product_tier",
          "product_translation",
        ]),
      );
      const report = await importReport(user, id, run);
      expect(report?.created).toEqual(["FO-BQ-852"]);
      expect(
        report?.prices.map((price) => [price.sku, price.amountMinor]),
      ).toEqual([
        ["FO-BQ-850", 36900],
        ["FO-BQ-852", 26900],
      ]);
      expect(report?.unreviewed).toEqual(
        expect.arrayContaining([{ sku: "FO-BQ-852", locale: "en" }]),
      );
      // Applying twice: refused, nothing written.
      const again = await checksums();
      expect(
        await applyImport(user, { importId: id, planHash: hash }, deps()),
      ).toEqual({ ok: false, reason: "applied" });
      expect(await checksums()).toEqual(again);
    });

    it("T-45: a drafts-only file calls no invalidate; two admins applying at once write it once", async () => {
      const { id, hash } = await preview([
        createRow("FO-BQ-853", "Quiet Hour"),
      ]);
      const invalidated: string[][] = [];
      const results = await Promise.all([
        applyImport(user, { importId: id, planHash: hash }, deps(invalidated)),
        applyImport(user, { importId: id, planHash: hash }, deps(invalidated)),
      ]);
      expect(results.map((item) => item.ok).sort()).toEqual([false, true]);
      expect(results.find((item) => !item.ok)).toEqual({
        ok: false,
        reason: "applied",
      });
      expect(invalidated).toEqual([]);
      const [count] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM product WHERE sku = 'FO-BQ-853'`;
      expect(count?.n).toBe(1);
      // The same file again: every row unchanged, nothing written, no duplicate.
      const second = await preview([createRow("FO-BQ-853", "Quiet Hour")]);
      const before = await checksums();
      const result = await applyImport(
        user,
        { importId: second.id, planHash: second.hash },
        deps(invalidated),
      );
      expect(result.ok).toBe(true);
      expect(await checksums()).toEqual(before);
      expect(invalidated).toEqual([]);
    });

    it("T-50: the photo step matches files by name, stores the florist's pending photos, fetches nothing", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");
      const header = `${HEADER},primary_photo,primary_alt_en`;
      const photoRow = (sku: string, name: string, photo: string, alt = "") =>
        `${createRow(sku, name)},${photo},${alt}`;
      const { id, hash } = await preview(
        [
          photoRow(
            "FO-BQ-860",
            "Rose Hour",
            "Róża.jpg",
            "Red roses in a round bouquet",
          ),
          photoRow("FO-BQ-861", "Tulip Hour", "shared.jpg"),
          photoRow("FO-BQ-862", "Lily Hour", "shared.jpg"),
        ],
        header,
      );
      const storage = new InMemoryStorage();
      const puts: string[] = [];
      const recording = Object.assign(
        Object.create(storage) as InMemoryStorage,
        {
          put: (input: Parameters<InMemoryStorage["put"]>[0]) => {
            puts.push(input.objectKey);
            return storage.put(input);
          },
        },
      );
      const media = {
        store: () => Promise.resolve({ storage: recording, bucket: "fo-test" }),
        enqueueDerive: () => Promise.resolve(),
        invalidate: () => Promise.resolve(),
      };
      const photo = (name: string, bytes: Uint8Array) =>
        addImportPhoto(user, id, name, bytes, { ...deps(), media });
      const jpeg = new Uint8Array(
        await sharp({
          create: {
            width: 1200,
            height: 800,
            channels: 3,
            background: { r: 200, g: 20, b: 60 },
          },
        })
          .jpeg()
          .toBuffer(),
      );
      // Before Apply the step is closed.
      expect(await photo("Róża.jpg", jpeg)).toEqual({
        ok: false,
        reason: "closed",
      });
      expect(
        (await applyImport(user, { importId: id, planHash: hash }, deps())).ok,
      ).toBe(true);
      // Another case and the decomposed form of the same name still match.
      const matched = await photo("RO\u0301Z\u0307A.JPG", jpeg);
      if (!matched.ok) throw new Error(matched.reason);
      expect(matched).toMatchObject({
        ok: true,
        sku: "FO-BQ-860",
        alts: ["en"],
      });
      const [asset] = await scratch.sql<
        {
          source: string;
          licence: string;
          state: string;
          primary: boolean;
          alt: string;
          florist: string;
        }[]
      >`
        SELECT a.source, a.licence, a.review_state AS state, pm.is_primary AS primary, t.alt,
               fp.code AS florist
          FROM media_asset a
          JOIN product_media pm ON pm.media_asset_id = a.id
          JOIN product_media_alt t ON t.product_media_id = pm.id
          JOIN fulfillment_partner fp ON fp.id = a.supplier_partner_id
         WHERE a.id = ${matched.assetId}`;
      expect(asset).toEqual({
        source: "partner",
        licence: "2026-10",
        state: "pending",
        primary: false,
        alt: "Red roses in a round bouquet",
        florist: floristCode,
      });
      expect(await photo("IMG_2041.jpg", jpeg)).toEqual({
        ok: false,
        reason: "unmatched",
      });
      expect(await photo("SHARED.jpg", jpeg)).toEqual({
        ok: false,
        reason: "ambiguous",
        skus: ["FO-BQ-861", "FO-BQ-862"],
      });
      const svg = new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg"/>',
      );
      expect(await photo("Róża.jpg", svg)).toEqual({
        ok: false,
        reason: "type",
      });
      expect(puts).toHaveLength(1);
      // After the purge the step is closed.
      await scratch.sql`UPDATE catalogue_import SET payload = NULL WHERE id = ${id}`;
      expect(await photo("Róża.jpg", jpeg)).toEqual({
        ok: false,
        reason: "closed",
      });
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    });
  },
);
