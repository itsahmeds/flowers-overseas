/**
 * Coverage and go-live against a migrated PG16 (spec 004 §14 A-founder-2026-10-24a item 12,
 * AC-113, AC-86's admin clause; T-119 and T-92's admin part, integration halves; TASK-396).
 *
 *  - the matrix's cells are active linked florists with coverage there: a demo or paused florist,
 *    or a mapping that cannot fulfil, does not count; the waitlist counts are confirmed and still
 *    subscribed rows only;
 *  - `goLivePreflight`'s "Core range in {country}" with 0, 1 and 2 florists per core product;
 *  - a typed-code flip past a failing core range goes live and the audit row records the override;
 *  - `setCoreRank`: the 8 to 12 rule, a taken rank, `ops` refused, one audit row, the tags once;
 *  - `setCountrySortWeight`: one audit row, the tags once, a refused input writes nothing.
 *
 * Fixture writes run with row triggers off (`withoutTriggers`); every assertion runs with them
 * on. Runs on a throwaway local server only, never `.env.local`.
 */
import { randomBytes, randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { commandTags } from "../../src/lib/command-tags.ts";
import {
  setCoreRank,
  setCountrySortWeight,
} from "../../src/modules/admin/commerce-order.ts";
import {
  type CountryStatusDeps,
  type PreflightSources,
  goLivePreflight,
  setCountryStatus,
} from "../../src/modules/admin/countries.ts";
import { coverageView } from "../../src/modules/admin/coverage.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";
import * as make from "./support/rows.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
  withoutTriggers,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const SOURCES: PreflightSources = {
  corridorReviewed: () => true,
  sanctioned: () => false,
};

/** The eight core products (ranks 1 to 8) and one product outside the core range. */
const CORE = Array.from(
  { length: 8 },
  (_, index) => `FO-BQ-90${String(index + 1)}`,
);
const OTHER = "FO-BQ-909";

async function product(
  tx: Tx,
  sku: string,
  coreRank: number | null,
): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                         substitution_class, freshness_days, status, core_rank)
    VALUES (${sku}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5, 'active',
            ${coreRank})
    RETURNING id`;
  return row?.id ?? "";
}

async function countryWithCity(
  tx: Tx,
  iso2: string,
): Promise<{ countryId: string; cityId: string }> {
  const [country] = await tx<{ id: string }[]>`
    INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone, same_day_cutoff_local,
                         delivery_days, sunday_delivery, supply_model, status)
    VALUES (${iso2}, 'PLN', 800, 'Europe/Warsaw', '14:00', '{1,2,3,4,5,6}', 'none', 'principal',
            'demo')
    RETURNING id`;
  const countryId = country?.id ?? "";
  const [city] = await tx<{ id: string }[]>`
    INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
  return { countryId, cityId: city?.id ?? "" };
}

/** A florist with `status`, covering every city given. */
async function florist(
  tx: Tx,
  homeCountryId: string,
  status: make.PartnerStatus,
  cityIds: readonly string[],
): Promise<string> {
  const id = await make.partner(tx, homeCountryId, status);
  for (const cityId of cityIds) {
    await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${id}, ${cityId})`;
  }
  return id;
}

async function mapping(
  tx: Tx,
  partnerId: string,
  productId: string,
  canFulfil = true,
): Promise<void> {
  await tx`
    INSERT INTO partner_catalog_mapping (partner_id, product_id, partner_payout_minor,
                                         currency_code, can_fulfil)
    VALUES (${partnerId}, ${productId}, 9000, 'PLN', ${canFulfil})`;
}

/** Six saleable products of the country's own (price, approved photo, mapped to `partnerId`). */
async function saleableProducts(
  tx: Tx,
  countryId: string,
  partnerId: string,
  prefix: string,
): Promise<void> {
  for (let index = 1; index <= 6; index += 1) {
    const productId = await product(tx, `${prefix}${String(index)}`, null);
    await tx`
      INSERT INTO country_price (product_id, country_id, retail_minor, currency_code, vat_rate_bp,
                                 active_from)
      VALUES (${productId}, ${countryId}, 19900, 'PLN', 800, DATE '2026-01-01')`;
    const [asset] = await tx<{ id: string }[]>`
      INSERT INTO media_asset (kind, bucket, object_key, mime, width, height, bytes,
                               checksum_sha256, visibility, source, review_state, depicts,
                               reviewed_by, reviewed_at)
      VALUES ('product', 'fo-media', ${`it/${randomUUID()}.jpg`}, 'image/jpeg', 800, 800, 1000,
              ${randomBytes(32).toString("hex")}, 'public', 'photo', 'approved', 'product',
              'integration test', now())
      RETURNING id`;
    await tx`
      INSERT INTO product_media (product_id, media_asset_id, is_primary)
      VALUES (${productId}, ${asset?.id ?? ""}, true)`;
    await mapping(tx, partnerId, productId);
  }
}

async function waitlist(
  tx: Tx,
  iso2: string,
  confirmed: boolean,
  unsubscribed = false,
): Promise<void> {
  await tx`
    INSERT INTO waitlist_signup (email, country_iso2, locale, consent_text_hash, confirmed_at,
                                 unsubscribed_at)
    VALUES (${`${randomUUID()}@example.test`}, ${iso2}, 'en', ${"a".repeat(64)},
            ${confirmed ? new Date() : null}, ${unsubscribed ? new Date() : null})`;
}

describe.skipIf(server.url === undefined)(
  `coverage and go-live${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AdminRunner;
    const adminId = randomUUID();
    const admin = {
      userId: adminId,
      requestId: "it-coverage",
      roles: ["admin"] as const,
    };

    async function auditRows(table: string, action: string) {
      return scratch.sql<
        {
          before: Record<string, unknown> | null;
          after: Record<string, unknown> | null;
          reason: string | null;
        }[]
      >`SELECT before, after, reason FROM audit_log
         WHERE entity_table = ${table} AND action = ${action} ORDER BY at`;
    }

    async function coreRankOf(sku: string): Promise<number | null> {
      const [row] = await scratch.sql<{ core_rank: number | null }[]>`
        SELECT core_rank FROM product WHERE sku = ${sku}`;
      return row?.core_rank ?? null;
    }

    function deps() {
      return { run, invalidate: vi.fn(() => Promise.resolve()) };
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "coverage");
      await scratch.sql`INSERT INTO users (id, email) VALUES (${adminId}, 'founder@example.test')`;
      run = (context, fn) =>
        scratch.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await tx`SELECT set_config('app.audit_reason', ${context.reason ?? ""}, true)`;
          await asApp(tx, {
            role: "admin",
            ...(context.userId === undefined ? {} : { userId: context.userId }),
          });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;

      /*
       * PL: two active florists (A, B), one demo (C), one paused (D). DE: B only. NL: E, then F
       * (the 1 and 2 florist cases). FR: a ready country with no florist for any core product.
       */
      await withoutTriggers(scratch.sql, async (tx) => {
        await make.base(tx);
        const pl = await countryWithCity(tx, "PL");
        const de = await countryWithCity(tx, "DE");
        const nl = await countryWithCity(tx, "NL");
        const fr = await countryWithCity(tx, "FR");
        const ids = new Map<string, string>();
        for (const [index, sku] of CORE.entries()) {
          ids.set(sku, await product(tx, sku, index + 1));
        }
        ids.set(OTHER, await product(tx, OTHER, null));
        const a = await florist(tx, pl.countryId, "active", [pl.cityId]);
        const b = await florist(tx, pl.countryId, "active", [
          pl.cityId,
          de.cityId,
        ]);
        const c = await florist(tx, pl.countryId, "demo", [pl.cityId]);
        const d = await florist(tx, pl.countryId, "paused", [pl.cityId]);
        const first = ids.get(CORE[0] ?? "") ?? "";
        const second = ids.get(CORE[1] ?? "") ?? "";
        for (const partner of [a, b, c, d]) await mapping(tx, partner, first);
        await mapping(tx, a, second);
        await mapping(tx, b, second, false);
        const e = await florist(tx, nl.countryId, "active", [nl.cityId]);
        for (const sku of CORE) await mapping(tx, e, ids.get(sku) ?? "");
        const g = await florist(tx, fr.countryId, "active", [fr.cityId]);
        await saleableProducts(tx, fr.countryId, g, "FO-FR-10");
        await waitlist(tx, "DE", true);
        await waitlist(tx, "DE", true);
        await waitlist(tx, "DE", false);
        await waitlist(tx, "DE", true, true);
      });
    }, 300_000);

    afterAll(async () => {
      await scratch?.drop();
    });

    describe("T-119: the matrix", () => {
      it("counts active linked florists only, and the confirmed waitlist only", async () => {
        const matrix = await coverageView(admin, run, {
          shopCountries: () => Promise.resolve(["PL", "DE"]),
          shownBeforeChoice: () => Promise.resolve([CORE[0] ?? ""]),
        });
        const cell = (sku: string, iso2: string) =>
          matrix.rows
            .find((row) => row.sku === sku)
            ?.cells.find((entry) => entry.iso2 === iso2);
        expect(cell(CORE[0] ?? "", "PL")).toEqual({
          iso2: "PL",
          florists: 2,
          warning: "none",
        });
        expect(cell(CORE[0] ?? "", "DE")).toEqual({
          iso2: "DE",
          florists: 1,
          warning: "underMin",
        });
        expect(cell(CORE[1] ?? "", "PL")?.florists).toBe(1);
        expect(cell(CORE[1] ?? "", "DE")?.warning).toBe("hidden");
        expect(
          matrix.columns.map((column) => [column.iso2, column.florists]),
        ).toEqual([
          ["PL", 2],
          ["DE", 1],
          ["FR", 1],
          ["NL", 1],
        ]);
        expect(
          matrix.columns.find((column) => column.iso2 === "DE")?.waitlist,
        ).toBe(2);
        expect(matrix.rows.slice(0, 8).map((row) => row.sku)).toEqual(CORE);
        expect(matrix.rows[0]?.shownBeforeChoice).toBe(true);
        expect(matrix.rows[1]?.shownBeforeChoice).toBe(false);
      });
    });

    describe("T-119: Core range in {country}", () => {
      it("fails with a 0: PL's core products past the first two have no florist", async () => {
        const result = await goLivePreflight(admin, "PL", run, SOURCES);
        expect(result?.coreRange.verdict).toBe("fail");
        expect(
          result?.coreRange.products.map((entry) => entry.florists),
        ).toEqual([2, 1, 0, 0, 0, 0, 0, 0]);
      });

      it("warns with 1 florist per core product, passes with 2", async () => {
        expect(
          (await goLivePreflight(admin, "NL", run, SOURCES))?.coreRange.verdict,
        ).toBe("warn");
        await withoutTriggers(scratch.sql, async (tx) => {
          const [nl] = await tx<{ country_id: string; id: string }[]>`
            SELECT ci.country_id, ci.id FROM city ci JOIN country c ON c.id = ci.country_id
             WHERE c.iso2 = 'NL'`;
          const f = await florist(tx, nl?.country_id ?? "", "active", [
            nl?.id ?? "",
          ]);
          const products = await tx<{ id: string }[]>`
            SELECT id FROM product WHERE core_rank IS NOT NULL`;
          for (const row of products) await mapping(tx, f, row.id);
        });
        expect(
          (await goLivePreflight(admin, "NL", run, SOURCES))?.coreRange.verdict,
        ).toBe("pass");
      });

      it("a typed-code flip past a failing core range goes live, and the audit row says so", async () => {
        const before = await goLivePreflight(admin, "FR", run, SOURCES);
        expect(before?.reasons).toEqual([]);
        expect(before?.coreRange.verdict).toBe("fail");
        const flipDeps = {
          run,
          invalidate: vi.fn(() => Promise.resolve()),
          existenceChanged: () => Promise.resolve(false),
          requestPublish: vi.fn(() => Promise.resolve(undefined)),
          sources: SOURCES,
        } satisfies CountryStatusDeps;
        const result = await setCountryStatus(
          admin,
          { iso2: "FR", from: "demo", to: "live", confirmCode: "FR" },
          flipDeps,
        );
        expect(result.ok).toBe(true);
        const [row] = await auditRows("country", "country.status_changed");
        expect(row?.reason).toBe(
          `FR set to live on /admin/countries; core range override: no florist for ${CORE.join(", ")}`,
        );
      });
    });

    describe("setCoreRank", () => {
      it("refuses a list that would leave 8 to 12, and writes nothing", async () => {
        expect(
          await setCoreRank(admin, { sku: CORE[0], coreRank: null }, deps()),
        ).toEqual({ ok: false, reason: "size", coreSize: 7 });
        expect(await coreRankOf(CORE[0] ?? "")).toBe(1);
      });

      it("refuses a rank another product holds", async () => {
        expect(
          await setCoreRank(admin, { sku: OTHER, coreRank: 1 }, deps()),
        ).toEqual({ ok: false, reason: "rankTaken" });
      });

      it("refuses ops before a transaction", async () => {
        const refused = deps();
        expect(
          await setCoreRank(
            { ...admin, roles: ["ops"] },
            { sku: OTHER, coreRank: 9 },
            refused,
          ),
        ).toEqual({ ok: false, reason: "forbidden" });
        expect(refused.invalidate).not.toHaveBeenCalled();
      });

      it("adds a product: one audit row, the core list tags once", async () => {
        const saved = deps();
        expect(
          await setCoreRank(admin, { sku: OTHER, coreRank: 9 }, saved),
        ).toEqual({ ok: true, sku: OTHER, coreSize: 9 });
        expect(await coreRankOf(OTHER)).toBe(9);
        const rows = await auditRows("product", "catalogue.core_rank_set");
        expect(rows).toHaveLength(1);
        expect(rows[0]?.before?.["core_rank"]).toBeNull();
        expect(rows[0]?.after?.["core_rank"]).toBe(9);
        expect(rows[0]?.reason).toBe(`${OTHER} core rank set to 9`);
        expect(saved.invalidate).toHaveBeenCalledTimes(1);
        expect(saved.invalidate).toHaveBeenCalledWith(
          commandTags({ kind: "coreList", sku: OTHER }),
        );
      });
    });

    describe("setCountrySortWeight", () => {
      it("saves the weight: one audit row, the country order tags once", async () => {
        const saved = deps();
        expect(
          await setCountrySortWeight(
            admin,
            { iso2: "PL", sortWeight: 5 },
            saved,
          ),
        ).toEqual({ ok: true, iso2: "PL" });
        const rows = await auditRows("country", "country.sort_weight_set");
        expect(rows).toHaveLength(1);
        expect(rows[0]?.before?.["sort_weight"]).toBe(0);
        expect(rows[0]?.after?.["sort_weight"]).toBe(5);
        expect(saved.invalidate).toHaveBeenCalledWith(
          commandTags({ kind: "countryOrder", iso2: "PL" }),
        );
      });

      it("refuses a fraction and writes nothing", async () => {
        const refused = deps();
        expect(
          await setCountrySortWeight(
            admin,
            { iso2: "PL", sortWeight: 2.5 },
            refused,
          ),
        ).toEqual({ ok: false, reason: "invalid" });
        expect(
          await auditRows("country", "country.sort_weight_set"),
        ).toHaveLength(1);
        expect(refused.invalidate).not.toHaveBeenCalled();
      });
    });
  },
);
