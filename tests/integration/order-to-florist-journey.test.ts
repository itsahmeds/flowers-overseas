/**
 * Spec 016's end to end, in process (§9 AC-34, §10 T-34, §12 task 5; TASK-336).
 *
 * **Layer.** T-34 is an e2e case "in a PR environment". No served app can pay a `test` order with
 * the fake provider or pin its clock (TASK-336's escalation of 2026-12-09), so by the
 * orchestrator's ruling of that day the journey runs here, in one process, on a scratch PG16:
 * the real services end to end, with `FakePaymentProvider`, the capturing mailer and an injected
 * clock as the only stand-ins. The browser run is carried forward to TASK-266 (Stripe test keys).
 *
 * **The clock.** Pinned to 10:00 Warsaw on 2026-10-16, the delivery date. It moves only forward:
 * the harness fires each job the router schedules at its due instant (what pg-boss does with
 * `startAfter`), and a florist's tap reads the instant the clock has reached.
 *
 * **The journey.** `orderService.placePurchase` places one `test` order (`order.placed`);
 * spec 013's lifecycle takes the payment (`startPayment`, the fake's success, `syncFromProvider`:
 * row 2). The outbox runs through the real dispatcher with the production handlers for `routing`
 * (behind spec 021's gate, as `src/jobs/handlers.ts` composes it), `payments` and
 * `notifications`; the other targets are stubs. Florist one lets the offer time out; florist two
 * opens the one-tap link from the captured email, signs in through the sign-in core, accepts,
 * dispatches and delivers with a photo. No row is written except by those services.
 *
 * **What it asserts.** The event log equals the fixture (type and actor); rows 14 and 16 share
 * one transaction; one `createIntent` at placement and no provider call from acceptance on, no
 * `capture` call ever; `demoRoute` and the demo effect never called; no buyer email; every florist
 * email in `pl`; the link spent once (a second confirm lands on the expired page). A second case
 * accepts the day before delivery and dispatches at 05:30 on the day (TASK-259's early dispatch).
 */
import { randomBytes, randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { PAYMENT_METHODS } from "@/config/payment-methods";
import { RISK_FLAGS } from "@/config/risk";
import {
  confirmFloristSignIn,
  createFloristAuth,
  resolveFloristContext,
} from "@/lib/auth/florist";
import { createSignInLink } from "@/lib/auth/surface";
import { createLogger } from "@/lib/logger";
import { InMemoryStorage } from "@/lib/storage";
import {
  capturingMailer,
  type NotificationDeps,
  notificationsOutboxHandler,
  sendJobNotifications,
} from "@/modules/notifications";
import {
  registerBuyerEmailTemplates,
  registerFloristEmailTemplates,
} from "@/modules/notifications/emails";
import {
  type AcceptedOrderEffect,
  acceptedOrderEffectFor,
  createDemoOrderEffect,
} from "@/modules/orders/demo/effect";
import { selectFloristOrderView } from "@/modules/orders/florist/read";
import {
  type FloristCommandContext,
  type FloristCommandDeps,
  type FloristCommandRuntime,
  markDelivered,
  markOutForDelivery,
  respondToOffer,
} from "@/modules/orders/florist-actions";
import {
  dispatchOutbox,
  type HandlerRegistry,
  type OrderExecutor,
} from "@/modules/orders";
import {
  createRoutingDeclineEffect,
  photoRemind,
  remindAssignment,
  routeOrder,
  routingOutboxHandler,
  timeoutAssignment,
  type JobNotifier,
  type RoutingDeps,
  type RoutingJob,
} from "@/modules/orders/routing/jobs";
import { demoRoute } from "@/modules/orders/service/demo-router";
import { placePurchase } from "@/modules/orders/service/purchase";
import {
  cancelOrder,
  createPaymentAcceptedOrderEffect,
  paymentsOutboxHandler,
} from "@/modules/payments";
import { FakePaymentProvider } from "@/modules/payments/fake";
import {
  startPayment,
  syncFromProvider,
  type LifecycleDeps,
  type PaymentTransaction,
} from "@/modules/payments/lifecycle";
import { riskFactsFor } from "@/modules/payments/risk-facts";
import { riskGatedRouting } from "@/modules/risk";

import { WARSAW_OPERATIONS } from "../fixtures/delivery.ts";
import { drizzleOver } from "./support/drizzle-tx.ts";
import * as make from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

// Spec 010's demo router, wrapped in a spy: a `test` order must never reach it (AC-34).
vi.mock("@/modules/orders/service/demo-router", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/modules/orders/service/demo-router")
    >();
  return { ...actual, demoRoute: vi.fn(actual.demoRoute) };
});

const server = await probeLocalServer();

// The worker's templates (`src/jobs/handlers.ts`): V1 to V5 as production renders them, and the
// buyer's set with inert sources, so a buyer rule firing for a `test` order would send, not throw.
registerFloristEmailTemplates();
registerBuyerEmailTemplates({
  refundLines: () => Promise.resolve([]),
  photoContent: () => Promise.resolve(""),
});

/** The pin: 10:00 in Warsaw (CEST, UTC+2) on Friday 16 Oct 2026, and the delivery date. */
const PIN = new Date("2026-10-16T08:00:00.000Z");
const DELIVERY_DATE = "2026-10-16";
const MINUTE = 60_000;

const ORIGIN = "https://pr.example.test";
const SECRET = "placeholder-florist-auth-secret-0123456789abcdef";
const BUYER_EMAIL = "journey-buyer@example.test";
const SKU = "FO-BQ-336";
const TIER = "stems_15";
const PRICE_MINOR = 18_900;

/** The event log AC-34 names, in order: `[type, actor]`, the florists by role. */
const AC34_SEQUENCE = [
  ["order.placed", "buyer"],
  ["order.captured", "system:payments"],
  ["order.routed", "system:order.route"],
  ["assignment.offered", "system:order.route"],
  ["assignment.timed_out", "system:assignment.timeout"],
  ["assignment.offered", "system:order.route"],
  ["assignment.accepted", "florist:two"],
  ["order.captured", "system:payments"],
  ["order.in_production", "system:payments"],
  ["order.out_for_delivery", "florist:two"],
  ["order.delivered", "florist:two"],
  ["order.photo_uploaded", "florist:two"],
] as const;

const METHODS_ON = {
  enabledFlags: new Set(["payments.method.card"]),
  registry: PAYMENT_METHODS.map((method) => ({
    ...method,
    available: method.id !== "blik",
    ...(method.id === "blik" ? {} : { processor: "stripe" as const }),
  })),
};

const quiet = () =>
  createLogger({
    level: process.env["JOURNEY_LOG"] === "1" ? "warn" : "fatal",
    write: (line) => {
      if (process.env["JOURNEY_LOG"] === "1") process.stderr.write(line);
    },
  });

interface Florist {
  readonly partnerId: string;
  readonly userId: string;
  readonly email: string;
}

interface EventRow {
  readonly type: string;
  readonly actor: string;
  readonly tx: string;
}

interface Journey {
  readonly orderId: string;
  readonly events: readonly EventRow[];
  readonly floristOne: Florist;
  readonly floristTwo: Florist;
  /** Provider calls made from the acceptance on. */
  readonly callsFromAcceptance: readonly string[];
  readonly fake: FakePaymentProvider;
}

describe.skipIf(server.url === undefined)(
  `spec 016 AC-34, the order-to-florist journey${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let countryId = "";
    let cityId = "";
    let productId = "";
    let florists: readonly Florist[] = [];

    /* -------------------------------------------------------------------- */
    /* The clock and the job queue                                          */
    /* -------------------------------------------------------------------- */

    let now = PIN;
    const clock = (): Date => now;
    const advanceTo = (instant: Date): void => {
      if (instant.getTime() > now.getTime()) now = instant;
    };
    const queue: { job: RoutingJob; at: Date }[] = [];
    const schedule = (jobs: readonly RoutingJob[]): Promise<void> => {
      for (const job of jobs) queue.push({ job, at: job.startAfter ?? now });
      return Promise.resolve();
    };

    /* -------------------------------------------------------------------- */
    /* Seams: production's transactions over the scratch database           */
    /* -------------------------------------------------------------------- */

    const system: PaymentTransaction = <T>(
      fn: (executor: OrderExecutor) => Promise<T>,
    ) =>
      scratch.sql.begin(async (tx) => {
        await asApp(tx, { role: "system" });
        return fn(runnerOf(tx));
      }) as Promise<T>;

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
        return system(fn);
      },
    };

    const mail = capturingMailer("Flowers Overseas <orders@example.test>");
    const floristAuth = () =>
      createFloristAuth({
        run: (fn) =>
          scratch.sql.begin(async (tx) => {
            await asApp(tx, { role: "system" });
            return fn(drizzleOver(tx, scratch.sql));
          }) as never,
        environment: "preview",
        mailer: () => mail,
        secret: () => SECRET,
        siteOrigin: () => ORIGIN,
        now: clock,
        defer: (task) => {
          void task();
        },
      });

    const notificationDeps: NotificationDeps = {
      mailer: () => mail,
      provider: () => "capture",
      signInLink: (userId, callbackPath) =>
        createSignInLink(floristAuth(), userId, { callbackPath }),
      opsAddress: () => "founder-ops@example.test",
      siteOrigin: () => ORIGIN,
      emailEnabled: () => Promise.resolve(true),
      now: clock,
      log: quiet(),
    };
    const notify: JobNotifier = (executor, input) =>
      sendJobNotifications(executor, input, notificationDeps);

    const routingAlerts: string[] = [];
    const routingDeps = (): RoutingDeps => ({
      transaction: system,
      now: clock,
      schedule,
      environment: "preview",
      alert: (name) => {
        routingAlerts.push(name);
      },
      log: quiet(),
    });

    const demoEffect = createDemoOrderEffect();
    const demoSpy = {
      afterAccept: vi.fn<AcceptedOrderEffect["afterAccept"]>(
        demoEffect.afterAccept,
      ),
      afterDecline: vi.fn<AcceptedOrderEffect["afterDecline"]>(
        demoEffect.afterDecline,
      ),
    };
    const commandDeps = (): FloristCommandDeps => ({
      runtime,
      now: clock,
      environment: "preview",
      effectFor: (mode, environment) =>
        acceptedOrderEffectFor(mode, environment, {
          demo: demoSpy,
          paid: createPaymentAcceptedOrderEffect(() => Promise.resolve()),
          routed: createRoutingDeclineEffect(schedule),
        }),
    });

    function handlers(fake: FakePaymentProvider): HandlerRegistry {
      const stub = () => Promise.resolve();
      return {
        routing: riskGatedRouting(routingOutboxHandler({ schedule }), {
          riskFactsFor: (orderId, executor) =>
            riskFactsFor(orderId, {
              provider: fake,
              transaction: (fn) => fn(executor),
            }),
          cancelOrder: (orderId, actor, reason, options) =>
            cancelOrder(orderId, actor, reason, options),
          alert: (name) => {
            routingAlerts.push(name);
          },
          now: clock,
          flag: (key) => Promise.resolve(key === RISK_FLAGS.gate),
          hashKey: () => new Uint8Array(32).fill(7),
        }),
        payments: paymentsOutboxHandler({
          provider: fake,
          transaction: system,
          now: clock,
          alert: () => undefined,
        }),
        notifications: notificationsOutboxHandler(notificationDeps),
        invoices: stub,
        "analytics.ga4": stub,
        risk: stub,
        reviews: stub,
        referrals: stub,
        payouts: stub,
      };
    }

    /** Delivers every due outbox row of `orderId` until none is left. */
    async function deliver(
      orderId: string,
      fake: FakePaymentProvider,
    ): Promise<void> {
      for (let round = 0; round < 10; round += 1) {
        const counts = await dispatchOutbox({
          handlers: handlers(fake),
          transaction: system,
          now: clock,
          retryBaseSeconds: 0,
          orderId,
          heldTargets: [],
          log: quiet(),
          alert: () => undefined,
        });
        expect(counts.failed + counts.dead, "no delivery fails").toBe(0);
        if (counts.claimed === 0) return;
      }
      throw new Error("the outbox did not settle in ten rounds");
    }

    /** Fires the earliest queued job at its due instant, then delivers what it wrote. */
    async function runNextJob(
      orderId: string,
      fake: FakePaymentProvider,
    ): Promise<void> {
      queue.sort((a, b) => a.at.getTime() - b.at.getTime());
      const next = queue.shift();
      if (next === undefined) throw new Error("no job is queued");
      advanceTo(next.at);
      const { job } = next;
      switch (job.name) {
        case "order.route":
          await routeOrder(job.orderId, routingDeps());
          break;
        case "assignment.remind":
          await remindAssignment(job.assignmentId, {
            ...routingDeps(),
            notify,
          });
          break;
        case "assignment.timeout":
          await timeoutAssignment(job.assignmentId, routingDeps());
          break;
        case "assignment.photo_remind":
          await photoRemind(job.orderId, { ...routingDeps(), notify });
          break;
        case "order.no_partner_expire":
          throw new Error("the journey never runs out of florists");
      }
      await deliver(orderId, fake);
    }

    /** Fires every queued job due by `until`, earliest first; the clock ends at `until`. */
    async function runJobsUntil(
      until: Date,
      orderId: string,
      fake: FakePaymentProvider,
    ): Promise<void> {
      for (;;) {
        const due = queue.some((q) => q.at.getTime() <= until.getTime());
        if (!due) break;
        await runNextJob(orderId, fake);
      }
      advanceTo(until);
    }

    /** Fires jobs in due order until an offer is open (a night order waits for 07:30). */
    async function untilOffered(
      orderId: string,
      fake: FakePaymentProvider,
    ): Promise<{ id: string; partner_id: string; sla_expires_at: Date }> {
      for (let fired = 0; fired < 10; fired += 1) {
        const open = await openAssignment(orderId);
        if (open !== undefined) return open;
        await runNextJob(orderId, fake);
      }
      throw new Error("no offer was made");
    }

    /* -------------------------------------------------------------------- */
    /* The world: one destination from the fixtures, two demo florists      */
    /* -------------------------------------------------------------------- */

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "journey");
      await scratch.sql.begin(async (tx) => {
        countryId = await make.country(tx);
        await tx`UPDATE country
                 SET iana_zone = ${WARSAW_OPERATIONS.ianaZone},
                     same_day_cutoff_local = ${WARSAW_OPERATIONS.sameDayCutoffLocal},
                     delivery_days = ${[...WARSAW_OPERATIONS.deliveryDays]}
                 WHERE id = ${countryId}`;
        const [city] = await tx<{ id: string }[]>`
          INSERT INTO city (country_id) VALUES (${countryId}) RETURNING id`;
        cityId = city?.id ?? "";
        await tx`INSERT INTO postcode_zone (country_id, prefix, city_id)
                 VALUES (${countryId}, '00', ${cityId})`;
        const [product] = await tx<{ id: string }[]>`
          INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                               price_tier, substitution_class, freshness_days)
          VALUES (${SKU}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
          RETURNING id`;
        productId = product?.id ?? "";
        await tx`INSERT INTO product_tier (product_id, tier_key, label_key, stems, sort, is_default)
                 VALUES (${productId}, ${TIER}, 'catalog.tier.stems', 15, 0, true)`;
        // What the florist's email names: the bouquet and the town, in the florist's language.
        for (const locale of ["en", "pl"]) {
          await tx`INSERT INTO product_translation (product_id, locale_code, name, slug)
                   VALUES (${productId}, ${locale}, ${`Bouquet ${locale}`}, ${`bouquet-336-${locale}`})`;
          await tx`INSERT INTO city_translation (city_id, country_id, locale_code, name, slug)
                   VALUES (${cityId}, ${countryId}, ${locale}, ${`Town ${locale}`}, ${`town-336-${locale}`})`;
        }
        const made: Florist[] = [];
        for (const payout of [12_000, 12_500]) {
          const partnerId = await make.partner(tx, countryId, "demo");
          await tx`INSERT INTO partner_coverage (partner_id, postcode_zone_id)
                   SELECT ${partnerId}, id FROM postcode_zone WHERE country_id = ${countryId}`;
          await tx`INSERT INTO partner_catalog_mapping (partner_id, product_id, tier_key,
                                                        partner_payout_minor, currency_code)
                   VALUES (${partnerId}, ${productId}, ${TIER}, ${payout}, 'PLN')`;
          const userId = randomUUID();
          const email = `florist-${userId.slice(0, 8)}@example.test`;
          await tx`INSERT INTO users (id, email) VALUES (${userId}, ${email})`;
          await tx`INSERT INTO partner_member (user_id, partner_id, role, locale_code)
                   VALUES (${userId}, ${partnerId}, 'owner', 'pl')`;
          made.push({ partnerId, userId, email });
        }
        florists = made;
      });
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    /* -------------------------------------------------------------------- */
    /* The journey                                                          */
    /* -------------------------------------------------------------------- */

    /** Places and pays one `test` order at `pin` for `deliveryDate`; returns it `paid_unrouted`. */
    async function placeAndPay(
      fake: FakePaymentProvider,
      deliveryDate: string,
    ): Promise<string> {
      const placed = await system(async (executor) => {
        // The buyer's customer and recipient rows, as the checkout's steps write them.
        const [buyer] = await executor.execute(sql`
          INSERT INTO customer (email_normalised)
          VALUES (${`${make.unique("buyer")}-${BUYER_EMAIL}`}) RETURNING id`);
        const customerId = String(buyer?.["id"]);
        const [recipient] = await executor.execute(sql`
          INSERT INTO recipient (customer_id, full_name, phone_e164)
          VALUES (${customerId}, 'Journey Recipient', '+48500000336') RETURNING id`);
        const order = {
          mode: "test" as const,
          localeCode: "en",
          customerId,
          recipientId: String(recipient?.["id"]),
          destinationCountryId: countryId,
          destinationCityId: cityId,
          destinationPostcode: "00-950",
          deliveryDate,
          buyerCurrency: "PLN",
          buyerTotalMinor: PRICE_MINOR,
          baseCurrency: "PLN",
          baseTotalMinor: PRICE_MINOR,
          vatBreakdown: [
            {
              rateBp: 800,
              netMinor: 17_500,
              vatMinor: 1_400,
              grossMinor: PRICE_MINOR,
            },
          ],
          buyerSnapshot: {
            name: "Journey Buyer",
            email: BUYER_EMAIL,
            countryIso2: "GB",
          },
          recipientSnapshot: {
            fullName: "Journey Recipient",
            phoneE164: "+48500000336",
            addressLines: ["Journey Street 1"],
            postcode: "00-950",
            city: "Journey City",
            placeKind: "home" as const,
          },
          lines: [
            {
              kind: "product" as const,
              productId,
              tierKey: TIER,
              qty: 1,
              unitRetailMinor: PRICE_MINOR,
              vatRateBp: 800,
            },
          ],
        };
        return placePurchase(
          {
            mode: "test",
            buyerCurrency: "PLN",
            totalMinor: PRICE_MINOR,
            localeCode: "en",
            customerId,
            orders: [order],
          },
          { executor, capacityGate: () => Promise.resolve(false) },
        );
      });
      const lifecycle: LifecycleDeps = {
        provider: fake,
        transaction: system,
        now: clock,
        alert: () => undefined,
        methodSources: () => Promise.resolve(METHODS_ON),
      };
      const started = await startPayment(placed.purchaseId, lifecycle);
      if (started.kind !== "started") throw new Error(started.kind);
      await fake.simulateSuccess(started.intentRef);
      const synced = await syncFromProvider(placed.purchaseId, lifecycle);
      if (synced.outcome !== "captured") throw new Error(synced.outcome);
      const orderId = placed.orderIds[0];
      if (orderId === undefined) throw new Error("no order placed");
      return orderId;
    }

    async function openAssignment(
      orderId: string,
    ): Promise<
      { id: string; partner_id: string; sla_expires_at: Date } | undefined
    > {
      const [row] = await scratch.sql<
        { id: string; partner_id: string; sla_expires_at: Date }[]
      >`SELECT id, partner_id, sla_expires_at FROM order_assignment
        WHERE order_id = ${orderId} AND response IS NULL ORDER BY attempt DESC LIMIT 1`;
      if (row === undefined) return undefined;
      return { ...row, sla_expires_at: new Date(row.sla_expires_at) };
    }

    /**
     * Runs `fn` with `Date` reading the harness clock. Auth.js checks a sign-in token's expiry
     * against `Date.now()`, not the core's injected clock; only the two confirm calls need it.
     */
    async function atHarnessTime<T>(fn: () => Promise<T>): Promise<T> {
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(clock());
      try {
        return await fn();
      } finally {
        vi.useRealTimers();
      }
    }

    function linkIn(text: string): string {
      return /https:\/\/\S+?(?=\.?\s|$)/u.exec(text)?.[0] ?? "";
    }

    function confirmForm(t: string): Request {
      return new Request(`${ORIGIN}/vendor/api/auth/confirm`, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          host: new URL(ORIGIN).host,
          origin: ORIGIN,
          "x-forwarded-proto": "https",
        },
        body: new URLSearchParams({ t }).toString(),
      });
    }

    async function deliveryPhoto(): Promise<Uint8Array> {
      return new Uint8Array(
        await sharp({
          create: {
            width: 1200,
            height: 900,
            channels: 3,
            background: { r: 200, g: 80, b: 110 },
          },
        })
          .jpeg()
          .toBuffer(),
      );
    }

    /**
     * Pin, place, pay, route; florist one times out; florist two signs in through the link,
     * accepts at once, and (after `dispatchAt`, if given) dispatches and delivers with a photo.
     */
    async function journey(options: {
      readonly pin: Date;
      readonly deliveryDate: string;
      readonly dispatchAt?: Date;
    }): Promise<Journey> {
      now = options.pin;
      queue.length = 0;
      const fake = new FakePaymentProvider({
        now: clock,
        namespace: `j${randomBytes(3).toString("hex")}`,
      });
      const orderId = await placeAndPay(fake, options.deliveryDate);
      await deliver(orderId, fake);

      // Florist one: offered, reminded, and silent until the offer's time is up.
      const first = await untilOffered(orderId, fake);
      const floristOne = florists.find((f) => f.partnerId === first.partner_id);
      const floristTwo = florists.find((f) => f.partnerId !== first.partner_id);
      if (floristOne === undefined || floristTwo === undefined) {
        throw new Error("the offer went to neither florist");
      }
      await runJobsUntil(first.sla_expires_at, orderId, fake);

      // Florist two: the one-tap link in the captured offer email.
      const second = await untilOffered(orderId, fake);
      expect(second.partner_id).toBe(floristTwo.partnerId);
      const offerMail = mail
        .messages(floristTwo.email)
        .find((m) => m.idempotencyKey?.includes(":offer:") === true);
      const link = linkIn(offerMail?.text ?? "");
      const t = new URL(link).searchParams.get("t") ?? "";
      expect(await floristAuth().signedInLanding(t, undefined)).toBeNull();
      const confirmed = await atHarnessTime(() =>
        confirmFloristSignIn(confirmForm(t), floristAuth()),
      );
      expect(confirmed.headers.get("location")).toBe(
        `/vendor/orders/${second.id}`,
      );
      const spent = await atHarnessTime(() =>
        confirmFloristSignIn(confirmForm(t), floristAuth()),
      );
      expect(spent.headers.get("location")).toBe(
        "/vendor/sign-in?state=expired",
      );
      const cookie = confirmed.headers
        .getSetCookie()
        .find((c) => c.startsWith("__Secure-fo-florist.session-token="));
      const session = /^[^=]+=([^;]+)/u.exec(cookie ?? "")?.[1];
      const context = await resolveFloristContext(session, {
        auth: floristAuth(),
        run: (fn) =>
          scratch.sql.begin(async (tx) => {
            await asApp(tx, { role: "system" });
            return fn(drizzleOver(tx, scratch.sql));
          }) as never,
        environment: "preview",
      });
      if (context === null) throw new Error("the link signed no one in");
      const ctx: FloristCommandContext = {
        userId: context.userId,
        partnerIds: context.memberships.map((m) => m.partnerId),
      };
      const page = await runtime.asPartner(ctx, (executor) =>
        selectFloristOrderView(executor, second.id, { now: clock() }),
      );
      expect(page, "the order opens for florist two").not.toBeNull();

      const callsBefore = fake.calls.length;
      await respondToOffer(
        ctx,
        second.id,
        { response: "accept" },
        commandDeps(),
      );
      await deliver(orderId, fake);
      await runJobsUntil(now, orderId, fake);

      if (options.dispatchAt !== undefined) {
        await runJobsUntil(options.dispatchAt, orderId, fake);
      }
      await markOutForDelivery(ctx, second.id, commandDeps());
      await deliver(orderId, fake);
      await runJobsUntil(new Date(now.getTime() + 45 * MINUTE), orderId, fake);
      await markDelivered(ctx, second.id, await deliveryPhoto(), {
        ...commandDeps(),
        store: { storage: new InMemoryStorage(), bucket: "fo-private-test" },
      });
      await deliver(orderId, fake);
      await runJobsUntil(new Date(now.getTime() + 120 * MINUTE), orderId, fake);

      const events = await scratch.sql<EventRow[]>`
        SELECT type, actor, xmin::text AS tx FROM order_event
        WHERE order_id = ${orderId} ORDER BY seq`;
      return {
        orderId,
        events: events.map((e) => ({
          ...e,
          actor: e.actor
            .replace(`partner:${floristOne.partnerId}`, "florist:one")
            .replace(`partner:${floristTwo.partnerId}`, "florist:two"),
        })),
        floristOne,
        floristTwo,
        callsFromAcceptance: fake.calls.slice(callsBefore).map((c) => c.method),
        fake,
      };
    }

    const templatesTo = (email: string): string[] =>
      mail.messages(email).map((m) => {
        const key = m.idempotencyKey ?? "";
        return (
          [
            "offer-reminder",
            "offer-withdrawn",
            "order-confirmed",
            "photo-reminder",
            "offer",
          ].find((k) => key.includes(`:${k}:`)) ?? `unknown(${m.tag})`
        );
      });

    it("T-34 (AC-34): pinned to 10:00 on the delivery date, a test order times out at florist one, florist two takes it by the one-tap link and delivers with a photo: the exact twelve events, one capture at placement, florist emails in pl, no buyer email", async () => {
      mail.clear();
      routingAlerts.length = 0;
      const run = await journey({ pin: PIN, deliveryDate: DELIVERY_DATE });

      expect(run.events.map((e) => [e.type, e.actor])).toEqual(
        AC34_SEQUENCE.map(([type, actor]) => [type, actor]),
      );
      // Rows 14 and 16 in the acceptance delivery's one transaction (spec 013 A-founder-2026-10-14b).
      const captured = run.events[7];
      const production = run.events[8];
      expect(production?.tx).toBe(captured?.tx);

      // The provider: one intent, created at placement with automatic capture; nothing after.
      const methods = run.fake.calls.map((c) => c.method);
      expect(methods.filter((m) => m === "createIntent")).toEqual([
        "createIntent",
      ]);
      expect(methods).not.toContain("capture");
      expect(run.callsFromAcceptance).toEqual([]);
      const payments = await scratch.sql<{ status: string }[]>`
        SELECT p.status FROM payment p JOIN "order" o ON o.purchase_id = p.purchase_id
        WHERE o.id = ${run.orderId}`;
      expect(payments.map((p) => p.status)).toEqual(["captured"]);

      // Spec 010's demo router and spec 011's demo effect never touch a `test` order.
      expect(vi.mocked(demoRoute)).not.toHaveBeenCalled();
      expect(demoSpy.afterAccept).not.toHaveBeenCalled();
      expect(demoSpy.afterDecline).not.toHaveBeenCalled();

      // No buyer email in `test`; the florists' emails in `pl`, with what each was sent.
      const all = mail.messages();
      expect(all.filter((m) => m.tag === "order_buyer")).toEqual([]);
      expect(all.filter((m) => m.to === BUYER_EMAIL)).toEqual([]);
      const floristMail = all.filter((m) => m.tag === "order_florist");
      expect(floristMail.length).toBeGreaterThan(0);
      for (const message of floristMail) {
        expect(message.html).toMatch(/<html[^>]*\slang="pl"/u);
      }
      // Florist one: V1, V2 at half the SLA, V4 at the timeout (AC-7); florist two: V1, then V3.
      expect(templatesTo(run.floristOne.email)).toEqual([
        "offer",
        "offer-reminder",
        "offer-withdrawn",
      ]);
      expect(templatesTo(run.floristTwo.email)).toEqual([
        "offer",
        "order-confirmed",
      ]);
      expect(routingAlerts).toEqual([]);
    }, 120_000);

    it("TASK-259's early dispatch: accepted the day before delivery, the order waits at paid; dispatched at 05:30 on the day, row 16 by production_start and row 19 in one transaction", async () => {
      mail.clear();
      const dayBefore = new Date(PIN.getTime() - 24 * 60 * MINUTE);
      const run = await journey({
        pin: dayBefore,
        deliveryDate: DELIVERY_DATE,
        // 05:30 in Warsaw on the delivery date, before the 06:00 production start.
        dispatchAt: new Date("2026-10-16T03:30:00.000Z"),
      });
      const tail = run.events.slice(6).map((e) => [e.type, e.actor]);
      expect(tail).toEqual([
        ["assignment.accepted", "florist:two"],
        ["order.captured", "system:payments"],
        ["order.in_production", "system:payments.production_start"],
        ["order.out_for_delivery", "florist:two"],
        ["order.delivered", "florist:two"],
        ["order.photo_uploaded", "florist:two"],
      ]);
      expect(run.events[8]?.tx).toBe(run.events[9]?.tx);
      expect(run.events[8]?.tx).not.toBe(run.events[7]?.tx);
      expect(run.callsFromAcceptance).toEqual([]);
    }, 120_000);
  },
);
