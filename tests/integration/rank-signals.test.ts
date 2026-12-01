/**
 * Spec 045's margin signal on a migrated PG16 scratch database, never the shared one (§2.5, §5.1,
 * §5.2; TASK-405):
 *
 *  - T-32 (AC-32, the `product_rank_signal` half): `0066_product_rank_signal` up, down, up restores
 *    the previous schema and flag rows exactly; the CHECK refuses a `margin_band` of 5 and of -1;
 *  - T-17 (AC-17): `computeRankSignals` for Poland on the margin fixture (PLN, VAT 8 %, florists A
 *    and B active and covering Poland, C `demo`, D paused, B paid in EUR) gives exactly the
 *    fixture's `N`, `P`, `S`, `B`; `P` is the highest saleable payout, B's converted by
 *    `mappingMarginRow`; the product only C and D map has band 0;
 *  - T-18 (AC-18): the job writes one row per priced product; a second run writes none and calls
 *    `invalidate` zero times; a superseded price that moves a band updates that row and calls
 *    `invalidate(['catalog:PL'])` exactly once; two runs at once write the change once and
 *    invalidate once; RLS per role (`partner` reads nothing and cannot insert; `public`,
 *    `customer` and `admin` read the band and cannot write); `app_build` has `SELECT` only.
 *
 * Local disposable server only (`support/scratch-db.ts`). No real person: reserved fiction only.
 */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  type RankSignalsDeps,
  runRankSignalsForCountry,
} from "../../src/jobs/rank-signals.ts";
import { mappingMarginRow } from "../../src/modules/admin/finance/index.ts";
import { computeRankSignals } from "../../src/modules/admin/supply/index.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import * as make from "./support/rows.ts";
import {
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

const FORWARD = readdirSync(resolve(import.meta.dirname, "../../db/migrations"))
  .filter(
    (name) => /^\d{4}_.+\.sql$/u.test(name) && !name.endsWith(".down.sql"),
  )
  .sort();
const MINE =
  FORWARD.find((name) => name.endsWith("_product_rank_signal.sql")) ?? "";
const BEFORE = FORWARD[FORWARD.indexOf(MINE) - 1]?.slice(0, 4) ?? "";
const NOW = new Date("2026-12-02T10:00:00Z");
const TODAY = "2026-12-02";

/** The schema facts and flag rows a round trip must restore exactly. */
async function schemaFacts(sql: Sql): Promise<string[]> {
  const rows = await sql<{ fact: string }[]>`
    SELECT 'column ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable AS fact
      FROM information_schema.columns WHERE table_schema = 'public'
    UNION ALL
    SELECT 'policy ' || tablename || '.' || policyname || ' ' || cmd || ' ' || array_to_string(roles, ',')
      FROM pg_policies WHERE schemaname = 'public'
    UNION ALL
    SELECT 'constraint ' || conname || ' ' || pg_get_constraintdef(c.oid)
      FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public'
    UNION ALL
    SELECT 'index ' || indexname FROM pg_indexes WHERE schemaname = 'public'
    UNION ALL
    SELECT 'flag ' || key || ' ' || enabled_default FROM feature_flag
    UNION ALL
    SELECT 'grant ' || table_name || ' ' || grantee || ' ' || privilege_type
      FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee = 'app_build'
    ORDER BY 1`;
  return rows.map((row) => row.fact);
}

let skuCounter = 900;
async function product(
  tx: Tx,
  plId: string,
  grossMinor: number | null,
): Promise<string> {
  skuCounter += 1;
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                         price_tier, substitution_class, freshness_days, source, status)
    VALUES (${`FO-BQ-${String(skuCounter)}`}, 'bouquet', 'roses', 'red', 'classic', 'classic',
            'main_flower', 5, 'real', 'active')
    RETURNING id`;
  const id = row?.id ?? "";
  await tx`INSERT INTO product_tier (product_id, tier_key, label_key, sort, is_default)
           VALUES (${id}, 'size_s', 'catalog.tier.size.s', 0, true),
                  (${id}, 'size_m', 'catalog.tier.size.m', 1, false)`;
  if (grossMinor !== null) {
    await tx`INSERT INTO country_price (product_id, country_id, tier_key, retail_minor,
               currency_code, vat_rate_bp, active_from)
             VALUES (${id}, ${plId}, 'size_s', ${grossMinor}, 'PLN', 800, '2026-10-01'),
                    (${id}, ${plId}, 'size_m', ${grossMinor * 2}, 'PLN', 800, '2026-10-01')`;
  }
  return id;
}

async function mapping(
  tx: Tx,
  partnerId: string,
  productId: string,
  payoutMinor: number,
  currency = "PLN",
  tier = "size_s",
): Promise<void> {
  await tx`INSERT INTO partner_catalog_mapping (partner_id, product_id, tier_key, can_fulfil,
                                                partner_payout_minor, currency_code)
           VALUES (${partnerId}, ${productId}, ${tier}, true, ${payoutMinor}, ${currency})`;
}

describe.skipIf(server.url === undefined)(
  `spec 045 margin signal${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let plId = "";
    const p: string[] = [];
    let partnerA = "";

    function systemTransaction(): RankSignalsDeps["transaction"] {
      return (fn) =>
        scratch.sql.begin(async (tx) => {
          await asApp(tx, { role: "system" });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
    }

    function deps() {
      const invalidate = vi.fn(async () => undefined);
      const log = { info: vi.fn(), error: vi.fn() };
      const all: RankSignalsDeps = {
        transaction: systemTransaction(),
        invalidate,
        raise: vi.fn(async () => undefined),
        log: log as never,
        now: () => NOW,
      };
      return { all, invalidate, log };
    }

    async function stored(): Promise<
      { id: string; band: number; at: string }[]
    > {
      return scratch.sql<{ id: string; band: number; at: string }[]>`
        SELECT r.product_id AS id, r.margin_band AS band, r.computed_at::text AS at
          FROM product_rank_signal r ORDER BY r.product_id`.then((rows) => [
        ...rows,
      ]);
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "ranksig");
      await scratch.sql.begin(async (tx) => {
        plId = await make.country(tx, "PL");
        await tx`INSERT INTO fx_rate (base_code, quote_code, rate_ppm, as_of, source)
                 VALUES ('EUR', 'PLN', 4250000, '2026-11-27', 'ecb')`;
        const [warsaw] = await tx<{ id: string }[]>`
          INSERT INTO city (country_id) VALUES (${plId}) RETURNING id`;
        partnerA = await make.partner(tx, plId, "active");
        const b = await make.partner(tx, plId, "active");
        await tx`UPDATE fulfillment_partner SET payout_currency_code = 'EUR' WHERE id = ${b}`;
        const c = await make.partner(tx, plId, "demo");
        const d = await make.partner(tx, plId, "paused");
        for (const partnerId of [partnerA, b, c, d]) {
          await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${partnerId}, ${warsaw?.id ?? ""})`;
        }
        for (const gross of [21_600, 10_800, 10_800, 10_800, 10_800, null]) {
          p.push(await product(tx, plId, gross));
        }
        // P1: A 110.00 PLN, B 27.00 EUR (114.75 PLN): the highest is B's; a larger size never counts.
        await mapping(tx, partnerA, p[0] ?? "", 11_000);
        await mapping(tx, b, p[0] ?? "", 2_700, "EUR");
        await mapping(tx, partnerA, p[0] ?? "", 99_000, "PLN", "size_m");
        // P2: A only, exactly 30 %. P3: only C (demo) and D (paused). P4: above the net. P5: zero.
        await mapping(tx, partnerA, p[1] ?? "", 7_000);
        await mapping(tx, c, p[2] ?? "", 1_000);
        await mapping(tx, d, p[2] ?? "", 1_000);
        await mapping(tx, partnerA, p[3] ?? "", 11_000);
        await mapping(tx, partnerA, p[4] ?? "", 0);
        // P6: mapped, never priced: no row.
        await mapping(tx, partnerA, p[5] ?? "", 5_000);
      });
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-32: up, down, up restores the previous schema and flag rows exactly; the CHECK refuses 5", async () => {
      const up = await schemaFacts(scratch.sql);
      expect(up).toContain("flag ranking.margin_preference true");
      expect(up).toContain("grant product_rank_signal app_build SELECT");
      expect(
        up.filter((fact) => fact.startsWith("policy product_rank_signal")),
      ).toEqual([
        "policy product_rank_signal.product_rank_signal_build_read SELECT app_build",
        "policy product_rank_signal.product_rank_signal_public SELECT app_web",
        "policy product_rank_signal.product_rank_signal_system ALL app_web",
      ]);
      await runner(scratch.url, ["--down", "--to", BEFORE]);
      const before = await schemaFacts(scratch.sql);
      expect(
        before.filter(
          (fact) => fact.includes("rank_signal") || fact.includes("ranking."),
        ),
      ).toEqual([]);
      await runner(scratch.url);
      expect(await schemaFacts(scratch.sql)).toEqual(up);
      for (const band of [5, -1]) {
        const failure = await scratch.sql.begin((tx) =>
          pgFailure(
            tx,
            (sp) => sp`
            INSERT INTO product_rank_signal (product_id, country_id, margin_band, inputs_hash)
            VALUES (${p[0] ?? ""}, ${plId}, ${band}, ${"a".repeat(64)})`,
          ),
        );
        expect(failure.code).toBe("23514");
        expect(failure.constraint).toBe(
          "product_rank_signal_margin_band_check",
        );
      }
    }, 600_000);

    it("T-17: computeRankSignals gives the fixture's exact integers; P is the highest saleable payout", async () => {
      const signals = await systemTransaction()((db) =>
        computeRankSignals(db, "PL", TODAY),
      );
      expect(
        signals.map(({ productId, netMinor, payoutMinor, shareBp, band }) => [
          p.indexOf(productId) + 1,
          netMinor,
          payoutMinor,
          shareBp,
          band,
        ]),
      ).toEqual([
        [1, 20_000, 11_475, 4_262, 3],
        [2, 10_000, 7_000, 3_000, 1],
        [3, 10_000, null, null, 0],
        [4, 10_000, 11_000, -1_000, 0],
        [5, 10_000, 0, 10_000, 4],
      ]);
      expect(
        mappingMarginRow(
          { partnerCode: "fl-b", payoutMinor: 2_700, currency: "EUR" },
          { grossMinor: 21_600, currency: "PLN", vatRateBp: 800 },
          { base: "EUR", asOf: "2026-11-27", ratePpm: { PLN: 4_250_000 } },
        )?.payoutMinor,
      ).toBe(11_475);
    });

    it("T-18: one row per priced product; an unchanged run writes nothing; a moved band invalidates once", async () => {
      await scratch.sql`DELETE FROM product_rank_signal`;
      const first = deps();
      const run1 = await runRankSignalsForCountry("PL", first.all);
      expect(run1).toEqual({
        iso2: "PL",
        products: 5,
        rowsWritten: 5,
        bandsChanged: 3,
      });
      expect(first.invalidate.mock.calls).toEqual([[["catalog:PL"]]]);
      const rows1 = await stored();
      expect(rows1).toHaveLength(5);
      expect(JSON.stringify(first.log.info.mock.calls)).not.toMatch(
        /11475|4262|fl-/u,
      );

      const second = deps();
      expect(await runRankSignalsForCountry("PL", second.all)).toEqual({
        iso2: "PL",
        products: 5,
        rowsWritten: 0,
        bandsChanged: 0,
      });
      expect(second.invalidate).not.toHaveBeenCalled();
      expect(await stored()).toEqual(rows1);

      // Supersede P2's price: 129.60 gross, net 120.00, payout 70.00: 4 166 bp, band 3.
      await scratch.sql`UPDATE country_price SET active_to = DATE '2026-12-01'
                         WHERE product_id = ${p[1] ?? ""} AND tier_key = 'size_s' AND active_to IS NULL`;
      await scratch.sql`INSERT INTO country_price (product_id, country_id, tier_key, retail_minor,
                          currency_code, vat_rate_bp, active_from)
                        VALUES (${p[1] ?? ""}, ${plId}, 'size_s', 12960, 'PLN', 800, '2026-12-01')`;
      const third = deps();
      expect(await runRankSignalsForCountry("PL", third.all)).toEqual({
        iso2: "PL",
        products: 5,
        rowsWritten: 1,
        bandsChanged: 1,
      });
      expect(third.invalidate.mock.calls).toEqual([[["catalog:PL"]]]);
      const rows3 = await stored();
      expect(rows3.find((row) => row.id === p[1])?.band).toBe(3);
      expect(rows3.filter((row) => row.id !== p[1])).toEqual(
        rows1.filter((row) => row.id !== p[1]),
      );
    });

    it("two runs at once: the advisory lock serialises them; one write, one invalidate", async () => {
      // P5's payout rises from 0 to 60.00 of a 100.00 net: 4 000 bp, band 3.
      await scratch.sql`UPDATE partner_catalog_mapping SET partner_payout_minor = 6000
                         WHERE partner_id = ${partnerA} AND product_id = ${p[4] ?? ""}`;
      const a = deps();
      const b = deps();
      const runs = await Promise.all([
        runRankSignalsForCountry("PL", a.all),
        runRankSignalsForCountry("PL", b.all),
      ]);
      expect(runs.map((run) => run.rowsWritten).sort()).toEqual([0, 1]);
      expect(
        a.invalidate.mock.calls.length + b.invalidate.mock.calls.length,
      ).toBe(1);
      expect((await stored()).find((row) => row.id === p[4])?.band).toBe(3);
    });

    it("a run waits while another holds the country's lock, then finds nothing to write", async () => {
      const waiting = deps();
      let finished = false;
      let pending: Promise<unknown> = Promise.resolve();
      await scratch.sql.begin(async (tx) => {
        await tx`SELECT pg_advisory_xact_lock(hashtext('search.rank_signals'), hashtext('PL'))`;
        pending = runRankSignalsForCountry("PL", waiting.all).then((run) => {
          finished = true;
          return run;
        });
        await new Promise((resolveLater) => setTimeout(resolveLater, 500));
        expect(finished).toBe(false);
      });
      expect(await pending).toEqual({
        iso2: "PL",
        products: 5,
        rowsWritten: 0,
        bandsChanged: 0,
      });
      expect(waiting.invalidate).not.toHaveBeenCalled();
    });

    it("T-18 RLS: partner reads nothing and cannot insert; public, customer, admin read the band and cannot write; app_build SELECT only", async () => {
      await scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "partner", partnerIds: [partnerA] });
        expect(await tx`SELECT * FROM product_rank_signal`).toHaveLength(0);
        const failure = await pgFailure(
          tx,
          (sp) => sp`
          INSERT INTO product_rank_signal (product_id, country_id, margin_band, inputs_hash)
          VALUES (${p[5] ?? ""}, ${plId}, 4, ${"b".repeat(64)})`,
        );
        expect(failure.code).toBe("42501");
      });
      for (const role of ["public", "customer", "admin"]) {
        await scratch.sql.begin(async (tx) => {
          await asApp(tx, { role });
          const rows = await tx<
            { margin_band: number }[]
          >`SELECT margin_band FROM product_rank_signal`;
          expect(rows, role).toHaveLength(5);
          const insert = await pgFailure(
            tx,
            (sp) => sp`
            INSERT INTO product_rank_signal (product_id, country_id, margin_band, inputs_hash)
            VALUES (${p[5] ?? ""}, ${plId}, 4, ${"b".repeat(64)})`,
          );
          expect(insert.code, role).toBe("42501");
          const update =
            await tx`UPDATE product_rank_signal SET margin_band = 4 RETURNING 1`;
          expect(update, role).toHaveLength(0);
        });
      }
      const privileges = await scratch.sql<{ p: string }[]>`
        SELECT p FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) AS p
         WHERE has_table_privilege('app_build', 'public.product_rank_signal', p)`;
      expect(privileges.map((row) => row.p)).toEqual(["SELECT"]);
      await scratch.sql.begin(async (tx) => {
        await tx.unsafe("SET LOCAL ROLE app_build");
        expect(
          await tx`SELECT margin_band FROM product_rank_signal`,
        ).toHaveLength(5);
      });
    });
  },
);
