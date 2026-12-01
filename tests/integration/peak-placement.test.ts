/**
 * Spec 024 TASK-497, integration layer: `assertDateHasCapacity` inside `place` (T-20, AC-20;
 * AC-24's placement half). Two connections race for the last slot of a (destination, date):
 * exactly one order is written, the other placement is refused with `DATE_FULLY_BOOKED` before
 * any row exists; the winner reports the date it filled (the caller's one purge). A placement
 * that leaves a slot reports nothing; with the flag off, or in `demo`, nothing is checked.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  isOrderEngineError,
  place,
  type PlaceOrderInput,
} from "@/modules/orders";

import {
  placeInput,
  registerFixtureEventSchemas,
} from "../fixtures/order-engine.ts";
import {
  country,
  customer,
  partner,
  recipient,
  unique,
} from "./support/rows.ts";
import {
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();
registerFixtureEventSchemas();

/** A Monday, a regular delivery weekday of the fixture country. */
const MONDAY = "2027-02-15";
const ON = async (): Promise<boolean> => true;
const OFF = async (): Promise<boolean> => false;

interface World {
  readonly iso2: string;
  readonly countryId: string;
  readonly productId: string;
  readonly customerId: string;
}

let isoCounter = 400 + Math.floor(Math.random() * 200);
function nextIso(): string {
  isoCounter += 1;
  const n = isoCounter % 676;
  return String.fromCharCode(65 + Math.floor(n / 26), 65 + (n % 26));
}

/** A destination whose one `demo` florist (the `test` mode's) makes `capacity` a day. */
async function world(tx: Tx, capacity: number): Promise<World> {
  const iso2 = nextIso();
  const countryId = await country(tx, iso2);
  await tx`UPDATE country SET delivery_days = '{1,2,3,4,5,6}', sunday_delivery = 'none'
           WHERE id = ${countryId}`;
  const [city] = await tx<{ id: string }[]>`
    INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
  const florist = await partner(tx, countryId, "demo");
  // A capacity of 0 is the florist's day off on the date (the column refuses a 0 default).
  await tx`UPDATE fulfillment_partner SET capacity_per_day = ${Math.max(capacity, 1)}
           WHERE id = ${florist}`;
  if (capacity === 0) {
    await tx`INSERT INTO partner_blackout (partner_id, date) VALUES (${florist}, ${MONDAY})`;
  }
  await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${florist}, ${city?.id ?? ""})`;
  const [product] = await tx<{ id: string }[]>`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                         substitution_class, freshness_days)
    VALUES (${unique("SKU-")}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
    RETURNING id`;
  return {
    iso2,
    countryId,
    productId: product?.id ?? "",
    customerId: await customer(tx),
  };
}

async function inputFor(
  tx: Tx,
  at: World,
  mode: "test" | "demo" = "test",
): Promise<PlaceOrderInput> {
  return placeInput(
    {
      countryId: at.countryId,
      customerId: at.customerId,
      recipientId: await recipient(tx, at.customerId),
      productId: at.productId,
    },
    { mode, deliveryDate: MONDAY },
  );
}

async function ordersOn(db: ScratchDatabase, at: World): Promise<number> {
  const [row] = await db.sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM "order"
     WHERE destination_country_id = ${at.countryId} AND delivery_date = ${MONDAY}::date`;
  return row?.n ?? -1;
}

describe.skipIf(server.url === undefined)(
  "assertDateHasCapacity in place (spec 024 AC-20)",
  () => {
    let db: ScratchDatabase;

    beforeAll(async () => {
      db = await scratchDatabase(server.url ?? "", "peak_placement", {
        migrate: true,
      });
    }, 180_000);

    afterAll(async () => {
      await db.drop();
    });

    /** One placement in its own transaction on its own connection. */
    const placeOn = (input: PlaceOrderInput, gate = ON) =>
      db.sql.begin((tx) =>
        place(input, { db: runnerOf(tx), capacityGate: gate }),
      );

    it("two connections race for the last slot: one order, one DATE_FULLY_BOOKED", async () => {
      const at = await db.sql.begin((tx) => world(tx, 1));
      const [a, b] = await db.sql.begin(async (tx) => [
        await inputFor(tx, at),
        await inputFor(tx, at),
      ]);
      const results = await Promise.allSettled([placeOn(a), placeOn(b)]);
      const won = results.filter((r) => r.status === "fulfilled");
      const lost = results.filter((r) => r.status === "rejected");
      expect(won).toHaveLength(1);
      expect(lost).toHaveLength(1);
      const reason = (lost[0] as PromiseRejectedResult).reason as unknown;
      expect(isOrderEngineError(reason, "DATE_FULLY_BOOKED")).toBe(true);
      expect(
        isOrderEngineError(reason) ? reason.detail.deliveryDate : undefined,
      ).toBe(MONDAY);
      // The winner took the last slot: it names the date for the caller's one purge.
      expect(
        (won[0] as PromiseFulfilledResult<{ filled?: unknown }>).value.filled,
      ).toStrictEqual({ countryIso: at.iso2, date: MONDAY });
      expect(await ordersOn(db, at)).toBe(1);
      // The loser wrote nothing: no purchase of its own, no event for a second order.
      const [purchases] = await db.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM purchase p
         WHERE EXISTS (SELECT 1 FROM "order" o WHERE o.purchase_id = p.id
                        AND o.destination_country_id = ${at.countryId})
            OR NOT EXISTS (SELECT 1 FROM "order" o WHERE o.purchase_id = p.id)`;
      expect(purchases?.n).toBe(1);
    });

    it("a placement that leaves a slot reports no filled date (no purge)", async () => {
      const at = await db.sql.begin((tx) => world(tx, 3));
      const input = await db.sql.begin((tx) => inputFor(tx, at));
      const result = await placeOn(input);
      expect(result.filled).toBeUndefined();
      expect(await ordersOn(db, at)).toBe(1);
    });

    it("with the flag off a full date is not checked (capacity unmodelled)", async () => {
      const at = await db.sql.begin((tx) => world(tx, 1));
      const [a, b] = await db.sql.begin(async (tx) => [
        await inputFor(tx, at),
        await inputFor(tx, at),
      ]);
      await placeOn(a, OFF);
      await placeOn(b, OFF);
      expect(await ordersOn(db, at)).toBe(2);
    });

    it("no calendar rows: placement succeeds with capacity checked", async () => {
      const at = await db.sql.begin((tx) => world(tx, 2));
      const [rows] = await db.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM country_calendar_day WHERE country_id = ${at.countryId}`;
      expect(rows?.n).toBe(0);
      const input = await db.sql.begin((tx) => inputFor(tx, at));
      const result = await placeOn(input);
      expect(result.orderId).toMatch(/^[0-9a-f-]{36}$/u);
      expect(await ordersOn(db, at)).toBe(1);
    });

    it("an unreadable flag leaves capacity unmodelled: the order is placed, not refused", async () => {
      const at = await db.sql.begin((tx) => world(tx, 1));
      const input = await db.sql.begin((tx) => inputFor(tx, at));
      const broken = async (): Promise<boolean> => {
        throw new Error("flag store unreachable");
      };
      await placeOn(input, broken);
      expect(await ordersOn(db, at)).toBe(1);
    });

    it("a demo order takes no slot and is never refused", async () => {
      const at = await db.sql.begin((tx) => world(tx, 0));
      const input = await db.sql.begin((tx) => inputFor(tx, at, "demo"));
      await placeOn(input);
      expect(await ordersOn(db, at)).toBe(1);
    });

    it("a date no florist works is refused (noFlorists)", async () => {
      const at = await db.sql.begin((tx) => world(tx, 0));
      const input = await db.sql.begin((tx) => inputFor(tx, at));
      await expect(placeOn(input)).rejects.toSatisfy((error: unknown) =>
        isOrderEngineError(error, "DATE_FULLY_BOOKED"),
      );
      expect(await ordersOn(db, at)).toBe(0);
    });
  },
);
