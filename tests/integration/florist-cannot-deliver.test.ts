/**
 * "I cannot deliver this order" against migrated tables (spec 011 §14 A-orchestrator-2026-12-10h;
 * AC-39, AC-40; T-39, T-40; spec 002 §14 A-orchestrator-2026-12-10i, row 41; TASK-629).
 *
 * Every order here is a `test` order walked through legal rows by spec 002's fixture, with an
 * accepted assignment of a florist whose member posts through the real command, on the two
 * transactions production uses (partner context, then system), each on its own connection.
 *
 *  - T-39: from `out_for_delivery`, one `transition` call (spy) and one `order.delivery_failed`
 *    with the partner actor and the reason; the event's outbox delivery is `notifications` alone
 *    (A5 to ops, no buyer row); A5's facts read at send time carry the reference, city, date and
 *    reason code and no recipient name, street, phone or card message; the florist's page is the
 *    thank-you stage with no recipient; a second post writes nothing.
 *  - T-40: from each of `accepted`, `paid` and `in_production`, one `order.no_partner_available`
 *    with the partner actor, and in the same transaction the assignment's `withdrawn_at` and
 *    `withdrawn_reason = 'florist_cannot_deliver'`; A1's outbox row, the expiry scheduled, the
 *    `routing.no_partner` alert; the buyer's projection is `confirmed` ("We have your order");
 *    the florist's page is the withdrawn after-step with no recipient; the order is at the one
 *    status spec 020a's reroute control accepts. Another partner's member gets the 404 code and
 *    nothing is written; a second post writes nothing.
 *  - The migration: up, down, up on a scratch database (83 rows and the widened CHECK, then 80
 *    and spec 016's five, then the same catalogue again); the down file refuses, changing
 *    nothing, while a hand-back's assignment or event exists.
 */
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { adminT } from "../../src/modules/admin/messages";
import { ORDER_ACTION_AVAILABILITY } from "../../src/modules/admin/order-actions/availability.ts";
import { orderDetailHref } from "../../src/modules/admin/orders";
import {
  loadDeliveryFailedAlertFacts,
  type OpsCopy,
  renderDeliveryFailedAlert,
} from "../../src/modules/notifications/emails";
import { notificationsFor } from "../../src/modules/notifications/rules.ts";
import {
  FloristActionError,
  type FloristCommandContext,
  type FloristCommandRuntime,
  reportCannotDeliver,
} from "../../src/modules/orders/florist-actions/index.ts";
import { selectFloristOrderView } from "../../src/modules/orders/florist/read.ts";
import {
  type OrderExecutor,
  orderReference,
  transition,
} from "../../src/modules/orders/index.ts";
import { readCatalogue } from "../../scripts/db-check-live.ts";
import { TRANSITIONS } from "../fixtures/order-machine.ts";
import {
  applyTransition,
  insertPlacedOrder,
  walkOrderTo,
} from "../fixtures/order-state.ts";
import * as make from "./support/rows.ts";
import {
  asApp,
  MIGRATE_LOCK,
  probeLocalServer,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const FORWARD = readdirSync(resolve(REPO_ROOT, "db/migrations"))
  .filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/u.test(name))
  .filter((name) => !name.endsWith(".down.sql"))
  .sort();
const OWN_VERSION = (
  FORWARD.find((name) => /^\d{4}_florist_cannot_deliver\.sql$/u.test(name)) ??
  ""
).slice(0, 4);
const BEFORE_OWN = (
  FORWARD.filter((name) => name.slice(0, 4) < OWN_VERSION).at(-1) ?? "0000"
).slice(0, 4);
const RUNNER_TIMEOUT_MS = 240_000;

const SKU = "FO-BQ-629";
const TIER = "stems_15";
const SNAPSHOT = {
  fullName: "Anna Kowalska",
  phoneE164: "+48221234567",
  addressLines: ["ul. Marszałkowska 10/5"],
  postcode: "00-001",
  city: "Warszawa",
  placeKind: "home",
  deliveryNote: "Please call when you are downstairs.",
  cardMessage: "Happy birthday, Mama!",
};
const PERSONAL = [
  "Anna",
  "Kowalska",
  "Marszałkowska",
  "+48221234567",
  "+48 22",
  "Happy birthday",
  "downstairs",
];

const COPY: OpsCopy = {
  t: adminT as unknown as OpsCopy["t"],
  orderHref: orderDetailHref,
};

interface EventRow {
  type: string;
  actor: string;
  from_status: string | null;
  to_status: string | null;
  payload: Record<string, unknown>;
}

describe.skipIf(server.url === undefined)(
  `I cannot deliver this order on PG16${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let countryCounter = 0;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "cannot_deliver");
    }, 300_000);
    afterAll(async () => {
      await scratch.drop();
    });

    const runtime: FloristCommandRuntime = {
      asPartner<T>(
        ctx: FloristCommandContext,
        fn: (executor: OrderExecutor) => Promise<T>,
      ): Promise<T> {
        return scratch.sql.begin(async (tx) => {
          await asApp(tx, {
            role: "partner",
            userId: ctx.userId,
            partnerIds: ctx.partnerIds,
          });
          return fn(runnerOf(tx));
        }) as Promise<T>;
      },
      asSystem<T>(
        _job: string,
        fn: (executor: OrderExecutor) => Promise<T>,
      ): Promise<T> {
        return scratch.sql.begin(async (tx) => {
          await asApp(tx, { role: "system" });
          return fn(runnerOf(tx));
        }) as Promise<T>;
      },
    };

    interface Placed {
      readonly orderId: string;
      readonly assignmentId: string;
      readonly partnerId: string;
      readonly otherPartnerId: string;
    }

    /** A `test` order of its own destination, accepted by a florist and walked to `status`. */
    async function acceptedOrder(status: string): Promise<Placed> {
      countryCounter += 1;
      const iso2 = `X${String.fromCharCode(64 + countryCounter)}`;
      return scratch.sql.begin(async (tx: Tx) => {
        await make.base(tx);
        const [country] = await tx<{ id: string }[]>`
          INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone, same_day_cutoff_local,
                               delivery_days)
          VALUES (${iso2}, 'PLN', 800, 'Europe/Warsaw', '14:00', '{1,2,3,4,5,6}') RETURNING id`;
        const countryId = country?.id ?? "";
        const customerId = await make.customer(tx);
        const recipientId = await make.recipient(tx, customerId);
        const partnerId = await make.partner(tx, countryId, "demo");
        const otherPartnerId = await make.partner(tx, countryId, "demo");
        const [product] = await tx<{ id: string }[]>`
          INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                               price_tier, substitution_class, freshness_days)
          VALUES (${SKU}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
          ON CONFLICT (sku) DO UPDATE SET sku = EXCLUDED.sku
          RETURNING id`;
        const productId = product?.id ?? "";
        await tx`INSERT INTO product_translation (product_id, locale_code, name, slug)
                 VALUES (${productId}, 'en', 'Amber Hour', ${make.unique("amber-hour-")})
                 ON CONFLICT DO NOTHING`;
        await tx`INSERT INTO product_tier (product_id, tier_key, label_key, stems, sort, is_default)
                 VALUES (${productId}, ${TIER}, 'catalog.tier.stems', 15, 0, true)
                 ON CONFLICT DO NOTHING`;
        await tx`INSERT INTO partner_catalog_mapping (partner_id, product_id, tier_key,
                                                      partner_payout_minor, currency_code)
                 VALUES (${partnerId}, ${productId}, ${TIER}, 14900, 'PLN')`;
        const orderId = await insertPlacedOrder(tx, {
          countryId,
          customerId,
          recipientId,
          mode: "test",
          recipientSnapshot: SNAPSHOT,
        });
        await tx`INSERT INTO order_line (order_id, kind, product_id, tier_key, qty,
                                         unit_retail_minor, currency_code, vat_rate_bp)
                 VALUES (${orderId}, 'product', ${productId}, ${TIER}, 1, 18900, 'PLN', 800)`;
        await walkOrderTo(tx, orderId, "routed");
        const [assignment] = await tx<{ id: string }[]>`
          INSERT INTO order_assignment (order_id, partner_id, sla_expires_at, attempt, response,
                                        responded_at)
          VALUES (${orderId}, ${partnerId}, now() + interval '1 hour', 1, 'accept', now())
          RETURNING id`;
        await walkOrderTo(tx, orderId, status);
        return {
          orderId,
          assignmentId: assignment?.id ?? "",
          partnerId,
          otherPartnerId,
        };
      }) as Promise<Placed>;
    }

    function member(partnerId: string): FloristCommandContext {
      return { userId: randomUUID(), partnerIds: [partnerId] };
    }

    function spies() {
      return {
        transition: vi.fn(transition),
        alert: vi.fn(),
        schedule: vi.fn<(jobs: readonly unknown[]) => Promise<void>>(() =>
          Promise.resolve(),
        ),
      };
    }

    async function events(orderId: string): Promise<EventRow[]> {
      return scratch.sql<EventRow[]>`
        SELECT type, actor, from_status, to_status, payload FROM order_event
        WHERE order_id = ${orderId} ORDER BY seq`;
    }

    async function outboxTargetsOf(orderId: string, type: string) {
      const rows = await scratch.sql<{ target: string }[]>`
        SELECT d.target FROM outbox_delivery d
        JOIN outbox x ON x.id = d.outbox_id JOIN order_event e ON e.id = x.event_id
        WHERE e.order_id = ${orderId} AND e.type = ${type} ORDER BY d.target`;
      return rows.map((row) => row.target);
    }

    async function orderRow(orderId: string) {
      const [row] = await scratch.sql<{ status: string; projection: string }[]>`
        SELECT o.status, s.buyer_projection AS projection
        FROM "order" o JOIN order_status s ON s.key = o.status WHERE o.id = ${orderId}`;
      return row;
    }

    async function assignmentRow(id: string) {
      const [row] = await scratch.sql<
        { withdrawn_at: Date | null; withdrawn_reason: string | null }[]
      >`SELECT withdrawn_at, withdrawn_reason FROM order_assignment WHERE id = ${id}`;
      return row;
    }

    function floristView(partnerId: string, assignmentId: string) {
      return runtime.asPartner(member(partnerId), (executor) =>
        selectFloristOrderView(executor, assignmentId),
      );
    }

    async function codeOf(promise: Promise<unknown>): Promise<string> {
      try {
        await promise;
        return "done";
      } catch (error) {
        if (error instanceof FloristActionError) return error.code;
        throw error;
      }
    }

    it("T-39: out for delivery, the address is wrong: one transition, one order.delivery_failed, A5 to ops with no personal data, the thank-you stage; a second post writes nothing", async () => {
      const placed = await acceptedOrder("out_for_delivery");
      const florist = member(placed.partnerId);
      const spy = spies();
      const before = await events(placed.orderId);

      await expect(
        reportCannotDeliver(
          florist,
          placed.assignmentId,
          { reason: "address_wrong" },
          { runtime, ...spy },
        ),
      ).resolves.toMatchObject({ outcome: "deliveryFailed" });

      expect(spy.transition).toHaveBeenCalledTimes(1);
      const after = await events(placed.orderId);
      expect(after.slice(before.length)).toEqual([
        {
          type: "order.delivery_failed",
          actor: `partner:${placed.partnerId}`,
          from_status: "out_for_delivery",
          to_status: "delivery_failed",
          payload: {
            mode: "test",
            assignment_id: placed.assignmentId,
            by_user_id: florist.userId,
            reason: "address_wrong",
          },
        },
      ]);
      expect(await orderRow(placed.orderId)).toEqual({
        status: "delivery_failed",
        projection: "on_its_way",
      });
      expect(await assignmentRow(placed.assignmentId)).toEqual({
        withdrawn_at: null,
        withdrawn_reason: null,
      });
      expect(spy.alert).not.toHaveBeenCalled();
      expect(spy.schedule).not.toHaveBeenCalled();

      // One ops alert (A5), and no buyer row in either mode.
      expect(
        await outboxTargetsOf(placed.orderId, "order.delivery_failed"),
      ).toEqual(["notifications"]);
      for (const mode of ["test", "live"] as const) {
        expect(
          notificationsFor(
            "order.delivery_failed",
            "out_for_delivery",
            mode,
          ).map((rule) => [rule.code, rule.audience]),
        ).toEqual([["A5", "ops"]]);
      }
      const facts = await scratch.sql.begin((tx) =>
        loadDeliveryFailedAlertFacts(runnerOf(tx), placed.orderId),
      );
      const rendered = renderDeliveryFailedAlert(
        facts,
        COPY,
        "https://flowersoverseas.com",
      );
      for (const part of [rendered.subject, rendered.html, rendered.text]) {
        for (const value of PERSONAL) {
          expect(part, value).not.toContain(value);
        }
      }
      expect(rendered.text).toContain(orderReference(placed.orderId));
      expect(rendered.text).toContain("Warszawa");
      expect(rendered.text).toContain("14 Feb");
      expect(rendered.text).toContain("(address_wrong)");

      // The florist's page: the thank-you stage, no recipient.
      const view = await floristView(placed.partnerId, placed.assignmentId);
      expect(view?.stage).toBe("deliveryFailed");
      expect(JSON.stringify(view)).not.toContain("Anna");
      expect(view).not.toHaveProperty("recipient");

      // A second post: the state has moved; nothing written.
      const again = spies();
      expect(
        await codeOf(
          reportCannotDeliver(
            florist,
            placed.assignmentId,
            { reason: "address_wrong" },
            { runtime, ...again },
          ),
        ),
      ).toBe("ORDER_STATE_CHANGED");
      expect(await events(placed.orderId)).toHaveLength(after.length);
    });

    for (const status of ["accepted", "paid", "in_production"] as const) {
      it(`T-40: from ${status}: one order.no_partner_available, the assignment withdrawn in the same transaction, A1 and the expiry, nothing for the buyer; a stranger and a second post write nothing`, async () => {
        const placed = await acceptedOrder(status);
        const florist = member(placed.partnerId);
        const before = await events(placed.orderId);

        // A member of another partner posting the same form: the 404's code, nothing written.
        const stranger = spies();
        expect(
          await codeOf(
            reportCannotDeliver(
              member(placed.otherPartnerId),
              placed.assignmentId,
              { reason: "cannot_reach" },
              { runtime, ...stranger },
            ),
          ),
        ).toBe("ASSIGNMENT_NOT_FOUND");
        expect(stranger.transition).not.toHaveBeenCalled();
        expect(await events(placed.orderId)).toHaveLength(before.length);
        expect((await orderRow(placed.orderId))?.status).toBe(status);

        // The other state's reason: refused, nothing written.
        expect(
          await codeOf(
            reportCannotDeliver(
              florist,
              placed.assignmentId,
              { reason: "nobody_home" },
              { runtime, ...spies() },
            ),
          ),
        ).toBe("ORDER_STATE_CHANGED");
        expect(await events(placed.orderId)).toHaveLength(before.length);

        const spy = spies();
        await expect(
          reportCannotDeliver(
            florist,
            placed.assignmentId,
            { reason: "cannot_reach" },
            { runtime, ...spy },
          ),
        ).resolves.toMatchObject({ outcome: "withdrawn" });
        expect(spy.transition).toHaveBeenCalledTimes(1);
        const after = await events(placed.orderId);
        expect(after.slice(before.length)).toEqual([
          {
            type: "order.no_partner_available",
            actor: `partner:${placed.partnerId}`,
            from_status: status,
            to_status: "no_partner_available",
            payload: {
              mode: "test",
              assignment_id: placed.assignmentId,
              by_user_id: florist.userId,
              reason: "cannot_reach",
            },
          },
        ]);
        const assignment = await assignmentRow(placed.assignmentId);
        expect(assignment?.withdrawn_at).toBeInstanceOf(Date);
        expect(assignment?.withdrawn_reason).toBe("florist_cannot_deliver");

        // The buyer: "We have your order", and no buyer row for the event in either mode.
        expect(await orderRow(placed.orderId)).toEqual({
          status: "no_partner_available",
          projection: "confirmed",
        });
        for (const mode of ["test", "live"] as const) {
          expect(
            notificationsFor("order.no_partner_available", status, mode).map(
              (rule) => [rule.code, rule.audience],
            ),
          ).toEqual([["A1", "ops"]]);
        }
        expect(
          await outboxTargetsOf(placed.orderId, "order.no_partner_available"),
        ).toEqual(["notifications"]);
        expect(spy.schedule).toHaveBeenCalledTimes(1);
        expect(spy.schedule.mock.calls[0]?.[0]).toEqual([
          expect.objectContaining({
            name: "order.no_partner_expire",
            orderId: placed.orderId,
          }),
        ]);
        expect(spy.alert).toHaveBeenCalledWith("routing.no_partner", {
          order_id: placed.orderId,
          reason: "florist_cannot_deliver",
        });

        // The florist: the withdrawn after-step, no recipient field anywhere.
        const view = await floristView(placed.partnerId, placed.assignmentId);
        expect(view).toMatchObject({ stage: "withdrawn", handedBack: true });
        for (const value of PERSONAL) {
          expect(JSON.stringify(view), value).not.toContain(value);
        }

        // Spec 020a: the order is at the one status the reroute control is offered for.
        expect(ORDER_ACTION_AVAILABILITY.no_partner_available.reroute).toBe(
          true,
        );

        // A second post (a double tap, another device): nothing written.
        const again = spies();
        expect(
          await codeOf(
            reportCannotDeliver(
              florist,
              placed.assignmentId,
              { reason: "cannot_reach" },
              { runtime, ...again },
            ),
          ),
        ).toBe("ORDER_STATE_CHANGED");
        expect(again.transition).not.toHaveBeenCalled();
        expect(await events(placed.orderId)).toHaveLength(after.length);
      });
    }

    it("an order already delivered, or already reported, is refused with nothing written", async () => {
      for (const status of ["delivered", "delivery_failed"]) {
        const placed = await acceptedOrder(status);
        const before = await events(placed.orderId);
        const spy = spies();
        expect(
          await codeOf(
            reportCannotDeliver(
              member(placed.partnerId),
              placed.assignmentId,
              { reason: "other" },
              { runtime, ...spy },
            ),
          ),
          status,
        ).toBe("ORDER_STATE_CHANGED");
        expect(spy.transition, status).not.toHaveBeenCalled();
        expect(await events(placed.orderId), status).toHaveLength(
          before.length,
        );
      }
    });
  },
);

describe.skipIf(server.url === undefined)(
  `${OWN_VERSION}_florist_cannot_deliver up, down, up, and its guard${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let db: ScratchDatabase;

    beforeAll(async () => {
      db = await scratchDatabase(server.url as string, "cd_rb");
    }, 300_000);
    afterAll(async () => {
      await db.drop();
    });

    async function locked<T>(fn: () => Promise<T>): Promise<T> {
      const admin = postgres(server.url as string, {
        max: 1,
        onnotice: () => undefined,
      });
      await admin`SELECT pg_advisory_lock(${MIGRATE_LOCK})`;
      try {
        return await fn();
      } finally {
        await admin`SELECT pg_advisory_unlock(${MIGRATE_LOCK})`;
        await admin.end({ timeout: 5 });
      }
    }

    async function down(): Promise<string> {
      try {
        await locked(() => runner(db.url, ["--down", "--to", BEFORE_OWN]));
        return "rolled back";
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    }

    async function machine() {
      const [count] = await db.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM order_transition`;
      const [check] = await db.sql<{ def: string }[]>`
        SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
        WHERE conname = 'order_assignment_withdrawn_reason_check'`;
      return { rows: count?.n ?? -1, check: check?.def ?? "" };
    }

    it(
      "up: 83 rows and the widened CHECK; down: 80 and spec 016's five; up again: the same catalogue",
      async () => {
        expect(OWN_VERSION > BEFORE_OWN).toBe(true);
        const up = await readCatalogue(db.sql);
        const first = await machine();
        expect(first.rows).toBe(TRANSITIONS.length);
        expect(TRANSITIONS).toHaveLength(83);
        expect(first.check).toContain("florist_cannot_deliver");

        expect(await down()).toBe("rolled back");
        const rolled = await machine();
        expect(rolled.rows).toBe(80);
        expect(rolled.check).not.toContain("florist_cannot_deliver");
        expect(rolled.check).toContain("cancelled_refunded");
        expect(await readCatalogue(db.sql)).not.toEqual(up);

        await locked(() => runner(db.url));
        expect(await machine()).toEqual(first);
        expect(await readCatalogue(db.sql)).toEqual(up);
      },
      RUNNER_TIMEOUT_MS,
    );

    it(
      "the down file refuses while a hand-back's assignment, then its event, exists; nothing changes",
      async () => {
        const ids = await db.sql.begin(async (tx) => {
          const parents = await make.orderParents(tx);
          const partnerId = await make.partner(tx, parents.countryId, "demo");
          const orderId = await insertPlacedOrder(tx, parents);
          const [assignment] = await tx<{ id: string }[]>`
            INSERT INTO order_assignment (order_id, partner_id, sla_expires_at, attempt,
                                          withdrawn_at, withdrawn_reason)
            VALUES (${orderId}, ${partnerId}, now() + interval '1 hour', 1, now(),
                    'florist_cannot_deliver')
            RETURNING id`;
          return { orderId, assignmentId: assignment?.id ?? "" };
        });
        const catalogue = await readCatalogue(db.sql);
        const withAssignment = await down();
        expect(withAssignment).toContain(
          "FLORIST_CANNOT_DELIVER_ROLLBACK_IN_USE",
        );
        expect(await readCatalogue(db.sql)).toEqual(catalogue);
        expect((await machine()).rows).toBe(83);

        await db.sql`UPDATE order_assignment SET withdrawn_at = NULL, withdrawn_reason = NULL
                     WHERE id = ${ids.assignmentId}`;
        // Row 41 in the history: an order handed back from `accepted`.
        await db.sql.begin(async (tx) => {
          await walkOrderTo(tx, ids.orderId, "accepted");
          await applyTransition(
            tx,
            ids.orderId,
            "order.no_partner_available",
            "no_partner_available",
          );
        });
        const withEvent = await down();
        expect(withEvent).toContain("FLORIST_CANNOT_DELIVER_ROLLBACK_IN_USE");
        expect(await readCatalogue(db.sql)).toEqual(catalogue);
        expect((await machine()).rows).toBe(83);
      },
      RUNNER_TIMEOUT_MS,
    );
  },
);
