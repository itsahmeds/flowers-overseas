/**
 * The calendar and florist capacity commands against a migrated database (spec 024 §5.2; §10
 * T-04, T-05's write half, T-23; AC-4, AC-5, AC-23; TASK-496).
 *
 *  - T-04: `upsertCalendarDay` twice for one date leaves one active row and one retired, writes
 *    an audit row per row written, and invalidates exactly `delivery:{iso2}` and `catalog:{iso2}`
 *    after commit; a role without `calendar.edit` changes nothing; a cap below the held orders is
 *    `CAP_BELOW_HELD`.
 *  - AC-5: `applyPeakSuggestions` writes the chosen `new` suggestion and never a closed holiday.
 *  - T-23: a florist's capacity below its committed orders is refused with the count; a day off
 *    on such a date is refused for the florist and allowed for an admin with a reason, which gets
 *    the affected assignment back; a florist cannot act for another florist.
 *  - T-24 (capacity half, AC-24; TASK-497): a saved day capacity or day off for a date in the next
 *    21 days purges `delivery:{iso2}` once; day 22 and a refused edit purge nothing.
 *
 * Local disposable server only (`support/scratch-db.ts`).
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type CalendarAdminRunner,
  applyPeakSuggestions,
  upsertCalendarDay,
} from "../../src/modules/geo/db/calendar-commands.ts";
import {
  type CapacityRunners,
  addFloristDayOff,
  setFloristDayCapacity,
} from "../../src/modules/partners/capacity/commands.ts";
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

const DATE = "2027-02-14";

describe.skipIf(server.url === undefined)(
  `spec 024 — calendar and capacity commands${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let countryId: string;
    let florist: string;
    let other: string;
    let orderId: string;
    const adminId = randomUUID();
    const floristUser = randomUUID();
    const admin = { userId: adminId, roles: ["admin"] } as const;

    const run: CalendarAdminRunner = (context, fn) =>
      scratch.sql.begin(async (tx) => {
        await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
        if (context.reason !== undefined) {
          await tx`SELECT set_config('app.audit_reason', ${context.reason}, true)`;
        }
        await asApp(tx, {
          role: "admin",
          ...(context.userId === undefined ? {} : { userId: context.userId }),
        });
        return fn(drizzleOver(tx, scratch.sql));
      }) as never;

    const runners: CapacityRunners = {
      admin: run,
      florist: (context, fn) =>
        scratch.sql.begin(async (tx) => {
          await asApp(tx, {
            role: context.role,
            ...(context.userId === undefined ? {} : { userId: context.userId }),
            partnerIds: context.partnerIds ?? [],
          });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never,
    };

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "calendar_cmd");
      await scratch.sql.begin(async (tx) => {
        await tx`INSERT INTO currency (code, minor_unit_exponent) VALUES ('PLN', 2) ON CONFLICT DO NOTHING`;
        await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English') ON CONFLICT DO NOTHING`;
        const [country] = await tx<{ id: string }[]>`
          INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone)
          VALUES ('XK', 'PLN', 800, 'Europe/Warsaw') RETURNING id`;
        countryId = country?.id ?? "";
        await tx`INSERT INTO users (id, email) VALUES (${adminId}, 'calendar-admin@example.test'),
                                                       (${floristUser}, 'calendar-florist@example.test')`;
        await tx`INSERT INTO occasion (key, kind) VALUES ('valentines', 'seasonal'), ('all_saints', 'seasonal')
                 ON CONFLICT DO NOTHING`;
        for (const [key, rule] of [
          ["valentines", { kind: "fixed", month: 2, day: 14 }],
          ["all_saints", { kind: "fixed", month: 11, day: 1 }],
        ] as const) {
          await tx`INSERT INTO occasion_country (occasion_id, country_id, rule_type, rule, observed, peak)
                   SELECT id, ${countryId}, 'fixed', ${tx.json(rule)}, true, true FROM occasion WHERE key = ${key}`;
        }
        await tx`INSERT INTO country_holiday (country_id, date, name, closed)
                 VALUES (${countryId}, '2028-11-01', 'delivery.holiday.test', true)`;
        florist = await partner(tx, countryId, "active");
        other = await partner(tx, countryId, "active");
        const customerId = await customer(tx);
        orderId = await insertPlacedOrder(tx, {
          customerId,
          recipientId: await recipient(tx, customerId),
          countryId,
          mode: "live",
        });
        // An open offer: committed, like an accepted one.
        await tx`INSERT INTO order_assignment (order_id, partner_id, sla_expires_at, attempt)
                 VALUES (${orderId}, ${florist}, now() + interval '1 hour', 1)`;
      });
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-04: supersedes, audits each row written and invalidates the two tags after commit", async () => {
      const tags: (readonly string[])[] = [];
      const deps = {
        run,
        invalidate: async (list: readonly string[]) => {
          tags.push(list);
        },
      };
      const first = await upsertCalendarDay(
        admin,
        {
          countryIso: "XK",
          date: DATE,
          kind: "peak",
          surcharge: { amountMinor: 2500 },
        },
        deps,
      );
      const second = await upsertCalendarDay(
        admin,
        {
          countryIso: "XK",
          date: DATE,
          kind: "peak",
          surcharge: { amountMinor: 3000 },
          orderCap: 1,
        },
        deps,
      );
      const rows = await scratch.sql<
        { surcharge: number; retired: boolean; currency: string }[]
      >`
        SELECT surcharge_minor::int AS surcharge, retired_at IS NOT NULL AS retired,
               currency_code AS currency
          FROM country_calendar_day WHERE country_id = ${countryId} AND date = ${DATE}
         ORDER BY created_at, retired_at NULLS LAST`;
      const [audit] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM audit_log
         WHERE entity_table = 'country_calendar_day' AND action = 'calendar_day.upsert'`;
      expect([first.ok, second.ok]).toEqual([true, true]);
      expect(rows).toEqual([
        { surcharge: 2500, retired: true, currency: "PLN" },
        { surcharge: 3000, retired: false, currency: "PLN" },
      ]);
      // Insert, then retire and insert: one audit row per row the two calls wrote.
      expect(audit?.n).toBe(3);
      expect(tags).toEqual([
        ["delivery:XK", "catalog:XK"],
        ["delivery:XK", "catalog:XK"],
      ]);
    });

    it("T-04: a role without calendar.edit changes nothing, and a cap below the held orders is refused", async () => {
      const calls: (readonly string[])[] = [];
      const deps = {
        run,
        invalidate: async (list: readonly string[]) => {
          calls.push(list);
        },
      };
      const before = await scratch.sql<{ id: string }[]>`
        SELECT id FROM country_calendar_day WHERE country_id = ${countryId} AND retired_at IS NULL`;
      const forbidden = await upsertCalendarDay(
        { userId: adminId, roles: ["finance"] },
        { countryIso: "XK", date: DATE, kind: "closed" },
        deps,
      );
      const capped = await upsertCalendarDay(
        admin,
        { countryIso: "XK", date: DATE, kind: "peak", orderCap: 0 },
        deps,
      );
      const after = await scratch.sql<{ id: string }[]>`
        SELECT id FROM country_calendar_day WHERE country_id = ${countryId} AND retired_at IS NULL`;
      expect(forbidden).toEqual({ ok: false, reason: "forbidden" });
      expect(capped).toEqual({ ok: false, reason: "CAP_BELOW_HELD", held: 1 });
      expect(after).toEqual(before);
      expect(calls).toEqual([]);
    });

    it("AC-5: applyPeakSuggestions writes the chosen new date and never a closed holiday", async () => {
      const read: Parameters<typeof applyPeakSuggestions>[2] = (fn) =>
        scratch.sql.begin((tx) => fn(drizzleOver(tx, scratch.sql))) as never;
      const results = await applyPeakSuggestions(
        admin,
        {
          iso2: "XK",
          year: 2028,
          dates: ["2028-02-14", "2028-11-01"],
          defaults: { surcharge: { amountMinor: 2500 } },
        },
        read,
        { run, invalidate: async () => undefined },
      );
      const written = await scratch.sql<{ date: string; occasion: string }[]>`
        SELECT to_char(date, 'YYYY-MM-DD') AS date, occasion_key AS occasion
          FROM country_calendar_day
         WHERE country_id = ${countryId} AND date >= '2028-01-01' AND retired_at IS NULL`;
      expect(results.map((result) => result.ok)).toEqual([true]);
      expect(written).toEqual([{ date: "2028-02-14", occasion: "valentines" }]);
    });

    it("T-23: a capacity below the committed orders is refused with the count; one at it is saved", async () => {
      const me = {
        kind: "florist",
        userId: floristUser,
        partnerIds: [florist],
      } as const;
      const below = await setFloristDayCapacity(
        me,
        florist,
        { date: DATE, capacity: 0 },
        runners,
      );
      const at = await setFloristDayCapacity(
        me,
        florist,
        { date: DATE, capacity: 1 },
        runners,
      );
      const forOther = await setFloristDayCapacity(
        me,
        other,
        { date: DATE, capacity: 9 },
        runners,
      );
      const rows = await scratch.sql<
        { partner: string; capacity: number; role: string }[]
      >`
        SELECT partner_id AS partner, capacity, set_by_role AS role FROM partner_capacity_day`;
      expect(below).toEqual({
        ok: false,
        reason: "CAPACITY_BELOW_COMMITTED",
        committed: 1,
      });
      expect(at).toEqual({ ok: true, affectedAssignmentIds: [] });
      expect(forOther).toEqual({ ok: false, reason: "forbidden" });
      expect(rows).toEqual([
        { partner: florist, capacity: 1, role: "florist" },
      ]);
    });

    it("T-23: a day off on a date with orders is refused for the florist, allowed for an admin with a reason", async () => {
      const me = {
        kind: "florist",
        userId: floristUser,
        partnerIds: [florist],
      } as const;
      const refused = await addFloristDayOff(
        me,
        florist,
        { date: DATE, reason: "illness" },
        runners,
      );
      const noReason = await addFloristDayOff(
        { kind: "admin", userId: adminId, roles: ["ops"] },
        florist,
        { date: DATE, reason: "illness" },
        runners,
      );
      const allowed = await addFloristDayOff(
        {
          kind: "admin",
          userId: adminId,
          roles: ["ops"],
          reason: "Florist called in sick",
        },
        florist,
        { date: DATE, reason: "illness" },
        runners,
      );
      const [assignment] = await scratch.sql<{ id: string }[]>`
        SELECT id FROM order_assignment WHERE order_id = ${orderId}`;
      const [blackouts] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM partner_blackout WHERE partner_id = ${florist} AND date = ${DATE}`;
      expect(refused).toEqual({
        ok: false,
        reason: "DAY_OFF_HAS_ORDERS",
        committed: 1,
      });
      expect(noReason).toEqual({ ok: false, reason: "reason_required" });
      expect(allowed).toEqual({
        ok: true,
        affectedAssignmentIds: [assignment?.id],
      });
      expect(blackouts?.n).toBe(1);
    });

    describe("T-24: a capacity edit purges delivery:{iso2} once, only for a date in the next 21 days", () => {
      // Sunday 10 January 2027: day 21 is 31 January, day 22 is 1 February.
      const NOW = new Date("2027-01-10T09:00:00Z");
      const otherFlorist = () =>
        ({
          kind: "florist",
          userId: floristUser,
          partnerIds: [other],
        }) as const;
      const spied = () => {
        const calls: (readonly string[])[] = [];
        const spy: CapacityRunners = {
          ...runners,
          now: () => NOW,
          invalidate: (tags) => {
            calls.push(tags);
            return Promise.resolve();
          },
        };
        return { calls, spy };
      };

      it.each([
        ["2027-01-31", [["delivery:XK"]]],
        ["2027-02-01", []],
      ] as const)("a day capacity for %s", async (date, purges) => {
        const { calls, spy } = spied();
        const result = await setFloristDayCapacity(
          otherFlorist(),
          other,
          { date, capacity: 12 },
          spy,
        );
        expect(result.ok).toBe(true);
        expect(calls).toStrictEqual(purges);
      });

      it("a day off three days ahead purges once", async () => {
        const { calls, spy } = spied();
        const result = await addFloristDayOff(
          otherFlorist(),
          other,
          { date: "2027-01-13", reason: "illness" },
          spy,
        );
        expect(result.ok).toBe(true);
        expect(calls).toStrictEqual([["delivery:XK"]]);
      });

      it("a refused edit purges nothing", async () => {
        const { calls, spy } = spied();
        const refused = await setFloristDayCapacity(
          { kind: "florist", userId: floristUser, partnerIds: [florist] },
          florist,
          { date: DATE, capacity: 0 },
          { ...spy, now: () => new Date("2027-02-01T09:00:00Z") },
        );
        expect(refused.ok).toBe(false);
        expect(calls).toStrictEqual([]);
      });
    });
  },
);
