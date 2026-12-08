/**
 * The florist "Your days" reads and commands, and the admin calendar's read, against a migrated
 * database (spec 024 §5.2, §5.3; AC-23, AC-30, AC-31; TASK-498).
 *
 *  - A florist reads its own next days in its own partner context: overrides with who set them,
 *    days off, what it committed, the busy day; another florist's id reads as nothing, and its
 *    rows can be neither read nor written (row-level security, not only the command's check).
 *  - `clearFloristDayCapacity`, `removeFloristDayOff` and `setFloristDefaultCapacity` keep a
 *    florist's committed orders: a usual number or a cleared date below them is refused with the
 *    count; a florist cannot change another florist's usual number.
 *  - `countryCalendar` returns the month's state and the chosen date's florists, and leaves the
 *    capacity blank when the flag is off.
 *
 * Local disposable server only (`support/scratch-db.ts`).
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { countryCalendar } from "../../src/modules/admin/calendar.ts";
import {
  type CapacityRunners,
  type SystemRunner,
  addFloristDayOff,
  clearFloristDayCapacity,
  removeFloristDayOff,
  setFloristDayCapacity,
  setFloristDefaultCapacity,
} from "../../src/modules/partners/capacity/commands.ts";
import { floristDaysFacts } from "../../src/modules/partners/capacity/read.ts";
import { floristDayRows } from "../../src/modules/partners/capacity/view.ts";
import { insertPlacedOrder } from "../fixtures/order-state.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import { customer, partner, recipient } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/** `insertPlacedOrder`'s delivery date: a Sunday. */
const SUNDAY = "2027-02-14";
const NOW = new Date("2027-02-01T10:00:00Z");

describe.skipIf(server.url === undefined)(
  `spec 024: florist days${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let countryId: string;
    let florist: string;
    let other: string;
    const adminId = randomUUID();
    const floristUser = randomUUID();
    const otherUser = randomUUID();
    const me = () =>
      ({
        kind: "florist",
        userId: floristUser,
        partnerIds: [florist],
      }) as const;

    const inContext = <T>(
      role: string,
      partnerIds: readonly string[],
      userId: string,
      fn: (
        db: Parameters<Parameters<CapacityRunners["florist"]>[1]>[0],
      ) => Promise<T>,
    ): Promise<T> =>
      scratch.sql.begin(async (tx) => {
        await asApp(tx, { role, userId, partnerIds });
        return fn(drizzleOver(tx, scratch.sql));
      }) as never;

    const system: SystemRunner = (job, fn) =>
      scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        await tx`SELECT set_config('app.request_id', ${`system:${job}`}, true)`;
        return fn(drizzleOver(tx, scratch.sql));
      }) as never;

    const runners: CapacityRunners & { system: SystemRunner } = {
      admin: (context, fn) =>
        scratch.sql.begin(async (tx) => {
          await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
          await asApp(tx, {
            role: "admin",
            ...(context.userId === undefined ? {} : { userId: context.userId }),
          });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never,
      florist: (context, fn) =>
        inContext(
          context.role,
          context.partnerIds ?? [],
          context.userId ?? "",
          fn,
        ),
      system,
      invalidate: async () => undefined,
      now: () => NOW,
    };

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "florist_days");
      await scratch.sql.begin(async (tx) => {
        await tx`INSERT INTO currency (code, minor_unit_exponent) VALUES ('PLN', 2) ON CONFLICT DO NOTHING`;
        await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English') ON CONFLICT DO NOTHING`;
        const [country] = await tx<{ id: string }[]>`
          INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone, same_day_cutoff_local,
                               delivery_days, sunday_delivery, status)
          VALUES ('XD', 'PLN', 800, 'Europe/Warsaw', '14:00', '{1,2,3,4,5,6}', 'peak', 'live')
          RETURNING id`;
        countryId = country?.id ?? "";
        const [city] = await tx<{ id: string }[]>`
          INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
        await tx`INSERT INTO users (id, email) VALUES (${adminId}, 'days-admin@example.test'),
                   (${floristUser}, 'days-florist@example.test'),
                   (${otherUser}, 'days-other@example.test')`;
        await tx`INSERT INTO occasion (key, kind) VALUES ('valentines', 'seasonal') ON CONFLICT DO NOTHING`;
        await tx`INSERT INTO country_calendar_day (country_id, date, kind, occasion_key, source)
                 VALUES (${countryId}, ${SUNDAY}, 'peak', 'valentines', 'seed')`;
        florist = await partner(tx, countryId, "active");
        other = await partner(tx, countryId, "active");
        for (const id of [florist, other]) {
          await tx`UPDATE fulfillment_partner SET capacity_per_day = 12 WHERE id = ${id}`;
          await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${id}, ${city?.id ?? ""})`;
        }
        const customerId = await customer(tx);
        for (let n = 0; n < 2; n += 1) {
          const orderId = await insertPlacedOrder(tx, {
            customerId,
            recipientId: await recipient(tx, customerId),
            countryId,
            mode: "live",
          });
          await tx`INSERT INTO order_assignment (order_id, partner_id, sla_expires_at, attempt)
                   VALUES (${orderId}, ${florist}, now() + interval '1 hour', 1)`;
        }
        await tx`INSERT INTO partner_capacity_day (partner_id, date, capacity, set_by_role, set_by)
                 VALUES (${other}, ${SUNDAY}, 9, 'admin', ${adminId})`;
      });
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("AC-30: a florist reads its own next days, and another florist's id reads as nothing", async () => {
      const set = await setFloristDayCapacity(
        me(),
        florist,
        { date: SUNDAY, capacity: 40 },
        runners,
      );
      expect(set).toEqual({ ok: true, affectedAssignmentIds: [] });
      const facts = await inContext("partner", [florist], floristUser, (db) =>
        floristDaysFacts(db, florist, NOW),
      );
      if (facts === null) throw new Error("the florist reads its own days");
      const sunday = floristDayRows(facts).find((row) => row.date === SUNDAY);
      expect(sunday).toEqual({
        date: SUNDAY,
        state: "open",
        booked: 2,
        capacity: 40,
        setBy: "florist",
        occasionKey: "valentines",
        editable: true,
      });
      const foreign = await inContext("partner", [florist], floristUser, (db) =>
        floristDaysFacts(db, other, NOW),
      );
      expect(foreign).toBeNull();
    });

    it("AC-23: row-level security keeps florist A out of florist B's capacity rows", async () => {
      const seen = await scratch.sql.begin(async (tx) => {
        await asApp(tx, {
          role: "partner",
          userId: floristUser,
          partnerIds: [florist],
        });
        return tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM partner_capacity_day WHERE partner_id = ${other}`;
      });
      expect(seen[0]?.n).toBe(0);
      await expect(
        scratch.sql.begin(async (tx) => {
          await asApp(tx, {
            role: "partner",
            userId: floristUser,
            partnerIds: [florist],
          });
          await tx`INSERT INTO partner_capacity_day (partner_id, date, capacity, set_by_role, set_by)
                   VALUES (${other}, '2027-02-16', 3, 'florist', ${floristUser})`;
        }),
      ).rejects.toThrow(/row-level security/u);
      const forged = await setFloristDayCapacity(
        me(),
        other,
        { date: "2027-02-16", capacity: 3 },
        runners,
      );
      expect(forged).toEqual({ ok: false, reason: "forbidden" });
      const usual = await setFloristDefaultCapacity(
        me(),
        other,
        { capacity: 30 },
        runners,
      );
      expect(usual).toEqual({ ok: false, reason: "forbidden" });
      const [row] = await scratch.sql<{ capacity: number }[]>`
        SELECT capacity_per_day AS capacity FROM fulfillment_partner WHERE id = ${other}`;
      expect(row?.capacity).toBe(12);
    });

    it("AC-23: going back to the usual number on a Sunday with orders is refused with the count", async () => {
      const result = await clearFloristDayCapacity(
        me(),
        florist,
        { date: SUNDAY },
        runners,
      );
      expect(result).toEqual({
        ok: false,
        reason: "CAPACITY_BELOW_COMMITTED",
        committed: 2,
      });
      const [kept] = await scratch.sql<{ capacity: number }[]>`
        SELECT capacity FROM partner_capacity_day WHERE partner_id = ${florist} AND date = ${SUNDAY}`;
      expect(kept?.capacity).toBe(40);
    });

    it("clears a date with no orders back to the usual number", async () => {
      await setFloristDayCapacity(
        me(),
        florist,
        { date: "2027-02-16", capacity: 20 },
        runners,
      );
      const result = await clearFloristDayCapacity(
        me(),
        florist,
        { date: "2027-02-16" },
        runners,
      );
      expect(result.ok).toBe(true);
      const [left] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM partner_capacity_day
         WHERE partner_id = ${florist} AND date = '2027-02-16'`;
      expect(left?.n).toBe(0);
    });

    it("a day off is refused on a date with orders, and a day off without orders is opened again", async () => {
      const refused = await addFloristDayOff(
        me(),
        florist,
        { date: SUNDAY, reason: "day_off" },
        runners,
      );
      expect(refused).toEqual({
        ok: false,
        reason: "DAY_OFF_HAS_ORDERS",
        committed: 2,
      });
      const added = await addFloristDayOff(
        me(),
        florist,
        { date: "2027-02-17", reason: "day_off" },
        runners,
      );
      expect(added.ok).toBe(true);
      const removed = await removeFloristDayOff(
        me(),
        florist,
        { date: "2027-02-17" },
        runners,
      );
      expect(removed.ok).toBe(true);
      const [left] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM partner_blackout WHERE partner_id = ${florist}`;
      expect(left?.n).toBe(0);
    });

    it("the usual number is never below the orders on a coming day that follows it", async () => {
      // Make Sunday a usual delivery day and drop its own number, so its 2 orders follow the usual.
      await scratch.sql`UPDATE country SET sunday_delivery = 'always', delivery_days = '{1,2,3,4,5,6,7}'
                         WHERE id = ${countryId}`;
      await scratch.sql`DELETE FROM partner_capacity_day WHERE partner_id = ${florist}`;
      const refused = await setFloristDefaultCapacity(
        me(),
        florist,
        { capacity: 1 },
        runners,
      );
      expect(refused).toEqual({
        ok: false,
        reason: "CAPACITY_BELOW_COMMITTED",
        committed: 2,
      });
      const saved = await setFloristDefaultCapacity(
        me(),
        florist,
        { capacity: 2 },
        runners,
      );
      expect(saved.ok).toBe(true);
      const invalid = await setFloristDefaultCapacity(
        me(),
        florist,
        { capacity: 0 },
        runners,
      );
      expect(invalid).toEqual({ ok: false, reason: "invalid" });
      const [row] = await scratch.sql<{ capacity: number }[]>`
        SELECT capacity_per_day AS capacity FROM fulfillment_partner WHERE id = ${florist}`;
      expect(row?.capacity).toBe(2);
      await scratch.sql`UPDATE country SET sunday_delivery = 'peak', delivery_days = '{1,2,3,4,5,6}'
                         WHERE id = ${countryId}`;
    });

    it("AC-31: the admin calendar gives the date's florists, and blank capacity with the flag off", async () => {
      const deps = (flag: boolean) => ({
        run: runners.admin,
        flagOn: async () => flag,
      });
      const counted = await countryCalendar(
        { userId: adminId },
        { iso2: "XD", month: "2027-02", date: SUNDAY },
        deps(true),
      );
      const sunday = counted?.days.find((day) => day.date === SUNDAY);
      expect(sunday?.kind).toBe("peak");
      expect(sunday?.deliveryDay).toBe(true);
      expect(sunday?.capacity?.held).toBe(2);
      // The usual 12 does not count on a peak Sunday; B's own 9 does. A has the 2 orders.
      expect(
        (counted?.florists ?? [])
          .toSorted((left, right) => right.committed - left.committed)
          .map((row) => [
            row.override,
            row.setBy,
            row.effective,
            row.committed,
          ]),
      ).toEqual([
        [null, null, 0, 2],
        [9, "admin", 9, 0],
      ]);
      expect(
        counted?.days.find((day) => day.date === "2027-02-07")?.state,
      ).toBe("notDeliveryDay");
      const blank = await countryCalendar(
        { userId: adminId },
        { iso2: "XD", month: "2027-02", date: SUNDAY },
        deps(false),
      );
      expect(blank?.capacityCounted).toBe(false);
      expect(
        blank?.days.every((day) => day.capacity === null && day.state === null),
      ).toBe(true);
      expect(blank?.florists).toEqual([]);
    });
  },
);
