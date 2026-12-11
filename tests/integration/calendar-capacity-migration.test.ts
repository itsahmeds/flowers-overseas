/**
 * Migration `0053_calendar_capacity` on a database (spec 024 §5.1, §10 T-01, T-02, T-03; AC-1,
 * AC-2, AC-3; TASK-496).
 *
 *  - T-01/T-02: up, down, up on a database holding `peak_day` price rows of products that have
 *    been active (so `0044`'s guard is in force). The date surcharges of PL and DE over
 *    2027-02-01..2027-03-31, read from whichever tables hold them, are the same before the up,
 *    after it and after the down; the down re-expands one `peak_day` row per product with an
 *    active retail row; a florist capacity row makes the down refuse.
 *  - T-03: every forbidden insert or update of AC-2, each refused by its named constraint or the
 *    guard; AC-3's narrowed CHECK.
 *
 * Local disposable server only (`support/scratch-db.ts`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dateSurchargeOn } from "../../src/modules/catalog/pricing/date-surcharge.ts";
import { SurchargeSchema } from "../../src/modules/catalog/schemas.ts";
import type { CountryCalendarDay } from "../../src/modules/geo/index.ts";
import { partner, unique } from "./support/rows.ts";
import {
  pgFailure,
  probeLocalServer,
  rolledBack,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The two migrate cases below run the real migration runner: three runs (up, down, up); one refused down. Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 2 228 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;

const BEFORE = "0052";
const FROM = "2027-02-01";
const DAYS = 59; // through 2027-03-31

/** Two destinations: PL (no Sunday row) and DE (a 400 Sunday row), as the dataset has them. */
async function destinations(tx: Tx): Promise<{ pl: string; de: string }> {
  await tx`INSERT INTO currency (code, minor_unit_exponent) VALUES ('EUR', 2), ('PLN', 2)
           ON CONFLICT DO NOTHING`;
  const [pl] = await tx<{ id: string }[]>`
    INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone)
    VALUES ('PL', 'PLN', 800, 'Europe/Warsaw')
    ON CONFLICT (iso2) DO UPDATE SET iso2 = EXCLUDED.iso2 RETURNING id`;
  const [de] = await tx<{ id: string }[]>`
    INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone)
    VALUES ('DE', 'EUR', 700, 'Europe/Berlin')
    ON CONFLICT (iso2) DO UPDATE SET iso2 = EXCLUDED.iso2 RETURNING id`;
  return { pl: pl?.id ?? "", de: de?.id ?? "" };
}

async function activeProduct(tx: Tx): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                         substitution_class, freshness_days, status)
    VALUES (${unique("SKU-")}, 'bouquet', 'rose', 'red', 'classic', 'classic', 'roses', 7, 'active')
    RETURNING id`;
  return row?.id ?? "";
}

/** The 0052 dataset shape: retail rows, DE's Sunday rows, both peak windows in both countries. */
async function seedPrices(sql: Sql): Promise<{ products: number }> {
  return sql.begin(async (tx) => {
    const { pl, de } = await destinations(tx);
    await tx`INSERT INTO occasion (key, kind) VALUES ('valentines', 'seasonal'), ('womens_day', 'seasonal')
             ON CONFLICT DO NOTHING`;
    const products = [await activeProduct(tx), await activeProduct(tx)];
    for (const productId of products) {
      for (const [countryId, currency, vat, peak] of [
        [pl, "PLN", 800, 2500],
        [de, "EUR", 700, 600],
      ] as const) {
        await tx`INSERT INTO country_price (product_id, country_id, retail_minor, currency_code,
                                            vat_rate_bp, active_from)
                 VALUES (${productId}, ${countryId}, 18900, ${currency}, ${vat}, '2026-09-01')`;
        for (const [from, to] of [
          ["2027-02-14", "2027-02-15"],
          ["2027-03-08", "2027-03-09"],
        ] as const) {
          await tx`INSERT INTO country_price (product_id, country_id, retail_minor, currency_code,
                                              vat_rate_bp, surcharge_kind, active_from, active_to)
                   VALUES (${productId}, ${countryId}, ${peak}, ${currency}, ${vat}, 'peak_day',
                           ${from}, ${to})`;
        }
      }
      await tx`INSERT INTO country_price (product_id, country_id, retail_minor, currency_code,
                                          vat_rate_bp, surcharge_kind, active_from)
               VALUES (${productId}, ${de}, 400, 'EUR', 700, 'sunday', '2026-09-01')`;
    }
    return { products: products.length };
  });
}

function dayAfter(date: string, offset: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, (d ?? 1) + offset))
    .toISOString()
    .slice(0, 10);
}

/**
 * Every (country, date, kind, amount, currency) surcharge over the window, from whichever table
 * holds the peaks in the database's current state, through the one-surcharge rule.
 */
async function surchargeSet(sql: Sql): Promise<string[]> {
  const [{ calendar } = { calendar: false }] = await sql<
    { calendar: boolean }[]
  >`SELECT to_regclass('public.country_calendar_day') IS NOT NULL AS calendar`;
  const sundays = await sql<
    { iso2: string; amount: number; currency: string }[]
  >`SELECT DISTINCT c.iso2, p.retail_minor::int AS amount, p.currency_code AS currency
      FROM country_price p JOIN country c ON c.id = p.country_id
     WHERE p.surcharge_kind = 'sunday' AND p.active_to IS NULL`;
  const peaks = calendar
    ? await sql<
        { iso2: string; date: string; amount: number; currency: string }[]
      >`
        SELECT c.iso2, to_char(d.date, 'YYYY-MM-DD') AS date, d.surcharge_minor::int AS amount,
               d.currency_code AS currency
          FROM country_calendar_day d JOIN country c ON c.id = d.country_id
         WHERE d.retired_at IS NULL AND d.surcharge_minor IS NOT NULL`
    : await sql<
        { iso2: string; date: string; amount: number; currency: string }[]
      >`
        SELECT DISTINCT c.iso2, to_char(p.active_from, 'YYYY-MM-DD') AS date,
               p.retail_minor::int AS amount, p.currency_code AS currency
          FROM country_price p JOIN country c ON c.id = p.country_id
         WHERE p.surcharge_kind = 'peak_day'`;
  const set: string[] = [];
  for (const iso2 of ["DE", "PL"]) {
    for (let offset = 0; offset <= DAYS; offset += 1) {
      const date = dayAfter(FROM, offset);
      const isSunday = new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
      const sunday = sundays.find((row) => row.iso2 === iso2);
      const peak = peaks.find((row) => row.iso2 === iso2 && row.date === date);
      const calendarDay: CountryCalendarDay | undefined =
        peak === undefined
          ? undefined
          : {
              id: `${iso2}:${date}`,
              countryIso2: iso2,
              date,
              kind: "peak",
              occasionKey: null,
              surchargeMinor: peak.amount,
              currency: peak.currency,
              orderBy: null,
              orderCap: null,
            };
      const surcharge = dateSurchargeOn({
        sunday:
          isSunday && sunday !== undefined
            ? SurchargeSchema.parse({
                kind: "sunday",
                amountMinor: sunday.amount,
                currency: sunday.currency,
                appliesFrom: date,
                appliesTo: date,
                labelKey: "catalog.surcharge.sunday",
              })
            : undefined,
        calendarDay,
      });
      if (surcharge !== undefined) {
        set.push(
          `${iso2} ${date} ${surcharge.kind} ${String(surcharge.amountMinor)} ${surcharge.currency}`,
        );
      }
    }
  }
  return set;
}

describe.skipIf(server.url === undefined)(
  `spec 024 — 0053 up, down, up${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "calendar_rt");
      await runner(scratch.url, ["--down", "--to", BEFORE]);
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it(
      "T-01, T-02: keeps the same date surcharges before the up, after it and after the down",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        const { products } = await seedPrices(scratch.sql);
        const before = await surchargeSet(scratch.sql);
        // The one value that matters on each kind of day: DE's Sundays at 400, its peak Sunday
        // (14 Feb) at the peak's 600 alone, PL's peaks at 2500 and no PL Sunday.
        expect(before).toContain("DE 2027-02-07 sunday 400 EUR");
        expect(before).toContain("DE 2027-02-14 peak_day 600 EUR");
        expect(before).not.toContain("DE 2027-02-14 sunday 400 EUR");
        expect(before).toContain("PL 2027-03-08 peak_day 2500 PLN");
        expect(before.filter((entry) => entry.startsWith("PL"))).toHaveLength(
          2,
        );

        await runner(scratch.url);
        const up = await surchargeSet(scratch.sql);
        const [moved] = await scratch.sql<
          { calendar: number; peakPrices: number; womens: number }[]
        >`SELECT (SELECT count(*)::int FROM country_calendar_day) AS calendar,
               (SELECT count(*)::int FROM country_price WHERE surcharge_kind = 'peak_day')
                 AS "peakPrices",
               (SELECT count(*)::int FROM country_calendar_day
                 WHERE occasion_key = 'womens_day' AND date = '2027-03-08') AS womens`;
        expect(up).toEqual(before);
        expect(moved).toEqual({ calendar: 4, peakPrices: 0, womens: 2 });

        await runner(scratch.url, ["--down", "--to", BEFORE]);
        const down = await surchargeSet(scratch.sql);
        const [restored] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM country_price
         WHERE surcharge_kind = 'peak_day' AND tier_key IS NULL AND active_to = active_from + 1`;
        expect(down).toEqual(before);
        // One row per product with an active retail row, per country, per peak date.
        expect(restored?.n).toBe(products * 2 * 2);

        await runner(scratch.url);
        expect(await surchargeSet(scratch.sql)).toEqual(before);
      },
    );

    it(
      "refuses the down while a florist has set a capacity",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        const [country] = await scratch.sql<{ id: string }[]>`
        SELECT id FROM country WHERE iso2 = 'PL'`;
        const [user] = await scratch.sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES (${`${unique("florist")}@example.test`}) RETURNING id`;
        const florist = await scratch.sql.begin((tx) =>
          partner(tx, country?.id ?? ""),
        );
        await scratch.sql`INSERT INTO partner_capacity_day (partner_id, date, capacity, set_by_role, set_by)
                        VALUES (${florist}, '2027-02-14', 40, 'florist', ${user?.id ?? ""})`;

        await expect(
          runner(scratch.url, ["--down", "--to", BEFORE]),
        ).rejects.toThrow(/CALENDAR_CAPACITY_ROLLBACK_ROWS_IN_USE/u);
        const [still] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM partner_capacity_day`;
        expect(still?.n).toBe(1);
      },
    );
  },
);

describe.skipIf(server.url === undefined)(
  `spec 024 — 0053 constraints${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "calendar");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-03: refuses each forbidden calendar row, edit and capacity (AC-2)", async () => {
      const result = await rolledBack(scratch.sql, async (tx) => {
        const { pl } = await destinations(tx);
        const insert = (fields: Record<string, unknown>) => (sp: Tx) =>
          sp`INSERT INTO country_calendar_day ${sp({ country_id: pl, date: "2027-02-14", kind: "peak", ...fields })}`;
        const closedWith = {
          surcharge: await pgFailure(
            tx,
            insert({
              kind: "closed",
              surcharge_minor: 100,
              currency_code: "PLN",
            }),
          ),
          orderBy: await pgFailure(
            tx,
            insert({
              kind: "closed",
              order_by_days_before: 1,
              order_by_local: "18:00",
            }),
          ),
          cap: await pgFailure(tx, insert({ kind: "closed", order_cap: 10 })),
        };
        const noCurrency = await pgFailure(
          tx,
          insert({ surcharge_minor: 2500 }),
        );
        const otherCurrency = await pgFailure(
          tx,
          insert({ surcharge_minor: 600, currency_code: "EUR" }),
        );
        const daysBefore15 = await pgFailure(
          tx,
          insert({ order_by_days_before: 15, order_by_local: "18:00" }),
        );
        const [row] = await tx<{ id: string }[]>`
          INSERT INTO country_calendar_day (country_id, date, kind, surcharge_minor, currency_code)
          VALUES (${pl}, '2027-02-14', 'peak', 2500, 'PLN') RETURNING id`;
        const second = await pgFailure(tx, insert({}));
        const edit = await pgFailure(
          tx,
          (sp) =>
            sp`UPDATE country_calendar_day SET surcharge_minor = 3000 WHERE id = ${row?.id ?? ""}`,
        );
        await tx`UPDATE country_calendar_day SET retired_at = now() WHERE id = ${row?.id ?? ""}`;
        const unretire = await pgFailure(
          tx,
          (sp) =>
            sp`UPDATE country_calendar_day SET retired_at = NULL WHERE id = ${row?.id ?? ""}`,
        );
        const florist = await partner(tx, pl);
        const [user] = await tx<{ id: string }[]>`
          INSERT INTO users (email) VALUES (${`${unique("florist")}@example.test`}) RETURNING id`;
        const capacity501 = await pgFailure(
          tx,
          (sp) =>
            sp`INSERT INTO partner_capacity_day (partner_id, date, capacity, set_by_role, set_by)
               VALUES (${florist}, '2027-02-14', 501, 'florist', ${user?.id ?? ""})`,
        );
        return {
          closedWith: Object.values(closedWith).map((f) => f.constraint),
          noCurrency: noCurrency.constraint,
          otherCurrency: otherCurrency.raised,
          daysBefore15: daysBefore15.constraint,
          second: second.constraint,
          edit: edit.raised,
          unretire: unretire.raised,
          capacity501: capacity501.constraint,
        };
      });
      expect(result).toEqual({
        closedWith: [
          "country_calendar_day_closed_check",
          "country_calendar_day_closed_check",
          "country_calendar_day_closed_check",
        ],
        noCurrency: "country_calendar_day_surcharge_currency_check",
        otherCurrency: "CALENDAR_DAY_CURRENCY",
        daysBefore15: "country_calendar_day_order_by_days_before_check",
        second: "country_calendar_day_active_key",
        edit: "CALENDAR_DAY_SUPERSEDE_ONLY",
        unretire: "CALENDAR_DAY_SUPERSEDE_ONLY",
        capacity501: "partner_capacity_day_capacity_check",
      });
    });

    it("AC-3: no country_price row is a peak day, and the narrowed CHECK refuses one", async () => {
      const result = await rolledBack(scratch.sql, async (tx) => {
        const { pl } = await destinations(tx);
        const productId = await activeProduct(tx);
        const [{ n } = { n: -1 }] = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM country_price WHERE surcharge_kind = 'peak_day'`;
        const refused = await pgFailure(
          tx,
          (sp) =>
            sp`INSERT INTO country_price (product_id, country_id, retail_minor, currency_code,
                                          vat_rate_bp, surcharge_kind, active_from, active_to)
               VALUES (${productId}, ${pl}, 2500, 'PLN', 800, 'peak_day', '2027-02-14', '2027-02-15')`,
        );
        return { n, constraint: refused.constraint };
      });
      expect(result).toEqual({
        n: 0,
        constraint: "country_price_surcharge_kind_check",
      });
    });

    it("pins which statuses hold a delivery slot: all but the four the buyer sees as cancelled", async () => {
      const rows = await scratch.sql<{ key: string }[]>`
        SELECT key FROM order_status WHERE NOT holds_capacity ORDER BY key`;
      expect(rows.map((row) => row.key)).toEqual([
        "abandoned",
        "cancelled",
        "cancelled_refunded",
        "payment_failed",
      ]);
    });
  },
);
