/**
 * Spec 026a's production-policy journey (§2 "Proof and records", AC-11, T-11; TASK-356).
 *
 * Everything runs with `APP_ENV=production`'s policy (`environment: "production"` on the florist
 * instance, the context read and the commands) on a scratch PG16, with the capturing mailer and
 * `InMemoryStorage` as the only stand-ins:
 *
 *  1. A member of an `active` partner asks for a link on `/vendor/sign-in`; the capturing mailer
 *     holds exactly one email, to that address. A member of a `demo` partner asks in the same
 *     run, gets the same answer and no email.
 *  2. The link's confirm page is read twice (a mail scanner's preview and the florist's tap: two
 *     `GET`s, spending nothing), then the button's `POST` signs in and lands on `/vendor`.
 *  3. The session's context, read under production, holds the active partner alone.
 *  4. A `live` order (spec 002's `insertPlacedOrder` and `walkOrderTo`, then the engine's
 *     `assignment.offered`) opens for the member with Accept and Decline; the accept writes one
 *     `assignment.accepted` with actor `partner:{partnerId}` and hands the order to spec 013's
 *     real `paymentAcceptedOrderEffect` (its outbox nudge captured, nothing written by it).
 *  5. `walkOrderTo` takes the order to `in_production`; the member marks it out for delivery and
 *     delivered with a photo through `InMemoryStorage`.
 *  6. The order's events from the offer on equal `LIVE_JOURNEY_SEQUENCE` exactly (type, actor).
 *
 * Mutation (self-review): with production's list in `src/config/florists.ts` set back to `[]`,
 * the case goes red at step 1's email assertion.
 */
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { AuthRunner } from "../../src/lib/auth/adapter.ts";
import {
  confirmFloristSignIn,
  createFloristAuth,
  requestFloristSignIn,
  resolveFloristContext,
} from "../../src/lib/auth/florist.ts";
import { InMemoryStorage } from "../../src/lib/storage.ts";
import { capturingMailer } from "../../src/modules/notifications/mailer.ts";
import { acceptedOrderEffectFor } from "../../src/modules/orders/demo/effect.ts";
import {
  type FloristCommandContext,
  type FloristCommandRuntime,
  markDelivered,
  markOutForDelivery,
  respondToOffer,
  selectFloristActions,
} from "../../src/modules/orders/florist-actions/index.ts";
import { selectFloristOrderView } from "../../src/modules/orders/florist/read.ts";
import {
  appendEvent,
  type OrderExecutor,
} from "../../src/modules/orders/index.ts";
import { createPaymentAcceptedOrderEffect } from "../../src/modules/payments/acceptance.ts";
import {
  FIXTURE_ACTOR,
  insertPlacedOrder,
  walkOrderTo,
} from "../fixtures/order-state.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import * as make from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();

const ENVIRONMENT = "production";
const ORIGIN = "https://live.example.test";
const SECRET = "placeholder-florist-auth-secret-0123456789abcdef";
const BASE = "/vendor";
const ACTIVE_EMAIL = "live-shop@example.test";
const DEMO_EMAIL = "demo-shop@example.test";
const ACTIVE = "florist:active";
const SKU = "FO-BQ-356";
const TIER = "stems_15";

/** AC-11's fixture: the order's events from the offer on, `[type, actor]`, the member by role. */
const LIVE_JOURNEY_SEQUENCE = [
  ["assignment.offered", "system:order.route"],
  ["assignment.accepted", ACTIVE],
  ["order.captured", FIXTURE_ACTOR],
  ["order.in_production", FIXTURE_ACTOR],
  ["order.out_for_delivery", ACTIVE],
  ["order.delivered", ACTIVE],
  ["order.photo_uploaded", ACTIVE],
] as const;

function form(fields: Record<string, string>, path: string): Request {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      host: new URL(ORIGIN).host,
      origin: ORIGIN,
      "x-forwarded-proto": "https",
    },
    body: new URLSearchParams(fields).toString(),
  });
}

function linkIn(text: string): string {
  return /https:\/\/\S+?(?=\.?\s|$)/u.exec(text)?.[0] ?? "";
}

async function deliveryPhoto(): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp({
      create: {
        width: 1600,
        height: 1200,
        channels: 3,
        background: { r: 200, g: 80, b: 110 },
      },
    })
      .jpeg()
      .toBuffer(),
  );
}

describe.skipIf(server.url === undefined)(
  `spec 026a AC-11, the live florist journey under production${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let run: AuthRunner;
    const mailer = capturingMailer("Flowers Overseas <sign-in@example.test>");
    let deferred: Promise<void>[] = [];
    let activePartner = "";
    let activeUser = "";
    let orderId = "";
    let assignmentId = "";

    const florist = () =>
      createFloristAuth({
        run,
        environment: ENVIRONMENT,
        mailer: () => mailer,
        secret: () => SECRET,
        siteOrigin: () => ORIGIN,
        defer: (task) => {
          deferred.push(task());
        },
      });

    async function requestLink(email: string): Promise<Response> {
      const response = await requestFloristSignIn(
        form({ email }, `${BASE}/api/auth/request`),
        florist(),
      );
      const pending = deferred;
      deferred = [];
      await Promise.all(pending);
      return response;
    }

    /** Production's two transactions, over the scratch database. */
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

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "floristlive");
      run = (fn) =>
        scratch.sql.begin(async (tx) => {
          await asApp(tx, { role: "system" });
          return fn(drizzleOver(tx, scratch.sql));
        }) as never;
      await scratch.sql.begin(async (tx) => {
        const parents = await make.orderParents(tx);
        activePartner = await make.partner(tx, parents.countryId, "active");
        const demoPartner = await make.partner(tx, parents.countryId, "demo");
        activeUser = randomUUID();
        const demoUser = randomUUID();
        await tx`INSERT INTO users (id, email)
                 VALUES (${activeUser}, ${ACTIVE_EMAIL}), (${demoUser}, ${DEMO_EMAIL})`;
        await tx`INSERT INTO partner_member (user_id, partner_id, role, locale_code)
                 VALUES (${activeUser}, ${activePartner}, 'owner', 'en'),
                        (${demoUser}, ${demoPartner}, 'owner', 'en')`;

        // The bouquet and what this florist receives for it (the inbox lists no order without).
        const [product] = await tx<{ id: string }[]>`
          INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                               price_tier, substitution_class, freshness_days)
          VALUES (${SKU}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
          RETURNING id`;
        const productId = product?.id ?? "";
        await tx`INSERT INTO product_translation (product_id, locale_code, name, slug)
                 VALUES (${productId}, 'en', 'Amber Hour', ${make.unique("amber-hour-")})`;
        await tx`INSERT INTO product_tier (product_id, tier_key, label_key, stems, sort, is_default)
                 VALUES (${productId}, ${TIER}, 'catalog.tier.stems', 15, 0, true)`;
        await tx`INSERT INTO partner_catalog_mapping (partner_id, product_id, tier_key,
                                                      partner_payout_minor, currency_code)
                 VALUES (${activePartner}, ${productId}, ${TIER}, 14900, 'PLN')`;

        // A `live` order, walked by spec 002's fixture to `routed`, then offered by the engine.
        orderId = await insertPlacedOrder(tx, {
          ...parents,
          mode: "live",
          recipientSnapshot: { city: "Warszawa", postcode: "00-001" },
        });
        await tx`INSERT INTO order_line (order_id, kind, product_id, tier_key, qty,
                                         unit_retail_minor, currency_code, vat_rate_bp)
                 VALUES (${orderId}, 'product', ${productId}, ${TIER}, 1, 18900, 'PLN', 800)`;
        await walkOrderTo(tx, orderId, "routed");
        const [assignment] = await tx<{ id: string }[]>`
          INSERT INTO order_assignment (order_id, partner_id, sla_expires_at, attempt)
          VALUES (${orderId}, ${activePartner}, now() + interval '1 hour', 1) RETURNING id`;
        assignmentId = assignment?.id ?? "";
        await appendEvent(
          orderId,
          "assignment.offered",
          "system:order.route",
          {
            mode: "live",
            assignmentId,
            partnerId: activePartner,
            attempt: 1,
            answerWindowMinutes: 60,
          },
          { executor: runnerOf(tx) },
        );
      });
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-11: an active member signs in, accepts a live offer and delivers it with a photo; the events equal the fixture; a demo member gets no email", async () => {
      // 1. The links: one email, to the active member alone; the same answer for both.
      const asked = await requestLink(ACTIVE_EMAIL);
      const demoAsked = await requestLink(DEMO_EMAIL);
      expect(mailer.messages().map((m) => m.to)).toEqual([ACTIVE_EMAIL]);
      expect(mailer.messages(DEMO_EMAIL)).toEqual([]);
      expect(asked.status).toBe(303);
      expect(asked.headers.get("location")).toBe(`${BASE}/sign-in?state=sent`);
      expect(demoAsked.status).toBe(asked.status);
      expect(demoAsked.headers.get("location")).toBe(
        asked.headers.get("location"),
      );

      // 2. Two GETs of the confirm page spend nothing; the POST signs in to the inbox.
      const link = linkIn(mailer.messages(ACTIVE_EMAIL)[0]?.text ?? "");
      expect(new URL(link).pathname).toBe(`${BASE}/sign-in/confirm`);
      const t = new URL(link).searchParams.get("t") ?? "";
      expect(await florist().signedInLanding(t, undefined)).toBeNull();
      expect(await florist().signedInLanding(t, undefined)).toBeNull();
      const confirmed = await confirmFloristSignIn(
        form({ t }, `${BASE}/api/auth/confirm`),
        florist(),
      );
      expect(confirmed.status).toBe(303);
      expect(confirmed.headers.get("location")).toBe(BASE);
      const cookie = confirmed.headers
        .getSetCookie()
        .find((c) => c.startsWith("__Secure-fo-florist.session-token="));
      const session = /^[^=]+=([^;]+)/u.exec(cookie ?? "")?.[1];

      // 3. The context under production: the active partner alone.
      const context = await resolveFloristContext(session, {
        auth: florist(),
        run,
        environment: ENVIRONMENT,
      });
      expect(context?.userId).toBe(activeUser);
      expect(context?.memberships.map((m) => m.partnerId)).toEqual([
        activePartner,
      ]);
      const ctx: FloristCommandContext = {
        userId: activeUser,
        partnerIds: context?.memberships.map((m) => m.partnerId) ?? [],
      };

      // 4. The offer opens with Accept; the accept is the partner's, then spec 013's nudge.
      const page = await runtime.asPartner(ctx, (executor) =>
        selectFloristOrderView(executor, assignmentId),
      );
      expect(page).not.toBeNull();
      expect(
        await runtime.asPartner(ctx, (executor) =>
          selectFloristActions(executor, assignmentId, new Date()),
        ),
      ).toEqual(["decline", "accept"]);
      const nudged: string[] = [];
      const paid = createPaymentAcceptedOrderEffect((id) => {
        nudged.push(id);
        return Promise.resolve();
      });
      const deps = {
        runtime,
        environment: ENVIRONMENT,
        effectFor: (mode: "demo" | "test" | "live", environment: string) =>
          acceptedOrderEffectFor(mode, environment, { paid }),
      };
      await respondToOffer(ctx, assignmentId, { response: "accept" }, deps);

      // 5. Captured and in production (spec 013's rows, by the fixture), then the florist's steps.
      await scratch.sql.begin((tx) =>
        walkOrderTo(tx, orderId, "in_production"),
      );
      await markOutForDelivery(ctx, assignmentId, deps);
      const storage = new InMemoryStorage();
      const delivered = await markDelivered(
        ctx,
        assignmentId,
        await deliveryPhoto(),
        { ...deps, store: { storage, bucket: "fo-private-test" } },
      );
      const [stored] = await scratch.sql<
        { object_key: string; bucket: string }[]
      >`SELECT object_key, bucket FROM media_asset WHERE id = ${delivered.mediaAssetId}`;
      const object = await storage.head({
        bucket: stored?.bucket ?? "",
        objectKey: stored?.object_key ?? "",
      });
      expect(object?.mime).toBe("image/jpeg");

      // 6. The events from the offer on, exactly.
      const events = await scratch.sql<{ type: string; actor: string }[]>`
        SELECT type, actor FROM order_event WHERE order_id = ${orderId}
          AND seq >= (SELECT min(seq) FROM order_event
                      WHERE order_id = ${orderId} AND type = 'assignment.offered')
        ORDER BY seq`;
      expect(
        events.map((e) => [
          e.type,
          e.actor.replace(`partner:${activePartner}`, ACTIVE),
        ]),
      ).toEqual(LIVE_JOURNEY_SEQUENCE.map(([type, actor]) => [type, actor]));
      const [order] = await scratch.sql<{ status: string; mode: string }[]>`
        SELECT status, mode FROM "order" WHERE id = ${orderId}`;
      expect(order).toEqual({ status: "photo_uploaded", mode: "live" });
      // The accept handed the order to spec 013's real effect: one outbox nudge, nothing written.
      expect(nudged).toEqual([orderId]);
    });
  },
);
