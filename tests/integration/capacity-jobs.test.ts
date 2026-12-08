/**
 * Spec 024 TASK-499, integration layer: the capacity jobs against a scratch database.
 *
 *  - T-21 (AC-21): a full date; a `placed` order swept to `abandoned`, then a paid order
 *    cancelled with its full refund: remaining +1 each time, and one `delivery:{iso2}` purge for
 *    each reopening, none for a run that changes nothing.
 *  - T-25 (AC-25): held reaching 80 % exactly and then 100 %, with `capacity.watch` run twice and
 *    two runs at once: one A2 email per threshold, through the real notification pipeline, with
 *    the country, the date, held, effective capacity and the admin link; and, through the real
 *    `raiseAlert` (TASK-527), one `ops_alert` row and one Sentry event per threshold, counts only.
 *  - T-26 (AC-26): an injected clock 14 and 3 days before a peak row in a `live` and a `demo`
 *    country: one A3 digest per live peak date per lead, none for the demo country, none on
 *    another day; each florist's capacity and whether it set it; the flags.
 *  - T-33 (AC-33): every log line, alert email and digest of the journey carries no postcode,
 *    town, name, email, phone or card message of the orders, recipients or florists.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createLogger } from "@/lib/logger";
import { countryAdminHref } from "@/modules/admin/country-links";
import { adminT } from "@/modules/admin/messages";
import { orderDetailHref } from "@/modules/admin/orders";
import {
  peakReadinessDue,
  runCapacityWatch,
} from "@/modules/geo/db/capacity-jobs";
import { dayCapacity } from "@/modules/geo/db/capacity";
import {
  type MailMessage,
  sendOpsJobNotification,
} from "@/modules/notifications";
import { registerCapacityEmailTemplates } from "@/modules/notifications/emails";
import { raiseAlert } from "@/modules/ops";

import { capacityAlerter, runPeakReadiness } from "../../src/jobs/capacity.ts";
import { insertPlacedOrder, walkOrderTo } from "../fixtures/order-state.ts";
import * as make from "./support/rows.ts";
import {
  asAdminFixture,
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();

/** The fixture's delivery date (`insertPlacedOrder`): Sunday 14 Feb 2027. */
const DATE = "2027-02-14";
const NOW = new Date("2027-01-20T10:00:00.000Z");
const ORIGIN = "https://staging.flowersoverseas.com";
const OPS = "ops@example.test";

/** What the fixtures write about people and places: none of it may leave in a log or email. */
const PERSONAL = [
  "Test Buyer",
  "Test Recipient",
  "+48500000000",
  "Warszawa",
  "Test Florist",
  "florist@example.test",
  "@example.test",
];

let isoCounter = 100 + Math.floor(Math.random() * 300);
function nextIso(): string {
  isoCounter += 1;
  const n = isoCounter % 676;
  return String.fromCharCode(65 + Math.floor(n / 26), 65 + (n % 26));
}

interface World {
  readonly iso2: string;
  readonly countryId: string;
  readonly florist: string;
  readonly floristCode: string;
  readonly customerId: string;
}

describe.skipIf(server.url === undefined)(
  "spec 024 capacity jobs (T-21, T-25, T-26, T-33)",
  () => {
    let db: ScratchDatabase;
    const lines: string[] = [];
    const log = createLogger({ write: (line) => lines.push(line) });
    const mails: MailMessage[] = [];

    beforeAll(async () => {
      db = await scratchDatabase(server.url ?? "", "capacity_jobs", {
        migrate: true,
      });
      registerCapacityEmailTemplates(
        {
          t: adminT as unknown as (
            key: string,
            values?: Readonly<Record<string, string>>,
          ) => string,
          orderHref: orderDetailHref,
          countryHref: countryAdminHref,
        },
        () => ORIGIN,
      );
    }, 180_000);

    afterAll(async () => {
      await db.drop();
    });

    /** A destination delivering every day whose one active florist makes `capacity` a day. */
    async function world(
      capacity: number,
      status: "live" | "demo" = "live",
    ): Promise<World> {
      const iso2 = nextIso();
      const made = await db.sql.begin(async (tx) => {
        const countryId = await make.country(tx, iso2);
        await tx`UPDATE country SET delivery_days = '{1,2,3,4,5,6,7}', sunday_delivery = 'always'
                 WHERE id = ${countryId}`;
        const [city] = await tx<{ id: string }[]>`
          INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
        const florist = await make.partner(tx, countryId, "active");
        const [row] = await tx<{ code: string }[]>`
          UPDATE fulfillment_partner SET capacity_per_day = ${capacity} WHERE id = ${florist}
          RETURNING code`;
        await tx`INSERT INTO partner_coverage (partner_id, city_id)
                 VALUES (${florist}, ${city?.id ?? ""})`;
        return {
          iso2,
          countryId,
          florist,
          floristCode: row?.code ?? "",
          customerId: await make.customer(tx),
        };
      });
      // A country's status flips in admin context only (`status_flip_guard`); a live one keeps
      // the `first_live_at` the write gives it.
      await db.sql.begin(async (tx) => {
        await asAdminFixture(tx);
        await tx`UPDATE country SET status = ${status},
                   first_live_at = ${status === "live" ? NOW.toISOString() : null}
                 WHERE id = ${made.countryId}`;
      });
      return made;
    }

    async function placeOrders(at: World, count: number): Promise<string[]> {
      return db.sql.begin(async (tx) => {
        const ids: string[] = [];
        for (let i = 0; i < count; i += 1) {
          ids.push(
            await insertPlacedOrder(tx, {
              customerId: at.customerId,
              recipientId: await make.recipient(tx, at.customerId),
              countryId: at.countryId,
              mode: "live",
            }),
          );
        }
        return ids;
      });
    }

    const system = <T>(fn: (tx: Tx) => Promise<T>): Promise<T> =>
      db.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        return fn(tx);
      }) as Promise<T>;

    const pipeline = {
      mailer: () => ({
        send: (message: MailMessage) => {
          mails.push(message);
          return Promise.resolve({ providerRef: `re_${String(mails.length)}` });
        },
      }),
      provider: () => "capture" as const,
      emailEnabled: () => Promise.resolve(true),
      opsAddress: () => OPS,
      siteOrigin: () => ORIGIN,
      log,
    };

    /** The Sentry events `raiseAlert` sends. */
    const sentry = vi.fn();

    /**
     * The production alerter (TASK-527): A2 through the real pipeline, sent once per key whatever
     * calls it, then the real `raiseAlert` on the scratch database.
     */
    const sendA2 = capacityAlerter({
      sendA2: (jobId) =>
        system(async (tx) => {
          const outcome = await sendOpsJobNotification(
            runnerOf(tx),
            { job: "capacity.watch", jobId },
            pipeline,
          );
          return outcome.sent;
        }),
      raise: (name, input) =>
        raiseAlert(name, input, {
          transaction: (fn) => system((tx) => fn(runnerOf(tx))),
          sentry,
          enqueue: () => Promise.resolve(),
          environment: "test",
          log,
          strict: true,
        }),
    });

    /** The `ops_alert` rows about one destination's date, as the admin log lists them. */
    const alertRows = (iso2: string) =>
      system(
        (tx) => tx<
          {
            name: string;
            severity: string;
            fingerprint: string;
            occurrences: number;
            context: Record<string, unknown>;
          }[]
        >`SELECT name, severity, fingerprint, occurrences, context FROM ops_alert
           WHERE fingerprint LIKE ${`capacity.%:${iso2.toLowerCase()}:%`}
           ORDER BY name DESC`,
      );

    function watch(at: World, purges: string[]) {
      return () =>
        runCapacityWatch({
          transaction: (fn) => system((tx) => fn(runnerOf(tx))),
          capacityGate: (iso2) => Promise.resolve(iso2 === at.iso2),
          invalidate: (tags) => {
            purges.push(...tags);
            return Promise.resolve();
          },
          alert: sendA2,
          now: () => NOW,
          log,
        });
    }

    async function remaining(at: World): Promise<number> {
      const [day] = await system((tx) =>
        dayCapacity(runnerOf(tx), {
          countryIso: at.iso2,
          from: DATE,
          to: DATE,
          mode: "live",
        }),
      );
      return day?.remaining ?? -1;
    }

    /** The emails about one destination: A2 by its subject, A3 by its own. */
    const SUBJECT_OF = {
      "capacity-threshold": "of capacity booked",
      "peak-readiness": "Peak readiness:",
    } as const;
    const mailsFor = (
      iso2: string,
      kind: keyof typeof SUBJECT_OF,
    ): MailMessage[] =>
      mails.filter(
        (mail) =>
          mail.subject.includes(SUBJECT_OF[kind]) &&
          mail.text.includes(countryAdminHref(iso2)),
      );

    it("T-21: a release after the date was full reopens it and purges once, each time", async () => {
      const at = await world(2);
      const purges: string[] = [];
      const run = watch(at, purges);
      const [first, second] = await placeOrders(at, 2);
      await run();
      expect(await remaining(at)).toBe(0);
      expect(purges).toEqual([`delivery:${at.iso2}`]);

      // Spec 013's sweep: the unpaid `placed` order is abandoned.
      await db.sql.begin((tx) => walkOrderTo(tx, first ?? "", "abandoned"));
      await run();
      expect(await remaining(at)).toBe(1);
      expect(purges).toEqual([`delivery:${at.iso2}`, `delivery:${at.iso2}`]);

      // A run that finds nothing changed purges nothing.
      await run();
      expect(purges).toHaveLength(2);

      // Full again, then the paid order is cancelled and refunded in full.
      await placeOrders(at, 1);
      await run();
      expect(await remaining(at)).toBe(0);
      expect(purges).toHaveLength(3);
      await db.sql.begin(async (tx) => {
        await walkOrderTo(tx, second ?? "", "paid");
        await walkOrderTo(tx, second ?? "", "cancelled");
      });
      await run();
      expect(await remaining(at)).toBe(1);
      expect(purges).toEqual(Array(4).fill(`delivery:${at.iso2}`));
      expect(lines.join("\n")).toContain('"msg":"capacity.date_reopened"');
    });

    it("T-25: 80 % exactly and 100 % each send one A2, even with runs twice and at once", async () => {
      const at = await world(10);
      const purges: string[] = [];
      const run = watch(at, purges);
      await placeOrders(at, 7);
      await run();
      expect(mailsFor(at.iso2, "capacity-threshold")).toEqual([]);

      await placeOrders(at, 1);
      const eighty = await run();
      await run();
      expect(eighty.alerted.map((a) => a.threshold)).toEqual([80]);
      const [mail80] = mailsFor(at.iso2, "capacity-threshold");
      expect(mailsFor(at.iso2, "capacity-threshold")).toHaveLength(1);
      expect(mail80?.subject).toContain("80 % of capacity booked");
      expect(mail80?.text).toContain("Delivery date: 14 Feb 2027");
      expect(mail80?.text).toContain("Orders taking a slot: 8");
      expect(mail80?.text).toContain("Capacity: 10");
      expect(mail80?.text).toContain(`${ORIGIN}${countryAdminHref(at.iso2)}`);

      await placeOrders(at, 2);
      const both = await Promise.all([run(), run()]);
      expect(both.flatMap((r) => r.alerted.map((a) => a.threshold))).toEqual([
        100,
      ]);
      const sent = mailsFor(at.iso2, "capacity-threshold");
      expect(sent).toHaveLength(2);
      expect(sent[1]?.subject).toContain("100 % of capacity booked");
      expect(sent[1]?.text).toContain("Orders taking a slot: 10");

      // TASK-527: one alert-log row per threshold, raised once, with counts only.
      const key = `${at.iso2.toLowerCase()}:${DATE}`;
      expect(await alertRows(at.iso2)).toEqual([
        {
          name: "capacity.threshold_80",
          severity: "P3",
          fingerprint: `capacity.threshold_80:site:${key}`,
          occurrences: 1,
          context: {
            country: at.iso2,
            delivery_date: DATE,
            percent: 80,
            held: 8,
            effective: 10,
          },
        },
        {
          name: "capacity.threshold_100",
          severity: "P3",
          fingerprint: `capacity.threshold_100:site:${key}`,
          occurrences: 1,
          context: {
            country: at.iso2,
            delivery_date: DATE,
            percent: 100,
            held: 10,
            effective: 10,
          },
        },
      ]);
      expect(
        sentry.mock.calls
          .filter(
            ([, extra]) => (extra as { country?: string }).country === at.iso2,
          )
          .map(([name]) => name as string),
      ).toEqual(["capacity.threshold_80", "capacity.threshold_100"]);
    });

    it("T-26: one A3 per live peak date at exactly 14 and 3 days before, none for demo", async () => {
      const live = await world(12);
      const demo = await world(12, "demo");
      await db.sql.begin(async (tx) => {
        for (const at of [live, demo]) {
          await tx`INSERT INTO country_calendar_day (country_id, date, kind, order_cap)
                   VALUES (${at.countryId}, ${DATE}::date, 'peak', 30)`;
        }
      });
      const before = mails.length;
      const digest = (now: Date) =>
        runPeakReadiness({
          transaction: (fn) => system((tx) => fn(runnerOf(tx))),
          send: (jobId) =>
            system(
              async (tx) =>
                (
                  await sendOpsJobNotification(
                    runnerOf(tx),
                    { job: "peak.readiness", jobId },
                    pipeline,
                  )
                ).sent,
            ),
          now: () => now,
          log,
        });
      const mine = () =>
        mailsFor(live.iso2, "peak-readiness").concat(
          mailsFor(demo.iso2, "peak-readiness"),
        );

      expect((await digest(new Date("2027-02-01T07:00:00Z"))).sent).toBe(0);
      await digest(new Date("2027-01-31T07:00:00Z"));
      await digest(new Date("2027-01-31T08:00:00Z"));
      expect(mine()).toHaveLength(1);
      const [fourteen] = mine();
      expect(fourteen?.subject).toContain("14 days to go");
      expect(fourteen?.text).toContain(
        `${live.floristCode}: 12 orders, from the daily default`,
      );
      expect(fourteen?.text).toContain("Order cap: 30");
      expect(fourteen?.text).toContain(
        "No florist has set its own capacity for this date yet.",
      );

      const setter = randomUUID();
      await db.sql.begin(async (tx) => {
        await tx`INSERT INTO users (id, email) VALUES (${setter}, ${`${setter}@example.test`})`;
        await tx`INSERT INTO partner_capacity_day (partner_id, date, capacity, set_by_role, set_by)
                 VALUES (${live.florist}, ${DATE}::date, 40, 'florist', ${setter})`;
      });
      await digest(new Date("2027-02-11T07:00:00Z"));
      expect(mine()).toHaveLength(2);
      const three = mine()[1];
      expect(three?.subject).toContain("3 days to go");
      expect(three?.text).toContain(
        `${live.floristCode}: 40 orders, set for this date`,
      );
      expect(three?.text).not.toContain("No florist has set");
      expect(mails.length - before).toBe(2);

      const due = await system((tx) =>
        peakReadinessDue(runnerOf(tx), new Date("2027-01-31T07:00:00Z")),
      );
      expect(due.filter((d) => d.iso2 === demo.iso2)).toEqual([]);
    });

    it("T-33: no log line, alert or digest carries a person's or a place's details", () => {
      const sent = [
        ...lines,
        ...mails.map((m) => `${m.subject}\n${m.text}\n${m.html}`),
        ...sentry.mock.calls.map((call) => JSON.stringify(call)),
      ];
      expect(sent.length).toBeGreaterThan(0);
      for (const value of PERSONAL) {
        expect(
          sent.filter((line) => line.includes(value)),
          value,
        ).toEqual([]);
      }
    });
  },
);
