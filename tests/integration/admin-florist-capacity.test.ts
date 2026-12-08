/**
 * The admin florist Capacity tab's reads and writes against a migrated database (spec 024 §5.2,
 * §5.3 last row; AC-23; TASK-498 carry-forward).
 *
 *  - An admin's day off on a date with orders needs a reason; with one it is saved and answers
 *    with the orders still with the florist, named by reference for the reroute.
 *  - `floristDaysAdminFacts` says who set each day off (an admin's audited insert, or the
 *    florist's own) and whether the destination is a demo country.
 *  - A role without `capacity.edit` writes nothing; a number below what is booked is refused.
 *  - Two admins editing one date at once are serialised: the second audit row's "before" is the
 *    first one's "after", so no edit is lost.
 *
 * Local disposable server only (`support/scratch-db.ts`).
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type CapacityRunners,
  addFloristDayOff,
  removeFloristDayOff,
  runDayForm,
  setFloristDayCapacity,
} from "../../src/modules/partners/capacity/commands.ts";
import {
  floristDaysAdminFacts,
  ordersToReroute,
  partnerTimeZone,
} from "../../src/modules/partners/capacity/read.ts";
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
const MONDAY = "2027-02-15";
const TUESDAY = "2027-02-16";
const NOW = new Date("2027-02-01T10:00:00Z");

describe.skipIf(server.url === undefined)(
  `spec 024: admin florist capacity${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let florist: string;
    let demoFlorist: string;
    const adminId = randomUUID();
    const secondAdmin = randomUUID();
    const floristUser = randomUUID();
    const orderIds: string[] = [];
    const admin = (reason?: string, userId = adminId) =>
      ({
        kind: "admin",
        userId,
        roles: ["ops"],
        ...(reason === undefined ? {} : { reason }),
      }) as const;

    const runners: CapacityRunners = {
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
        scratch.sql.begin(async (tx) => {
          await asApp(tx, {
            role: context.role,
            userId: context.userId ?? "",
            partnerIds: context.partnerIds ?? [],
          });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never,
      invalidate: async () => undefined,
      now: () => NOW,
    };
    const adminRead = <T>(
      fn: Parameters<CapacityRunners["admin"]>[1] extends (
        db: infer D,
      ) => Promise<unknown>
        ? (db: D) => Promise<T>
        : never,
    ): Promise<T> =>
      runners.admin({ userId: adminId, action: "partners.read" }, fn);

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "admin_capacity");
      await scratch.sql.begin(async (tx) => {
        await tx`INSERT INTO currency (code, minor_unit_exponent) VALUES ('PLN', 2) ON CONFLICT DO NOTHING`;
        await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English') ON CONFLICT DO NOTHING`;
        const countries: Record<string, string> = {};
        for (const [iso2, status] of [
          ["XL", "live"],
          ["XM", "demo"],
        ] as const) {
          const [country] = await tx<{ id: string }[]>`
            INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone, same_day_cutoff_local,
                                 delivery_days, sunday_delivery, status)
            VALUES (${iso2}, 'PLN', 800, 'Europe/Warsaw', '14:00', '{1,2,3,4,5,6}', 'peak', ${status})
            RETURNING id`;
          countries[iso2] = country?.id ?? "";
        }
        await tx`INSERT INTO users (id, email) VALUES (${adminId}, 'cap-admin@example.test'),
                   (${secondAdmin}, 'cap-admin-2@example.test'),
                   (${floristUser}, 'cap-florist@example.test')`;
        florist = await partner(tx, countries["XL"] ?? "", "active");
        demoFlorist = await partner(tx, countries["XM"] ?? "", "active");
        for (const [id, countryId] of [
          [florist, countries["XL"] ?? ""],
          [demoFlorist, countries["XM"] ?? ""],
        ] as const) {
          const [city] = await tx<{ id: string }[]>`
            INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
          await tx`UPDATE fulfillment_partner SET capacity_per_day = 12 WHERE id = ${id}`;
          await tx`INSERT INTO partner_coverage (partner_id, city_id) VALUES (${id}, ${city?.id ?? ""})`;
        }
        const customerId = await customer(tx);
        for (let n = 0; n < 2; n += 1) {
          const orderId = await insertPlacedOrder(tx, {
            customerId,
            recipientId: await recipient(tx, customerId),
            countryId: countries["XL"] ?? "",
            mode: "live",
          });
          orderIds.push(orderId);
          await tx`INSERT INTO order_assignment (order_id, partner_id, sla_expires_at, attempt)
                   VALUES (${orderId}, ${florist}, now() + interval '1 hour', 1)`;
        }
      });
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("refuses a role without capacity.edit and writes nothing", async () => {
      const result = await setFloristDayCapacity(
        { kind: "admin", userId: adminId, roles: ["content"] },
        florist,
        { date: TUESDAY, capacity: 30 },
        runners,
      );
      expect(result).toEqual({ ok: false, reason: "forbidden" });
      const [row] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM partner_capacity_day WHERE partner_id = ${florist}`;
      expect(row?.n).toBe(0);
    });

    it("refuses a number below what the florist has booked, with the count", async () => {
      expect(
        await runDayForm(
          admin(),
          florist,
          { intent: "set", date: SUNDAY, capacity: 1 },
          runners,
        ),
      ).toEqual({
        ok: false,
        reason: "CAPACITY_BELOW_COMMITTED",
        committed: 2,
      });
    });

    it("asks for a reason before a day with orders becomes a day off, then names the orders", async () => {
      expect(
        await runDayForm(
          admin(),
          florist,
          { intent: "off", date: SUNDAY },
          runners,
        ),
      ).toEqual({ ok: false, reason: "reason_required" });
      const saved = await runDayForm(
        admin("Shop closed for repairs"),
        florist,
        { intent: "off", date: SUNDAY, reason: "Shop closed for repairs" },
        runners,
      );
      if (!saved.ok) throw new Error("the admin's day off is saved");
      expect(saved.affectedAssignmentIds).toHaveLength(2);
      const orders = await adminRead((db) =>
        ordersToReroute(db, saved.affectedAssignmentIds),
      );
      expect(orders.map((order) => order.orderId).sort()).toEqual(
        [...orderIds].sort(),
      );
      for (const order of orders) expect(order.reference).toMatch(/^FO-/u);
      expect(await adminRead((db) => ordersToReroute(db, []))).toEqual([]);
      expect(await adminRead((db) => partnerTimeZone(db, florist))).toBe(
        "Europe/Warsaw",
      );
    });

    it("says who set each day off: the admin's audited insert, or the florist's own", async () => {
      const own = await addFloristDayOff(
        { kind: "florist", userId: floristUser, partnerIds: [florist] },
        florist,
        { date: MONDAY, reason: "day_off" },
        runners,
      );
      expect(own.ok).toBe(true);
      const read = await adminRead((db) =>
        floristDaysAdminFacts(db, florist, NOW),
      );
      if (read === null) throw new Error("admin reads the florist");
      expect(read.demo).toBe(false);
      expect(read.countryIso).toBe("XL");
      const rows = floristDayRows(read.facts);
      expect(rows.find((row) => row.date === SUNDAY)).toMatchObject({
        state: "dayOff",
        booked: 2,
        setBy: "admin",
      });
      expect(rows.find((row) => row.date === MONDAY)).toMatchObject({
        state: "dayOff",
        setBy: "florist",
      });
    });

    it("gives a day the florist re-adds after an admin's back to the florist", async () => {
      await removeFloristDayOff(admin(), florist, { date: SUNDAY }, runners);
      const again = await addFloristDayOff(
        { kind: "florist", userId: floristUser, partnerIds: [florist] },
        florist,
        { date: TUESDAY, reason: "day_off" },
        runners,
      );
      expect(again.ok).toBe(true);
      await removeFloristDayOff(admin(), florist, { date: TUESDAY }, runners);
      await addFloristDayOff(
        { kind: "florist", userId: floristUser, partnerIds: [florist] },
        florist,
        { date: TUESDAY, reason: "day_off" },
        runners,
      );
      const read = await adminRead((db) =>
        floristDaysAdminFacts(db, florist, NOW),
      );
      expect(read?.facts.daysOffBy?.get(TUESDAY)).toBe("florist");
      expect(read?.facts.daysOff.has(SUNDAY)).toBe(false);
    });

    it("serialises two admins editing one date: no edit is lost", async () => {
      const date = "2027-02-20";
      const results = await Promise.all([
        setFloristDayCapacity(
          admin(undefined, adminId),
          florist,
          { date, capacity: 20 },
          runners,
        ),
        setFloristDayCapacity(
          admin(undefined, secondAdmin),
          florist,
          { date, capacity: 30 },
          runners,
        ),
      ]);
      expect(results.every((result) => result.ok)).toBe(true);
      const audit = await scratch.sql<
        { before: { capacity?: number } | null; after: { capacity: number } }[]
      >`
        SELECT before, after FROM audit_log
         WHERE entity_table = 'partner_capacity_day' AND entity_id = ${`${florist}:${date}`}
         ORDER BY at`;
      expect(audit).toHaveLength(2);
      const [first, second] = audit;
      expect(first?.before).toBeNull();
      expect(second?.before?.capacity).toBe(first?.after.capacity);
      const [stored] = await scratch.sql<{ capacity: number }[]>`
        SELECT capacity FROM partner_capacity_day WHERE partner_id = ${florist} AND date = ${date}`;
      expect(stored?.capacity).toBe(second?.after.capacity);
    });

    it("reads a demo country's florist as demo, and still saves its numbers", async () => {
      const saved = await setFloristDayCapacity(
        admin(),
        demoFlorist,
        { date: SUNDAY, capacity: 15 },
        runners,
      );
      expect(saved).toEqual({ ok: true, affectedAssignmentIds: [] });
      const read = await adminRead((db) =>
        floristDaysAdminFacts(db, demoFlorist, NOW),
      );
      expect(read?.demo).toBe(true);
      expect(
        read === null || read === undefined
          ? undefined
          : floristDayRows(read.facts).find((row) => row.date === SUNDAY),
      ).toMatchObject({ capacity: 15, setBy: "admin" });
    });
  },
);
