/**
 * A destination's capacity per date, and routing on a florist's capacity for the date, against a
 * migrated database (spec 024 §5.2; §10 T-17, T-22; AC-17, AC-22; TASK-496).
 *
 * T-17's fixture: florists A (default 15, override 40), B (a day off) and C (default 8, no
 * override) on a peak Sunday, one `demo` florist, a peak cap of 35, and 34 `live` orders holding
 * a slot beside 2 cancelled `live` and 3 `test` ones.
 *
 * Local disposable server only (`support/scratch-db.ts`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { dayCapacity } from "../../src/modules/geo/db/capacity.ts";
import { readRoutingPartners } from "../../src/modules/orders/routing/route.ts";
import { insertPlacedOrder, walkOrderTo } from "../fixtures/order-state.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import { customer, partner, recipient } from "./support/rows.ts";
import {
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/** A Sunday: the date `insertPlacedOrder` delivers on, and Valentine's Day 2027. */
const PEAK_SUNDAY = "2027-02-14";
const PLAIN_SUNDAY = "2027-02-21";

interface World {
  readonly countryId: string;
  readonly a: string;
  readonly b: string;
  readonly c: string;
}

async function world(tx: Tx): Promise<World> {
  await tx`INSERT INTO currency (code, minor_unit_exponent) VALUES ('PLN', 2) ON CONFLICT DO NOTHING`;
  await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English') ON CONFLICT DO NOTHING`;
  const [country] = await tx<{ id: string }[]>`
    INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone, same_day_cutoff_local,
                         delivery_days, sunday_delivery)
    VALUES ('XC', 'PLN', 800, 'Europe/Warsaw', '14:00', '{1,2,3,4,5,6}', 'peak') RETURNING id`;
  const countryId = country?.id ?? "";
  const [city] = await tx<{ id: string }[]>`
    INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
  const [user] = await tx<{ id: string }[]>`
    INSERT INTO users (email) VALUES ('capacity-admin@example.test') RETURNING id`;
  const florist = async (status: "active" | "demo", capacity: number) => {
    const id = await partner(tx, countryId, status);
    await tx`UPDATE fulfillment_partner SET capacity_per_day = ${capacity} WHERE id = ${id}`;
    await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${id}, ${city?.id ?? ""})`;
    return id;
  };
  const a = await florist("active", 15);
  const b = await florist("active", 15);
  const c = await florist("active", 8);
  await florist("demo", 15);
  await tx`INSERT INTO partner_capacity_day (partner_id, date, capacity, set_by_role, set_by)
           VALUES (${a}, ${PEAK_SUNDAY}, 40, 'admin', ${user?.id ?? ""})`;
  await tx`INSERT INTO partner_blackout (partner_id, date) VALUES (${b}, ${PEAK_SUNDAY})`;
  await tx`INSERT INTO country_calendar_day (country_id, date, kind, surcharge_minor, currency_code,
                                             order_cap)
           VALUES (${countryId}, ${PEAK_SUNDAY}, 'peak', 2500, 'PLN', 35)`;
  return { countryId, a, b, c };
}

async function orders(
  tx: Tx,
  countryId: string,
  mode: "live" | "test",
  count: number,
): Promise<string[]> {
  const ids: string[] = [];
  for (let n = 0; n < count; n += 1) {
    const customerId = await customer(tx);
    ids.push(
      await insertPlacedOrder(tx, {
        customerId,
        recipientId: await recipient(tx, customerId),
        countryId,
        mode,
      }),
    );
  }
  return ids;
}

describe.skipIf(server.url === undefined)(
  `spec 024 — dayCapacity and routing on per-date capacity${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "capacity");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-17: effective 35, held 34, remaining 1 and open; full after one more; noFlorists on a plain Sunday", async () => {
      const result = await rolledBack(scratch.sql, async (tx) => {
        const { countryId } = await world(tx);
        await orders(tx, countryId, "live", 34);
        for (const id of await orders(tx, countryId, "live", 2)) {
          await walkOrderTo(tx, id, "cancelled");
        }
        await orders(tx, countryId, "test", 3);
        const db = drizzleOver(tx, scratch.sql);
        const read = (mode: "live" | "test", date: string) =>
          dayCapacity(db, { countryIso: "XC", from: date, to: date, mode });
        const open = await read("live", PEAK_SUNDAY);
        await orders(tx, countryId, "live", 1);
        const full = await read("live", PEAK_SUNDAY);
        const plain = await read("test", PLAIN_SUNDAY);
        return {
          open,
          full: full[0]?.state,
          remaining: full[0]?.remaining,
          plain: plain[0]?.state,
        };
      });
      expect(result.open).toEqual([
        {
          date: PEAK_SUNDAY,
          floristCapacity: 40,
          orderCap: 35,
          effective: 35,
          held: 34,
          remaining: 1,
          state: "open",
        },
      ]);
      expect(result).toMatchObject({
        full: "full",
        remaining: 0,
        plain: "noFlorists",
      });
    });

    it("T-22: routing reads each florist's capacity for the date: the override, a day off, a peak-only Sunday", async () => {
      const result = await rolledBack(scratch.sql, async (tx) => {
        const w = await world(tx);
        const partners = await readRoutingPartners(
          drizzleOver(tx, scratch.sql),
          {
            countryId: w.countryId,
            status: "active",
            deliveryDate: PEAK_SUNDAY,
            productIds: [],
            now: new Date("2027-02-10T09:00:00Z"),
          },
        );
        const capacityOf = (id: string) =>
          partners.find((p) => p.partnerId === id)?.capacityOnDate;
        const weekday = await readRoutingPartners(
          drizzleOver(tx, scratch.sql),
          {
            countryId: w.countryId,
            status: "active",
            deliveryDate: "2027-02-15",
            productIds: [],
            now: new Date("2027-02-10T09:00:00Z"),
          },
        );
        return {
          a: capacityOf(w.a),
          b: capacityOf(w.b),
          c: capacityOf(w.c),
          cMonday: weekday.find((p) => p.partnerId === w.c)?.capacityOnDate,
        };
      });
      expect(result).toEqual({ a: 40, b: 0, c: 0, cMonday: 8 });
    });
  },
);
