/**
 * Spec 049's monthly-flowers core on a disposable PG16 and the in-memory `FakePaymentProvider`
 * (AC-9, AC-11 to AC-14, AC-16 to AC-19, AC-26, AC-27; T-09, T-11 to T-14, T-16 to T-19, T-26,
 * T-27; TASK-481), and the plan admin and S1, S2 (AC-23, AC-24; T-23, T-24; TASK-483).
 *
 * Every plan is placed through `subscriptionService.create`, paid through spec 013's real pay
 * path (`startPayment` with a subscription subject, then a signed webhook through the inbox or
 * `reconcile`), and its deliveries become orders only through `materialiseOne` / `materialiseDue`,
 * whose orders move only through `orderService.transition`. Dates are fixed and every clock is
 * injected; Poland's operations and committed holidays decide what a standard date is.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { PAYMENT_METHODS } from "@/config/payment-methods";
import { addDays, planSchedule } from "@/modules/geo";
import type { OrderExecutor } from "@/modules/orders";
import { closePlanPayment, refundCancelledOrder } from "@/modules/payments";
import { FakePaymentProvider } from "@/modules/payments/fake";
import {
  reconcile,
  startPayment,
  type LifecycleDeps,
  type PaymentTransaction,
} from "@/modules/payments/lifecycle";
import type { MethodSources } from "@/modules/payments/methods";
import type { CreateIntentInput } from "@/modules/payments/provider";
import {
  ingestWebhook,
  processWebhook,
  type ProcessDeps,
} from "@/modules/payments/webhooks";
import {
  PLAN_TOKEN_FAILURE,
  cancelByReference,
  cancelDelivery,
  cancelPlan,
  lookupPlan,
  planLinkFor,
  planReference,
  type PlanLinkMail,
  planStatusView,
  resolvePlanToken,
  completePlans,
  createWith,
  expireUnpaidPlans,
  MATERIALISE_ACTOR,
  appendEventWith,
  materialiseDue,
  materialiseOne,
  transitionWith,
  type CancelResult,
  type CancelReview,
} from "@/modules/subscriptions";
import { runRetentionSweep } from "../../src/jobs/retention.ts";
import { sendDuePlanEmails } from "../../src/lib/plan-emails.ts";
import { logAdminRead } from "../../src/modules/admin/audit.ts";
import type {
  MailMessage,
  Mailer,
} from "../../src/modules/notifications/mailer.ts";
import {
  adminCancelDelivery,
  adminCancelPlan,
  adminMoveDelivery,
  adminSubscriptionDetail,
  listSubscriptionsForAdmin,
  type AdminPlanTransaction,
} from "../../src/modules/subscriptions/index.ts";

import { walkOrderTo } from "../fixtures/order-state.ts";
import { base, country, customer, recipient } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

const server = await probeLocalServer();

const PER_DELIVERY = 19_900;
const VAT = [
  { rateBp: 800, netMinor: 18_426, vatMinor: 1_474, grossMinor: 19_900 },
];
const TIER = "classic";
const BUYER = "buyer";

const METHODS_ON: MethodSources = {
  enabledFlags: new Set(["payments.method.card"]),
  registry: PAYMENT_METHODS.map((method) => ({
    ...method,
    available: method.id !== "blik",
    ...(method.id === "blik" ? {} : { processor: "stripe" as const }),
  })),
};

/** The message of the error `work` rejects with (a commit-time trigger included). */
async function failureOf(work: PromiseLike<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("expected the statement to fail, and it succeeded");
}

/** The fake, recording every intent it was asked to create. */
class RecordingFake extends FakePaymentProvider {
  readonly created: CreateIntentInput[] = [];

  override createIntent(input: CreateIntentInput) {
    this.created.push(input);
    return super.createIntent(input);
  }
}

let fakes = 0;

describe.skipIf(server.url === undefined)(
  `spec 049 monthly flowers core${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let productId = "";

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "plans");
      await scratch.sql.begin(async (tx) => {
        await base(tx);
        await country(tx, "PL");
        await tx`UPDATE country SET supply_model = 'principal' WHERE iso2 = 'PL'`;
        const [product] = await tx<{ id: string }[]>`
          INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                               price_tier, substitution_class, freshness_days, plan_eligible)
          VALUES ('PLAN-SEASONAL', 'bouquet', 'mixed', 'mixed', 'seasonal', 'classic',
                  'main_flower', 5, true)
          RETURNING id`;
        productId = product?.id ?? "";
        await tx`INSERT INTO product_tier (product_id, tier_key, label_key, stems, sort, is_default)
                 VALUES (${productId}, ${TIER}, 'catalog.tier.stems', 15, 0, true)`;
      });
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    const transaction: PaymentTransaction = <T>(
      fn: (executor: OrderExecutor) => Promise<T>,
    ) => scratch.sql.begin((tx) => fn(runnerOf(tx))) as Promise<T>;

    function lifecycleOf(
      provider: FakePaymentProvider,
      now: Date,
      alerts: string[] = [],
    ): LifecycleDeps {
      return {
        provider,
        transaction,
        now: () => now,
        alert: (alert) => {
          alerts.push(alert);
        },
        methodSources: () => Promise.resolve(METHODS_ON),
      };
    }

    function newFake(now: Date): RecordingFake {
      fakes += 1;
      return new RecordingFake({
        now: () => now,
        namespace: `plan${String(fakes)}`,
      });
    }

    /** A placed plan (`pending_payment`) from a fresh draft; returns its id and draft. */
    async function placePlan(input: {
      readonly firstDate: string;
      readonly deliveries: 3 | 6 | 12;
      readonly mode?: "test" | "live";
    }): Promise<{ subscriptionId: string; draftId: string }> {
      return scratch.sql.begin(async (tx) => {
        const customerId = await customer(tx);
        const recipientId = await recipient(tx, customerId);
        const [draft] = await tx<{ id: string }[]>`
          INSERT INTO checkout_draft (token_sha256, locale_code, mode, expires_at, kind,
                                      plan_deliveries)
          VALUES (${randomBytes(32).toString("hex")}, 'en', ${input.mode ?? "test"},
                  now() + interval '1 day', 'subscription', ${input.deliveries})
          RETURNING id`;
        const draftId = draft?.id ?? "";
        const placed = await createWith(runnerOf(tx), {
          draftId,
          mode: input.mode ?? "test",
          localeCode: "en",
          countryIso: "PL",
          productId,
          tierKey: TIER,
          deliveries: input.deliveries,
          firstDate: input.firstDate,
          perDeliveryMinor: PER_DELIVERY,
          currency: "PLN",
          discountBp: 0,
          vatPerDelivery: VAT,
          fx: { baseCurrency: "PLN", basePerDeliveryMinor: PER_DELIVERY },
          customerId,
          recipientId,
          buyerSnapshot: {
            name: "Test Buyer",
            email: "buyer@example.test",
            countryIso2: "GB",
          },
          recipientSnapshot: {
            fullName: "Test Recipient",
            phoneE164: "+48500000000",
            addressLines: ["Testowa 1"],
            postcode: "80-001",
            city: "Gdańsk",
            placeKind: "home",
          },
          card: { cardMessage: "Thinking of you", signAs: "Ania" },
          ...(input.mode === "live" ? { termsVersion: "terms-2026-10" } : {}),
        });
        return { subscriptionId: placed.subscriptionId, draftId };
      });
    }

    /** Pays the plan on a fake at `now` and reconciles it; returns the payment and the fake. */
    async function payPlan(
      subscriptionId: string,
      now: Date,
    ): Promise<{ paymentId: string; fake: RecordingFake }> {
      const fake = newFake(now);
      const deps = lifecycleOf(fake, now);
      const started = await startPayment(
        { kind: "subscription", subscriptionId },
        deps,
      );
      if (started.kind !== "started") throw new Error(started.kind);
      await fake.simulateSuccess(started.intentRef);
      const intent = await fake.retrieveIntent(started.intentRef);
      if ("failure" in intent) throw new Error(intent.failure);
      const result = await reconcile(started.paymentId, intent, deps);
      if (result.outcome !== "captured") throw new Error(result.outcome);
      return { paymentId: started.paymentId, fake };
    }

    async function planStatus(subscriptionId: string): Promise<string> {
      const [row] = await scratch.sql<{ status: string }[]>`
        SELECT status FROM subscription WHERE id = ${subscriptionId}`;
      return row?.status ?? "";
    }

    interface DeliveryRow {
      readonly id: string;
      readonly seq: number;
      readonly scheduled_date: string;
      readonly original_date: string;
      readonly status: string;
      readonly order_id: string | null;
      readonly refund_id: string | null;
      readonly amount_minor: string;
    }

    async function deliveries(subscriptionId: string): Promise<DeliveryRow[]> {
      return (
        await scratch.sql<DeliveryRow[]>`
          SELECT id, seq, scheduled_date::text AS scheduled_date,
                 original_date::text AS original_date, status, order_id, refund_id, amount_minor
          FROM subscription_delivery WHERE subscription_id = ${subscriptionId} ORDER BY seq`
      ).map((row) => ({ ...row }));
    }

    async function eventTypes(subscriptionId: string): Promise<string[]> {
      return (
        await scratch.sql<{ type: string }[]>`
          SELECT type FROM subscription_event WHERE subscription_id = ${subscriptionId}
          ORDER BY seq`
      ).map((row) => row.type);
    }

    /** `date` 7 days ahead of the instant returned, at 10:00 UTC (11:00 or 12:00 in Warsaw). */
    function leadDayOf(date: string): Date {
      return new Date(`${addDays(date, -7)}T10:00:00.000Z`);
    }

    async function materialise(deliveryId: string, now: Date) {
      return scratch.sql.begin((tx) =>
        materialiseOne(deliveryId, now, { executor: runnerOf(tx) }),
      );
    }

    async function walk(orderId: string, target: string): Promise<void> {
      await scratch.sql.begin((tx) => walkOrderTo(tx, orderId, target));
    }

    // -----------------------------------------------------------------------------------------
    // AC-9: placement
    // -----------------------------------------------------------------------------------------

    it("AC-9: a plan is one pending_payment row and n deliveries on planSchedule's dates summing to the total; a second submit places nothing", async () => {
      const { subscriptionId, draftId } = await placePlan({
        firstDate: "2027-01-31",
        deliveries: 3,
      });
      const expected = planSchedule({
        countryIso: "PL",
        firstDate: "2027-01-31",
        deliveries: 3,
      });
      expect(expected.ok).toBe(true);
      const rows = await deliveries(subscriptionId);
      expect(rows.map((row) => row.scheduled_date)).toEqual(
        expected.ok ? expected.dates : [],
      );
      expect(rows.map((row) => row.original_date)).toEqual(
        rows.map((row) => row.scheduled_date),
      );
      const [plan] = await scratch.sql<
        { status: string; total_minor: string; sum: string }[]
      >`SELECT s.status, s.total_minor,
               (SELECT sum(amount_minor) FROM subscription_delivery d
                 WHERE d.subscription_id = s.id) AS sum
        FROM subscription s WHERE s.id = ${subscriptionId}`;
      expect(plan).toEqual({
        status: "pending_payment",
        total_minor: String(3 * PER_DELIVERY),
        sum: String(3 * PER_DELIVERY),
      });

      // A double submit or a refresh: the same draft yields the same plan, nothing more.
      const again = await scratch.sql.begin(async (tx) => {
        const [draft] = await tx<{ customer_id: string }[]>`
          SELECT customer_id FROM subscription WHERE id = ${subscriptionId}`;
        return createWith(runnerOf(tx), {
          draftId,
          mode: "test",
          localeCode: "en",
          countryIso: "PL",
          productId,
          tierKey: TIER,
          deliveries: 3,
          firstDate: "2027-01-31",
          perDeliveryMinor: PER_DELIVERY,
          currency: "PLN",
          discountBp: 0,
          vatPerDelivery: VAT,
          fx: { baseCurrency: "PLN", basePerDeliveryMinor: PER_DELIVERY },
          customerId: draft?.customer_id ?? "",
          recipientId: randomUUID(),
          buyerSnapshot: {
            name: "Test Buyer",
            email: "buyer@example.test",
            countryIso2: "GB",
          },
          recipientSnapshot: {
            fullName: "Test Recipient",
            phoneE164: "+48500000000",
            addressLines: ["Testowa 1"],
            city: "Gdańsk",
            placeKind: "home",
          },
          card: {},
        });
      });
      expect(again.subscriptionId).toBe(subscriptionId);
      const [count] = await scratch.sql<{ n: string }[]>`
        SELECT count(*) AS n FROM subscription_delivery WHERE subscription_id = ${subscriptionId}`;
      expect(count?.n).toBe("3");
    });

    it("AC-9: the deferred sum trigger refuses a plan whose deliveries do not add up, at commit", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-02-10",
        deliveries: 3,
      });
      const failure = await failureOf(
        scratch.sql.begin(async (tx) => {
          await tx`UPDATE subscription_delivery SET amount_minor = amount_minor - 1
                   WHERE subscription_id = ${subscriptionId} AND seq = 1`;
        }),
      );
      expect(failure).toMatch(/^SUBSCRIPTION_DELIVERY_SUM/u);
      const rows = await deliveries(subscriptionId);
      expect(rows.map((row) => row.amount_minor)).toEqual([
        String(PER_DELIVERY),
        String(PER_DELIVERY),
        String(PER_DELIVERY),
      ]);
    });

    // -----------------------------------------------------------------------------------------
    // AC-12: the plan machine
    // -----------------------------------------------------------------------------------------

    it("AC-12: a status write outside the service raises SUBSCRIPTION_STATUS_OUTSIDE_SERVICE", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-02-10",
        deliveries: 3,
      });
      const failure = await failureOf(
        scratch.sql`UPDATE subscription SET status = 'active' WHERE id = ${subscriptionId}`,
      );
      expect(failure).toMatch(/^SUBSCRIPTION_STATUS_OUTSIDE_SERVICE/u);
      expect(await planStatus(subscriptionId)).toBe("pending_payment");
    });

    it("AC-12: a move absent from subscription_transition, or by the wrong actor, raises SUBSCRIPTION_TRANSITION_ILLEGAL and writes nothing", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-02-10",
        deliveries: 3,
      });
      const attempt = (
        event: "subscription.completed" | "subscription.paid",
        actor: string,
      ) =>
        transaction((executor) =>
          transitionWith(
            executor,
            subscriptionId,
            event,
            actor,
            event === "subscription.paid" ? { payment_id: randomUUID() } : {},
          ),
        ).then(
          () => "moved",
          (error: unknown) => (error as { code?: string }).code ?? "thrown",
        );
      expect(await attempt("subscription.completed", "system:test")).toBe(
        "SUBSCRIPTION_TRANSITION_ILLEGAL",
      );
      expect(await attempt("subscription.paid", BUYER)).toBe(
        "SUBSCRIPTION_TRANSITION_ILLEGAL",
      );
      expect(await planStatus(subscriptionId)).toBe("pending_payment");
      expect(await eventTypes(subscriptionId)).toEqual([]);
      // Legal, then the reverse is illegal: cancelled never comes back.
      expect(await attempt("subscription.paid", "system:test")).toBe("moved");
      await transaction((executor) =>
        transitionWith(
          executor,
          subscriptionId,
          "subscription.cancelled",
          BUYER,
          {
            deliveries_cancelled: 0,
            refunded_minor: 0,
            currency_code: "PLN",
          },
        ),
      );
      expect(await attempt("subscription.paid", "system:test")).toBe(
        "SUBSCRIPTION_TRANSITION_ILLEGAL",
      );
      expect(await eventTypes(subscriptionId)).toEqual([
        "subscription.paid",
        "subscription.cancelled",
      ]);
    });

    // -----------------------------------------------------------------------------------------
    // AC-10, AC-11: the one charge and its webhook
    // -----------------------------------------------------------------------------------------

    it("AC-10, AC-11: one automatic-capture intent for the plan total; replayed and reordered webhooks activate the plan once and materialise the due first delivery once", async () => {
      const now = new Date("2027-02-05T09:00:00.000Z");
      const { subscriptionId } = await placePlan({
        firstDate: "2027-02-10",
        deliveries: 3,
      });
      const fake = newFake(now);
      const deps = lifecycleOf(fake, now);
      const first = await startPayment(
        { kind: "subscription", subscriptionId },
        deps,
      );
      const second = await startPayment(
        { kind: "subscription", subscriptionId },
        deps,
      );
      if (first.kind !== "started" || second.kind !== "started") {
        throw new Error(`${first.kind} ${second.kind}`);
      }
      expect(second.intentRef).toBe(first.intentRef);
      expect(
        new Set(fake.created.map((input) => input.idempotencyKey)),
      ).toEqual(new Set([`pi:create:${first.paymentId}`]));
      const [input] = fake.created;
      expect(input?.amount).toEqual({
        amountMinor: 3 * PER_DELIVERY,
        currency: "PLN",
      });
      expect(input?.captureMethod).toBe("automatic");
      expect(input?.metadata.subject).toBe("subscription");
      expect(input?.metadata.subscriptionId).toBe(subscriptionId);

      await fake.simulateSuccess(first.intentRef);
      const deliver = async (type: string): Promise<string> => {
        const event = await fake.simulateEvent(type, first.intentRef, now);
        const rawBody = fake.eventBodyOf(event);
        const { headers } = fake.sign(rawBody, now);
        const enqueued: string[] = [];
        const ingested = await ingestWebhook(rawBody, headers, {
          provider: fake,
          livemode: false,
          transaction,
          now: () => now,
          enqueue: (inboxId) => {
            enqueued.push(inboxId);
            return Promise.resolve();
          },
        });
        expect(ingested.status).toBe(200);
        const process: ProcessDeps = {
          provider: fake,
          transaction,
          now: () => now,
          alert: () => undefined,
          lifecycle: {
            transaction,
            now: () => now,
            methodSources: () => Promise.resolve(METHODS_ON),
          },
        };
        const outcome = await processWebhook(enqueued[0] ?? "", process);
        return outcome.kind;
      };
      await deliver("payment_intent.succeeded");
      await deliver("payment_intent.succeeded");
      await deliver("payment_intent.processing");

      expect(await planStatus(subscriptionId)).toBe("active");
      expect(await eventTypes(subscriptionId)).toEqual([
        "subscription.paid",
        "delivery.materialised",
      ]);
      const rows = await deliveries(subscriptionId);
      expect(rows.map((row) => row.status)).toEqual([
        "materialised",
        "scheduled",
        "scheduled",
      ]);
      const [payment] = await scratch.sql<
        {
          status: string;
          amount_captured_minor: string;
          subscription_id: string;
        }[]
      >`SELECT status, amount_captured_minor, subscription_id FROM payment
        WHERE id = ${first.paymentId}`;
      expect(payment).toEqual({
        status: "captured",
        amount_captured_minor: String(3 * PER_DELIVERY),
        subscription_id: subscriptionId,
      });
    });

    // -----------------------------------------------------------------------------------------
    // AC-13, AC-14: each delivery is an order
    // -----------------------------------------------------------------------------------------

    it("AC-13: a delivery 7 days ahead in Warsaw (just after midnight, DST week) becomes one paid_unrouted order through order.captured; 8 days ahead it does not", async () => {
      // 2027-03-28 is the last Sunday of March: summer time. 22:30 UTC on 29 March is 00:30 on
      // 30 March in Warsaw, so 6 April is 7 days ahead there while UTC still says 8.
      const { subscriptionId } = await placePlan({
        firstDate: "2027-04-06",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-03-20T10:00:00.000Z"));
      const [first, second] = await deliveries(subscriptionId);
      expect(first?.scheduled_date).toBe("2027-04-06");

      const before = await materialise(
        first?.id ?? "",
        new Date("2027-03-29T21:30:00.000Z"),
      );
      expect(before).toEqual({ skipped: "not_due" });

      const result = await materialise(
        first?.id ?? "",
        new Date("2027-03-29T22:30:00.000Z"),
      );
      if (!("orderId" in result)) throw new Error(result.skipped);
      const later = await materialise(
        second?.id ?? "",
        new Date("2027-03-29T22:30:00.000Z"),
      );
      expect(later).toEqual({ skipped: "not_due" });

      const [order] = await scratch.sql<
        {
          status: string;
          funding: string;
          buyer_total_minor: string;
          buyer_currency_code: string;
          delivery_date: string;
          vat_breakdown: unknown;
          terms_version: string | null;
          product_id: string;
          tier_key: string;
          purchase_id: string;
        }[]
      >`SELECT o.status, o.funding, o.buyer_total_minor, o.buyer_currency_code,
               o.delivery_date::text AS delivery_date, o.vat_breakdown, o.terms_version,
               l.product_id, l.tier_key, o.purchase_id
        FROM "order" o JOIN order_line l ON l.order_id = o.id
        WHERE o.id = ${result.orderId}`;
      expect(order).toMatchObject({
        status: "paid_unrouted",
        funding: "subscription",
        buyer_total_minor: String(PER_DELIVERY),
        buyer_currency_code: "PLN",
        delivery_date: "2027-04-06",
        vat_breakdown: VAT,
        terms_version: null,
        product_id: productId,
        tier_key: TIER,
      });
      const events = await scratch.sql<
        {
          seq: number;
          type: string;
          actor: string;
          payload: Record<string, unknown>;
        }[]
      >`SELECT seq, type, actor, payload FROM order_event WHERE order_id = ${result.orderId}
        ORDER BY seq`;
      expect(events.map((event) => [event.seq, event.type])).toEqual([
        [1, "order.placed"],
        [2, "order.captured"],
      ]);
      expect(events[1]?.actor).toBe("system:subscription.materialise");
      expect(events[1]?.payload).toEqual({
        mode: "test",
        funding: "subscription",
        subscription_id: subscriptionId,
        delivery_id: first?.id,
      });
      const [payments] = await scratch.sql<{ n: string }[]>`
        SELECT count(*) AS n FROM payment WHERE purchase_id = ${order?.purchase_id ?? ""}`;
      expect(payments?.n).toBe("0");

      // AC-15's hand-off: the capture queues the order for routing exactly as a paid order's does.
      const targets = await scratch.sql<{ target: string }[]>`
        SELECT d.target FROM outbox_delivery d JOIN outbox o ON o.id = d.outbox_id
        JOIN order_event e ON e.id = o.event_id
        WHERE o.order_id = ${result.orderId} AND e.type = 'order.captured'
        ORDER BY d.target`;
      expect(targets.map((row) => row.target)).toContain("routing");
    });

    it("AC-14: two concurrent job runs over the same due deliveries create each order once; a payment for a plan order raises PAYMENT_FOR_PLAN_ORDER", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-05-10",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-04-20T10:00:00.000Z"));
      const now = new Date("2027-05-04T10:00:00.000Z");
      const [a, b] = await Promise.all([
        materialiseDue(now, { transaction, alert: () => undefined }),
        materialiseDue(now, { transaction, alert: () => undefined }),
      ]);
      const rows = await deliveries(subscriptionId);
      expect(rows.map((row) => row.status)).toEqual([
        "materialised",
        "scheduled",
        "scheduled",
      ]);
      const [orders] = await scratch.sql<{ n: string }[]>`
        SELECT count(*) AS n FROM "order" o JOIN subscription_delivery d ON d.order_id = o.id
        WHERE d.subscription_id = ${subscriptionId}`;
      expect(orders?.n).toBe("1");
      // Each run finished every due delivery it could lock; neither failed.
      expect(a.materialised + b.materialised).toBeGreaterThanOrEqual(1);

      const [order] = await scratch.sql<{ purchase_id: string }[]>`
        SELECT purchase_id FROM "order" WHERE id = ${rows[0]?.order_id ?? ""}`;
      const failure = await failureOf(
        scratch.sql`INSERT INTO payment (purchase_id, provider, status, amount_minor,
                                         currency_code, livemode)
                    VALUES (${order?.purchase_id ?? ""}, 'stripe', 'pending', ${PER_DELIVERY},
                            'PLN', false)`,
      );
      expect(failure).toMatch(/^PAYMENT_FOR_PLAN_ORDER/u);
    });

    it("AC-14: two job runs writing events on one plan at once take consecutive seqs; the second waits for the first instead of colliding", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-05-10",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-04-20T10:00:00.000Z"));
      const [first, second] = await deliveries(subscriptionId);
      const [last] = await scratch.sql<{ seq: number }[]>`
        SELECT max(seq) AS seq FROM subscription_event
        WHERE subscription_id = ${subscriptionId}`;
      const before = last?.seq ?? 0;
      const reschedule =
        (delivery: DeliveryRow | undefined) => (executor: OrderExecutor) =>
          appendEventWith(
            executor,
            subscriptionId,
            "delivery.rescheduled",
            MATERIALISE_ACTOR,
            {
              delivery_id: delivery?.id ?? "",
              from_date: delivery?.scheduled_date ?? "",
              to_date: delivery?.scheduled_date ?? "",
            },
          );

      // Run A appends and holds its transaction open; run B starts while A's row is uncommitted.
      let commitA = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        commitA = resolve;
      });
      let appendedA = (): void => undefined;
      const appended = new Promise<void>((resolve) => {
        appendedA = resolve;
      });
      const runA = transaction(async (executor) => {
        const seq = await reschedule(first)(executor);
        appendedA();
        await held;
        return seq;
      });
      await appended;
      const runB = transaction(reschedule(second));
      // B is blocked on a lock A holds before A commits (pg_stat_activity, not a timer).
      for (let tries = 0; tries < 200; tries += 1) {
        const [blocked] = await scratch.sql<{ n: string }[]>`
          SELECT count(*) AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`;
        if (blocked?.n !== "0") break;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      commitA();

      expect(await Promise.all([runA, runB])).toEqual([before + 1, before + 2]);
      const events = await scratch.sql<{ seq: number }[]>`
        SELECT seq FROM subscription_event
        WHERE subscription_id = ${subscriptionId} AND type = 'delivery.rescheduled'
        ORDER BY seq`;
      expect(events.map((row) => row.seq)).toEqual([before + 1, before + 2]);
    });

    // -----------------------------------------------------------------------------------------
    // AC-16: a date that stopped being standard
    // -----------------------------------------------------------------------------------------

    it("AC-16: a due delivery on a closed holiday moves forward to the next standard date, keeps its original date and appends delivery.rescheduled once", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-09-01",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-08-20T10:00:00.000Z"));
      const third = (await deliveries(subscriptionId))[2];
      // All Saints' Day, closed in Poland: as if the holiday had been added after purchase.
      await scratch.sql`UPDATE subscription_delivery
                        SET scheduled_date = '2027-11-01', original_date = '2027-11-01'
                        WHERE id = ${third?.id ?? ""}`;
      // Due on 1 November (7 days ahead in Warsaw): moved to 2 November, which is 8 days ahead,
      // so the order waits for the next run.
      const moving = await materialise(
        third?.id ?? "",
        new Date("2027-10-25T10:00:00.000Z"),
      );
      expect(moving).toEqual({ skipped: "not_due" });
      expect((await deliveries(subscriptionId))[2]).toMatchObject({
        scheduled_date: "2027-11-02",
        original_date: "2027-11-01",
        status: "scheduled",
      });
      const result = await materialise(
        third?.id ?? "",
        new Date("2027-10-26T10:00:00.000Z"),
      );
      if (!("orderId" in result)) throw new Error(result.skipped);
      const moved = (await deliveries(subscriptionId))[2];
      expect(moved).toMatchObject({
        scheduled_date: "2027-11-02",
        original_date: "2027-11-01",
        status: "materialised",
      });
      const [order] = await scratch.sql<{ delivery_date: string }[]>`
        SELECT delivery_date::text AS delivery_date FROM "order" WHERE id = ${result.orderId}`;
      expect(order?.delivery_date).toBe("2027-11-02");
      const rescheduled = await scratch.sql<
        { payload: Record<string, unknown> }[]
      >`
        SELECT payload FROM subscription_event
        WHERE subscription_id = ${subscriptionId} AND type = 'delivery.rescheduled'`;
      expect(rescheduled.map((row) => row.payload)).toEqual([
        {
          delivery_id: third?.id,
          from_date: "2027-11-01",
          to_date: "2027-11-02",
        },
      ]);
    });

    it("AC-16: a move that would land within 14 days of the next delivery is not made; the delivery stays and one alert is raised", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-09-01",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-08-20T10:00:00.000Z"));
      const [, second, third] = await deliveries(subscriptionId);
      await scratch.sql`UPDATE subscription_delivery SET scheduled_date = '2027-10-14'
                        WHERE id = ${third?.id ?? ""}`;
      // A Sunday, two weeks less one day before the next delivery: the next standard date
      // (Monday 4 October) would sit 10 days before it.
      await scratch.sql`UPDATE subscription_delivery SET scheduled_date = '2027-10-03'
                        WHERE id = ${second?.id ?? ""}`;
      const alerts: string[] = [];
      const result = await scratch.sql.begin((tx) =>
        materialiseOne(second?.id ?? "", new Date("2027-09-28T10:00:00.000Z"), {
          executor: runnerOf(tx),
          alert: (alert) => {
            alerts.push(alert);
          },
        }),
      );
      expect(result).toEqual({ skipped: "reschedule_refused" });
      expect(alerts).toEqual(["subscription.reschedule_refused"]);
      const after = (await deliveries(subscriptionId))[1];
      expect(after).toMatchObject({
        scheduled_date: "2027-10-03",
        status: "scheduled",
        order_id: null,
      });
      expect(await eventTypes(subscriptionId)).toEqual(["subscription.paid"]);
    });

    // -----------------------------------------------------------------------------------------
    // AC-17 to AC-19: cancelling and refunds
    // -----------------------------------------------------------------------------------------

    async function sixWithThreeMaterialised(): Promise<{
      subscriptionId: string;
      paymentId: string;
      fake: RecordingFake;
      rows: DeliveryRow[];
    }> {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-02-10",
        deliveries: 6,
      });
      const paid = await payPlan(
        subscriptionId,
        new Date("2027-01-20T10:00:00.000Z"),
      );
      const planned = await deliveries(subscriptionId);
      for (const delivery of planned.slice(0, 3)) {
        const result = await materialise(
          delivery.id,
          leadDayOf(delivery.scheduled_date),
        );
        if (!("orderId" in result)) throw new Error(result.skipped);
      }
      return {
        subscriptionId,
        ...paid,
        rows: await deliveries(subscriptionId),
      };
    }

    async function refundsOf(paymentId: string) {
      return (
        await scratch.sql<
          { id: string; order_id: string | null; amount_minor: string }[]
        >`SELECT id, order_id, amount_minor FROM refund WHERE payment_id = ${paymentId}
          ORDER BY created_at, id`
      ).map((row) => ({ ...row }));
    }

    it("AC-17: deliveries 1 and 2 delivered, 3 in P, 4 to 6 scheduled: the review lists 3 to 6; confirming refunds 4 to 6 once, cancels 3 with its own refund on the plan payment, and cancels the plan", async () => {
      const { subscriptionId, paymentId, fake, rows } =
        await sixWithThreeMaterialised();
      await walk(rows[0]?.order_id ?? "", "delivered");
      await walk(rows[1]?.order_id ?? "", "delivered");
      const deps = {
        transaction,
        refunds: { provider: fake, transaction, alert: () => undefined },
      };

      const review = (await cancelPlan(
        subscriptionId,
        BUYER,
        "review",
        deps,
      )) as CancelReview;
      expect(review.deliveries.map((delivery) => delivery.seq)).toEqual([
        3, 4, 5, 6,
      ]);
      expect(review.amountMinor).toBe(4 * PER_DELIVERY);
      expect(review.stillArriving).toEqual([]);

      const done = (await cancelPlan(
        subscriptionId,
        BUYER,
        "confirm",
        deps,
      )) as CancelResult;
      expect(done.refundedMinor).toBe(4 * PER_DELIVERY);
      expect(await planStatus(subscriptionId)).toBe("cancelled");

      // The materialised order in P is cancelled; its refund follows through the payments outbox.
      const [order3] = await scratch.sql<{ status: string }[]>`
        SELECT status FROM "order" WHERE id = ${rows[2]?.order_id ?? ""}`;
      expect(order3?.status).toMatch(/^cancelled/u);
      await refundCancelledOrder(rows[2]?.order_id ?? "", deps.refunds);
      await refundCancelledOrder(rows[2]?.order_id ?? "", deps.refunds);

      const refunds = await refundsOf(paymentId);
      expect(
        refunds.map((refund) => [refund.order_id, refund.amount_minor]),
      ).toEqual([
        [null, String(3 * PER_DELIVERY)],
        [rows[2]?.order_id, String(PER_DELIVERY)],
      ]);
      const after = await deliveries(subscriptionId);
      expect(after.map((row) => row.refund_id === null)).toEqual([
        true,
        true,
        false,
        false,
        false,
        false,
      ]);
      expect(new Set(after.slice(3).map((row) => row.refund_id))).toEqual(
        new Set([refunds[0]?.id]),
      );
      expect(after[2]?.refund_id).toBe(refunds[1]?.id);
      const [cancelled] = await scratch.sql<
        { payload: Record<string, unknown> }[]
      >`
        SELECT payload FROM subscription_event
        WHERE subscription_id = ${subscriptionId} AND type = 'subscription.cancelled'`;
      expect(cancelled?.payload).toEqual({
        deliveries_cancelled: 4,
        refunded_minor: 4 * PER_DELIVERY,
        currency_code: "PLN",
      });
    });

    it("AC-18: a delivery being prepared at cancel time is neither cancelled nor refunded and is listed as still arriving", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-03-10",
        deliveries: 3,
      });
      const { paymentId, fake } = await payPlan(
        subscriptionId,
        new Date("2027-02-20T10:00:00.000Z"),
      );
      const [first] = await deliveries(subscriptionId);
      const made = await materialise(
        first?.id ?? "",
        leadDayOf(first?.scheduled_date ?? ""),
      );
      if (!("orderId" in made)) throw new Error(made.skipped);
      await walk(made.orderId, "in_production");
      const deps = {
        transaction,
        refunds: { provider: fake, transaction, alert: () => undefined },
      };
      const review = (await cancelPlan(
        subscriptionId,
        BUYER,
        "review",
        deps,
      )) as CancelReview;
      expect(review.deliveries.map((delivery) => delivery.seq)).toEqual([2, 3]);
      expect(review.stillArriving).toEqual([1]);
      expect(review.amountMinor).toBe(2 * PER_DELIVERY);

      const done = (await cancelPlan(
        subscriptionId,
        BUYER,
        "confirm",
        deps,
      )) as CancelResult;
      expect(done.refundedMinor).toBe(2 * PER_DELIVERY);
      const [order] = await scratch.sql<{ status: string }[]>`
        SELECT status FROM "order" WHERE id = ${made.orderId}`;
      expect(order?.status).toBe("in_production");
      expect(
        (await refundsOf(paymentId)).map((refund) => [
          refund.order_id,
          refund.amount_minor,
        ]),
      ).toEqual([[null, String(2 * PER_DELIVERY)]]);
      expect((await deliveries(subscriptionId))[0]?.refund_id).toBeNull();
    });

    it("AC-19: one delivery cancelled twice is refunded once, a materialised one draws its own amount on the plan payment once, the plan stays active and refunds never pass the capture", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-03-10",
        deliveries: 3,
      });
      const { paymentId, fake } = await payPlan(
        subscriptionId,
        new Date("2027-02-20T10:00:00.000Z"),
      );
      const [, second, third] = await deliveries(subscriptionId);
      const deps = {
        transaction,
        refunds: { provider: fake, transaction, alert: () => undefined },
      };
      const admin = `admin:${randomUUID()}`;
      expect(await cancelDelivery(second?.id ?? "", admin, deps)).toBe(true);
      expect(await cancelDelivery(second?.id ?? "", admin, deps)).toBe(false);

      // The no-florist path: a materialised delivery's order is cancelled, and its refund (the
      // payments outbox's) runs twice.
      const made = await materialise(
        third?.id ?? "",
        leadDayOf(third?.scheduled_date ?? ""),
      );
      if (!("orderId" in made)) throw new Error(made.skipped);
      expect(await cancelDelivery(third?.id ?? "", admin, deps)).toBe(true);
      await refundCancelledOrder(made.orderId, deps.refunds);
      await refundCancelledOrder(made.orderId, deps.refunds);

      expect(await planStatus(subscriptionId)).toBe("active");
      const refunds = await refundsOf(paymentId);
      expect(
        refunds.map((refund) => [refund.order_id, refund.amount_minor]),
      ).toEqual([
        [null, String(PER_DELIVERY)],
        [made.orderId, String(PER_DELIVERY)],
      ]);
      const after = await deliveries(subscriptionId);
      expect(after.map((row) => row.refund_id)).toEqual([
        null,
        refunds[0]?.id,
        refunds[1]?.id,
      ]);
      const [payment] = await scratch.sql<
        { captured: string; refunded: string }[]
      >`SELECT amount_captured_minor AS captured, amount_refunded_minor AS refunded
        FROM payment WHERE id = ${paymentId}`;
      expect(Number(payment?.refunded)).toBeLessThanOrEqual(
        Number(payment?.captured),
      );
    });

    // -----------------------------------------------------------------------------------------
    // The plan's jobs: expire, complete
    // -----------------------------------------------------------------------------------------

    it("subscription.expire_unpaid: an unpaid plan past spec 013's window expires once its payment is closed; a payment the provider kept leaves it pending", async () => {
      const closedPlan = await placePlan({
        firstDate: "2027-03-10",
        deliveries: 3,
      });
      const keptPlan = await placePlan({
        firstDate: "2027-03-10",
        deliveries: 3,
      });
      const now = new Date("2027-01-01T03:00:00.000Z");
      const fake = newFake(now);
      const started = await startPayment(
        { kind: "subscription", subscriptionId: closedPlan.subscriptionId },
        lifecycleOf(fake, now),
      );
      if (started.kind !== "started") throw new Error(started.kind);
      expect(
        await closePlanPayment(closedPlan.subscriptionId, {
          provider: () => fake,
          transaction,
          now: () => now,
          alert: () => undefined,
        }),
      ).toBe("closed");
      expect(fake.calls.filter((call) => call.method === "cancel")).toEqual([
        {
          method: "cancel",
          ref: started.intentRef,
          key: `void:${started.paymentId}`,
        },
      ]);
      const [payment] = await scratch.sql<{ status: string }[]>`
        SELECT status FROM payment WHERE id = ${started.paymentId}`;
      expect(payment?.status).toBe("failed");

      const expired = await expireUnpaidPlans(
        (id) =>
          Promise.resolve(id === closedPlan.subscriptionId ? "closed" : "kept"),
        now,
        transaction,
      );
      expect(expired).toBe(1);
      expect(await planStatus(closedPlan.subscriptionId)).toBe("expired");
      expect(await planStatus(keptPlan.subscriptionId)).toBe("pending_payment");
    });

    it("subscription.complete: an active plan whose every order is delivered completes; one with a scheduled delivery does not", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-06-08",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-05-20T10:00:00.000Z"));
      const waiting = await placePlan({
        firstDate: "2027-06-08",
        deliveries: 3,
      });
      await payPlan(
        waiting.subscriptionId,
        new Date("2027-05-20T10:00:00.000Z"),
      );
      for (const delivery of await deliveries(subscriptionId)) {
        const made = await materialise(
          delivery.id,
          leadDayOf(delivery.scheduled_date),
        );
        if (!("orderId" in made)) throw new Error(made.skipped);
        await walk(made.orderId, "delivered");
      }
      await completePlans(transaction);
      expect(await planStatus(subscriptionId)).toBe("completed");
      expect(await planStatus(waiting.subscriptionId)).toBe("active");
    });

    // -----------------------------------------------------------------------------------------
    // AC-26: retention
    // -----------------------------------------------------------------------------------------

    async function sweepAt(now: Date): Promise<void> {
      await transaction((executor) =>
        runRetentionSweep(executor, { now, dryRun: false }),
      );
    }

    async function personal(subscriptionId: string) {
      const [row] = await scratch.sql<
        {
          recipient_snapshot: Record<string, unknown> | null;
          card: Record<string, unknown> | null;
          buyer_snapshot: Record<string, unknown>;
          redacted_at: Date | null;
        }[]
      >`SELECT recipient_snapshot, card, buyer_snapshot, redacted_at FROM subscription
        WHERE id = ${subscriptionId}`;
      return row;
    }

    it("AC-26: a completed and a cancelled plan keep their recipient and card until 90 days after the later of the last delivery and the cancellation; an expired plan its personal fields 7 days after expiry", async () => {
      const paidAs = (id: string) =>
        transaction((executor) =>
          transitionWith(executor, id, "subscription.paid", "system:test", {
            payment_id: randomUUID(),
          }),
        );
      const completed = await placePlan({
        firstDate: "2027-03-10",
        deliveries: 3,
      });
      await paidAs(completed.subscriptionId);
      await transaction((executor) =>
        transitionWith(
          executor,
          completed.subscriptionId,
          "subscription.completed",
          "system:test",
          {},
        ),
      );
      const last = (await deliveries(completed.subscriptionId))[2]
        ?.scheduled_date as string;

      const cancelled = await placePlan({
        firstDate: "2027-03-10",
        deliveries: 3,
      });
      await paidAs(cancelled.subscriptionId);
      await transaction((executor) =>
        transitionWith(
          executor,
          cancelled.subscriptionId,
          "subscription.cancelled",
          BUYER,
          { deliveries_cancelled: 3, refunded_minor: 0, currency_code: "PLN" },
        ),
      );
      await scratch.sql`UPDATE subscription_delivery
                        SET status = 'cancelled', cancelled_at = '2027-02-01T10:00:00Z'
                        WHERE subscription_id = ${cancelled.subscriptionId}`;
      await scratch.sql`UPDATE subscription SET cancelled_at = '2027-02-01T10:00:00Z'
                        WHERE id = ${cancelled.subscriptionId}`;

      const unpaid = await placePlan({
        firstDate: "2027-03-10",
        deliveries: 3,
      });
      await transaction((executor) =>
        transitionWith(
          executor,
          unpaid.subscriptionId,
          "subscription.expired",
          "system:test",
          {},
        ),
      );
      await scratch.sql`UPDATE subscription SET expired_at = '2027-02-01T10:00:00Z'
                        WHERE id = ${unpaid.subscriptionId}`;

      // The unpaid plan: 7 days after expiry, not one day earlier.
      await sweepAt(new Date("2027-02-07T10:00:00.000Z"));
      expect((await personal(unpaid.subscriptionId))?.redacted_at).toBeNull();
      await sweepAt(new Date("2027-02-09T10:00:00.000Z"));
      const unpaidAfter = await personal(unpaid.subscriptionId);
      expect(unpaidAfter?.buyer_snapshot).toEqual({
        name: "T. B.",
        countryIso2: "GB",
        redacted: true,
        redacted_at: "2027-02-09T10:00:00.000Z",
      });
      expect(unpaidAfter?.card).toBeNull();

      // The cancelled plan: 90 days after 1 February, its only moment.
      await sweepAt(new Date("2027-05-01T10:00:00.000Z"));
      expect((await personal(cancelled.subscriptionId))?.card).toEqual({
        cardMessage: "Thinking of you",
        signAs: "Ania",
      });
      await sweepAt(new Date("2027-05-03T10:00:00.000Z"));
      const cancelledAfter = await personal(cancelled.subscriptionId);
      expect(cancelledAfter?.card).toBeNull();
      expect(cancelledAfter?.recipient_snapshot).toEqual({
        city: "Gdańsk",
        fullName: "T. R.",
        redacted: true,
        redacted_at: "2027-05-03T10:00:00.000Z",
      });
      expect(cancelledAfter?.buyer_snapshot).toEqual({
        name: "Test Buyer",
        email: "buyer@example.test",
        countryIso2: "GB",
      });

      // The completed plan: 90 days after its last delivery date.
      await sweepAt(new Date(`${addDays(last, 89)}T12:00:00.000Z`));
      expect(
        (await personal(completed.subscriptionId))?.redacted_at,
      ).toBeNull();
      await sweepAt(new Date(`${addDays(last, 91)}T12:00:00.000Z`));
      const completedAfter = await personal(completed.subscriptionId);
      expect(completedAfter?.card).toBeNull();
      expect(completedAfter?.recipient_snapshot).toEqual({
        city: "Gdańsk",
        fullName: "T. R.",
        redacted: true,
        redacted_at: `${addDays(last, 91)}T12:00:00.000Z`,
      });
    });

    // -----------------------------------------------------------------------------------------
    // TASK-483: AC-21 the plan link and status view, AC-20 the public cancel
    // -----------------------------------------------------------------------------------------

    const SECRET = "plan-link-test-secret-0123456789abcdef";
    /** A link's token, signed at `now`. */
    async function tokenOf(subscriptionId: string): Promise<string> {
      const link = await transaction((executor) =>
        planLinkFor(subscriptionId, "en-gb", {
          executor,
          secret: SECRET,
          origin: "https://example.test",
        }),
      );
      return link.split("/en-gb/plan/")[1] ?? "";
    }

    function resolveAt(token: string, now: Date) {
      return transaction((executor) =>
        resolvePlanToken(token, { executor, secret: SECRET, now: () => now }),
      );
    }

    it("AC-21: a valid plan link opens its plan; a bad MAC, a stale version and a link past its end answer the one failure", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-05-10",
        deliveries: 3,
      });
      const token = await tokenOf(subscriptionId);
      const inPlan = new Date("2027-06-01T10:00:00.000Z");
      expect(await resolveAt(token, inPlan)).toEqual({
        ok: true,
        subscriptionId,
      });

      const tampered = `${token.slice(0, -2)}${token.endsWith("AA") ? "BB" : "AA"}`;
      expect(await resolveAt(tampered, inPlan)).toBe(PLAN_TOKEN_FAILURE);

      const [last] = await scratch.sql<{ last: string }[]>`
        SELECT max(scheduled_date)::text AS last FROM subscription_delivery
        WHERE subscription_id = ${subscriptionId}`;
      const lastDate = last?.last ?? "";
      // Warsaw is UTC+2 in summer: the 91st day after the last date starts at 22:00 UTC the day before.
      const end = new Date(`${addDays(lastDate, 91)}T00:00:00+02:00`);
      expect(await resolveAt(token, new Date(end.getTime() - 60_000))).toEqual({
        ok: true,
        subscriptionId,
      });
      expect(await resolveAt(token, end)).toBe(PLAN_TOKEN_FAILURE);

      await scratch.sql`
        UPDATE subscription SET token_version = token_version + 1 WHERE id = ${subscriptionId}`;
      expect(await resolveAt(token, inPlan)).toBe(PLAN_TOKEN_FAILURE);
    });

    it("AC-21: the status view carries the reference, the paid amount and every delivery, and no recipient name, street, phone or card message", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-05-12",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-05-01T10:00:00.000Z"));
      const view = await transaction((executor) =>
        planStatusView(subscriptionId, { executor }),
      );
      expect(view?.reference).toBe(planReference(subscriptionId));
      expect(view?.status).toBe("active");
      expect(view?.paid).toEqual({
        amountMinor: 3 * PER_DELIVERY,
        currency: "PLN",
      });
      expect(view?.city).toBe("Gdańsk");
      expect(view?.deliveries.map((delivery) => delivery.state)).toEqual([
        "scheduled",
        "scheduled",
        "scheduled",
      ]);
      const text = JSON.stringify(view);
      for (const secret of [
        "Test Recipient",
        "Testowa 1",
        "+48500000000",
        "Thinking of you",
        "Ania",
      ]) {
        expect(text).not.toContain(secret);
      }
    });

    it("AC-20: the public cancel cancels on a matching reference and email, and changes nothing on any other pair", async () => {
      const now = new Date("2027-05-01T10:00:00.000Z");
      const { subscriptionId } = await placePlan({
        firstDate: "2027-05-20",
        deliveries: 3,
      });
      const { fake } = await payPlan(subscriptionId, now);
      const deps = {
        cancel: {
          transaction,
          refunds: { provider: fake, transaction, alert: () => undefined },
        },
      };
      const reference = planReference(subscriptionId);

      const cancelBy = (input: { reference: string; email: string }) =>
        transaction((executor) =>
          cancelByReference(input, { ...deps, executor }),
        );
      expect(
        await cancelBy({ reference, email: "someone-else@example.test" }),
      ).toBe("silent");
      expect(
        await cancelBy({
          reference: "FP-0000-0000",
          email: "buyer@example.test",
        }),
      ).toBe("silent");
      expect(await planStatus(subscriptionId)).toBe("active");

      expect(
        await cancelBy({
          reference: ` ${reference.toLowerCase()} `,
          email: "Buyer@Example.test",
        }),
      ).toBe("cancelled");
      expect(await planStatus(subscriptionId)).toBe("cancelled");
      expect(await cancelBy({ reference, email: "buyer@example.test" })).toBe(
        "silent",
      );
    });

    it("AC-22: the lookup with a plan reference and the buyer's email sends the plan link once; an unknown pair sends nothing", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-05-24",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-05-01T10:00:00.000Z"));
      const sent: PlanLinkMail[] = [];
      const lookup = (input: { reference: string; email: string }) =>
        transaction((executor) =>
          lookupPlan(input, "en-gb", {
            executor,
            secret: SECRET,
            origin: "https://example.test",
            now: () => new Date("2027-05-02T10:00:00.000Z"),
            claim: () => Promise.resolve(true),
            send: (mail) => {
              sent.push(mail);
              return Promise.resolve();
            },
          }),
        );
      const reference = planReference(subscriptionId);

      expect(await lookup({ reference, email: "stranger@example.test" })).toBe(
        "silent",
      );
      expect(sent).toEqual([]);

      expect(await lookup({ reference, email: "buyer@example.test" })).toBe(
        "sent",
      );
      expect(sent).toHaveLength(1);
      expect(sent[0]?.to).toBe("buyer@example.test");
      expect(sent[0]?.reference).toBe(reference);
      const token = sent[0]?.link.split("/en-gb/plan/")[1] ?? "";
      expect(
        await resolveAt(token, new Date("2027-05-02T10:00:00.000Z")),
      ).toEqual({ ok: true, subscriptionId });
    });

    // -----------------------------------------------------------------------------------------
    // AC-27: the rollback guard
    // -----------------------------------------------------------------------------------------

    it("AC-27: with a live plan present the down file raises SUBSCRIPTION_ROLLBACK_LIVE and changes nothing", async () => {
      await placePlan({ firstDate: "2027-03-10", deliveries: 3, mode: "live" });
      const down = readFileSync(
        resolve(
          import.meta.dirname,
          "../../db/migrations/0052_subscriptions.down.sql",
        ),
        "utf8",
      );
      const failure = await failureOf(
        scratch.sql.begin((tx) => tx.unsafe(down)),
      );
      expect(failure).toMatch(/^SUBSCRIPTION_ROLLBACK_LIVE/u);
      const [found] = await scratch.sql<
        { plans: string; funding: string | null }[]
      >`
        SELECT (SELECT count(*) FROM subscription) AS plans,
               (SELECT column_name FROM information_schema.columns
                 WHERE table_name = 'order' AND column_name = 'funding') AS funding`;
      expect(Number(found?.plans)).toBeGreaterThan(0);
      expect(found?.funding).toBe("funding");
    });

    // -----------------------------------------------------------------------------------------
    // AC-24: the plan admin (TASK-483)
    // -----------------------------------------------------------------------------------------

    const ADMIN_ID = randomUUID();
    const ADMIN = { userId: ADMIN_ID, requestId: "it-plan-admin" };

    /** `withAdminContext` on the scratch server: audit action, admin role, RLS on. */
    const adminTransaction: AdminPlanTransaction = (actor, action, fn) =>
      scratch.sql.begin(async (tx) => {
        await tx`SELECT set_config('app.audit_action', ${action}, true)`;
        await asApp(tx, { role: "admin", userId: actor.userId });
        return fn(runnerOf(tx));
      }) as never;

    async function adminUser(): Promise<void> {
      await scratch.sql`
        INSERT INTO users (id, email) VALUES (${ADMIN_ID}, 'plans-admin@example.test')
        ON CONFLICT (id) DO NOTHING`;
    }

    /** After the summer-time change: 00:30 on 31 March 2027 in Warsaw is 22:30 UTC the day before. */
    const SUMMER_NIGHT = new Date("2027-03-30T22:30:00.000Z");

    it("AC-24: the list is newest first with the plan columns and no buyer or recipient contact data; filters narrow it", async () => {
      const older = await placePlan({ firstDate: "2027-05-10", deliveries: 3 });
      const newer = await placePlan({ firstDate: "2027-05-11", deliveries: 6 });
      await payPlan(newer.subscriptionId, new Date("2027-04-01T10:00:00.000Z"));
      const page = await adminTransaction(
        ADMIN,
        "subscription.list",
        (executor) => listSubscriptionsForAdmin(executor, { page: 1 }),
      );
      const ids = page.items.map((item) => item.id);
      expect(ids.indexOf(newer.subscriptionId)).toBeLessThan(
        ids.indexOf(older.subscriptionId),
      );
      const row = page.items.find((item) => item.id === newer.subscriptionId);
      expect(row).toMatchObject({
        reference: planReference(newer.subscriptionId),
        status: "active",
        mode: "test",
        countryIso: "PL",
        city: "Gdańsk",
        sku: "PLAN-SEASONAL",
        tierKey: TIER,
        delivered: 0,
        deliveries: 6,
        nextDate: "2027-05-11",
        totalMinor: 6 * PER_DELIVERY,
        currency: "PLN",
      });
      const listed = JSON.stringify(page.items);
      for (const personal of [
        "Test Buyer",
        "buyer@example.test",
        "Test Recipient",
        "+48500000000",
        "Testowa 1",
        "Thinking of you",
      ]) {
        expect(listed).not.toContain(personal);
      }
      const pending = await adminTransaction(
        ADMIN,
        "subscription.list",
        (executor) =>
          listSubscriptionsForAdmin(executor, {
            page: 1,
            status: "pending_payment",
          }),
      );
      expect(pending.items.map((item) => item.status)).not.toContain("active");
      expect(pending.items.map((item) => item.id)).toContain(
        older.subscriptionId,
      );
      const later = await adminTransaction(
        ADMIN,
        "subscription.list",
        (executor) =>
          listSubscriptionsForAdmin(executor, {
            page: 1,
            nextFrom: "2027-05-11",
          }),
      );
      expect(later.items.map((item) => item.id)).toContain(
        newer.subscriptionId,
      );
      expect(later.items.map((item) => item.id)).not.toContain(
        older.subscriptionId,
      );
    });

    it("AC-24: opening the detail writes one subscription.viewed row; the detail reads the schedule, payment and events", async () => {
      await adminUser();
      const { subscriptionId } = await placePlan({
        firstDate: "2027-05-12",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-04-01T10:00:00.000Z"));
      const detail = await adminTransaction(
        ADMIN,
        "subscription.read",
        (executor) => adminSubscriptionDetail(executor, subscriptionId),
      );
      expect(detail?.schedule.map((row) => row.seq)).toEqual([1, 2, 3]);
      expect(detail?.payment?.capturedMinor).toBe(3 * PER_DELIVERY);
      expect(detail?.events.map((event) => event.type)).toEqual([
        "subscription.paid",
      ]);
      await logAdminRead(
        ADMIN,
        "subscription",
        subscriptionId,
        (context, fn) =>
          scratch.sql.begin(async (tx) => {
            await tx`SELECT set_config('app.audit_action', ${context.action}, true)`;
            await asApp(tx, { role: "admin", userId: ADMIN_ID });
            return fn(runnerOf(tx) as never);
          }) as never,
      );
      const viewed = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM audit_log
        WHERE action = 'subscription.viewed' AND entity_table = 'subscription'
          AND entity_id = ${subscriptionId}`;
      expect(viewed).toEqual([{ n: 1 }]);
    });

    it("AC-24: a move takes only a standard date strictly between its neighbours and at least the lead from today in Warsaw, writes one audited change and one delivery.rescheduled", async () => {
      await adminUser();
      const { subscriptionId } = await placePlan({
        firstDate: "2027-04-12",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-03-20T10:00:00.000Z"));
      const [first, second] = await deliveries(subscriptionId);
      const move = (deliveryId: string, date: string) =>
        adminMoveDelivery(
          ADMIN,
          { deliveryId, date },
          { transaction: adminTransaction, now: () => SUMMER_NIGHT },
        );
      // Today in Warsaw is 31 March (UTC still says 30 March): the lead ends on 7 April.
      expect(await move(first?.id ?? "", "2027-04-06")).toMatchObject({
        ok: false,
        code: "within_lead",
        bounds: { earliest: "2027-04-07", after: null },
      });
      expect(
        await move(first?.id ?? "", second?.scheduled_date ?? ""),
      ).toMatchObject({
        ok: false,
        code: "outside_neighbours",
      });
      expect(
        await move(second?.id ?? "", first?.scheduled_date ?? ""),
      ).toMatchObject({
        ok: false,
        code: "outside_neighbours",
      });
      expect(await move(first?.id ?? "", "2027-04-11")).toMatchObject({
        ok: false,
        code: "not_standard",
      });
      expect(await move(first?.id ?? "", "2027-04-07")).toEqual({
        ok: true,
        subscriptionId,
        from: "2027-04-12",
        to: "2027-04-07",
      });
      // A second click with the same date changes nothing.
      expect(await move(first?.id ?? "", "2027-04-07")).toMatchObject({
        ok: false,
        code: "same_date",
      });
      const [moved] = await deliveries(subscriptionId);
      expect(moved).toMatchObject({
        scheduled_date: "2027-04-07",
        original_date: "2027-04-12",
        status: "scheduled",
      });
      const events = await scratch.sql<{ type: string; actor: string }[]>`
        SELECT type, actor FROM subscription_event
        WHERE subscription_id = ${subscriptionId} AND type = 'delivery.rescheduled'`;
      expect(events).toEqual([
        { type: "delivery.rescheduled", actor: `admin:${ADMIN_ID}` },
      ]);
      const audit = await scratch.sql<
        { action: string; after: Record<string, unknown> }[]
      >`
        SELECT action, after FROM audit_log
        WHERE entity_table = 'subscription_delivery' AND entity_id = ${first?.id ?? ""}`;
      expect(audit).toEqual([
        {
          action: "subscription.delivery_moved",
          after: { scheduled_date: "2027-04-07" },
        },
      ]);
    });

    it("AC-24: an admin cancels one delivery (the last one too) and the plan stays active; cancelling the plan twice refunds once and the second is refused", async () => {
      await adminUser();
      const { subscriptionId, paymentId, fake } = await (async () => {
        const placed = await placePlan({
          firstDate: "2027-06-14",
          deliveries: 3,
        });
        return {
          ...placed,
          ...(await payPlan(
            placed.subscriptionId,
            new Date("2027-05-01T10:00:00.000Z"),
          )),
        };
      })();
      const refunds = { provider: fake, transaction, alert: () => undefined };
      const commands = { transaction: adminTransaction };
      const rows = await deliveries(subscriptionId);
      expect(
        await adminCancelDelivery(ADMIN, rows[2]?.id ?? "", refunds, commands),
      ).toBe("cancelled");
      expect(await planStatus(subscriptionId)).toBe("active");
      const [last] = await scratch.sql<
        { status: string; refund_id: string | null }[]
      >`
        SELECT status, refund_id FROM subscription_delivery WHERE id = ${rows[2]?.id ?? ""}`;
      expect(last?.status).toBe("cancelled");
      expect(last?.refund_id).not.toBeNull();

      const notified: number[] = [];
      const notify = (_: string, cancelled: { refundedMinor: number }) => {
        notified.push(cancelled.refundedMinor);
        return Promise.resolve();
      };
      expect(
        await adminCancelPlan(ADMIN, subscriptionId, refunds, notify, commands),
      ).toBe("cancelled");
      expect(
        await adminCancelPlan(ADMIN, subscriptionId, refunds, notify, commands),
      ).toBe("plan_not_active");
      expect(notified).toEqual([2 * PER_DELIVERY]);
      expect(await planStatus(subscriptionId)).toBe("cancelled");
      const [money] = await scratch.sql<
        { refunded: string; refunds: string }[]
      >`
        SELECT (SELECT coalesce(sum(amount_minor), 0) FROM refund WHERE payment_id = ${paymentId})
                 AS refunded,
               (SELECT count(*) FROM refund WHERE payment_id = ${paymentId}) AS refunds`;
      expect(money).toEqual({
        refunded: String(3 * PER_DELIVERY),
        refunds: "2",
      });
      const [cancelled] = await scratch.sql<{ actor: string }[]>`
        SELECT actor FROM subscription_event
        WHERE subscription_id = ${subscriptionId} AND type = 'subscription.cancelled'`;
      expect(cancelled?.actor).toBe(`admin:${ADMIN_ID}`);
      // The plan's own audit row masks the snapshots: no name, address or card in the log.
      const audit = await scratch.sql<
        { action: string; before: unknown; after: unknown }[]
      >`
        SELECT action, before, after FROM audit_log
        WHERE entity_table = 'subscription' AND entity_id = ${subscriptionId}`;
      expect(audit.map((entry) => entry.action)).toEqual([
        "subscription.cancelled",
      ]);
      // 0058's mask: a plan row in the log never carries its snapshots, card or token.
      const [masked] = await scratch.sql<{ row: Record<string, unknown> }[]>`
        SELECT public.audit_mask('subscription', jsonb_build_object(
          'buyer_snapshot', 'Test Buyer', 'recipient_snapshot', 'Test Recipient',
          'card', 'Thinking of you', 'public_token', 'secret', 'status', 'active')) AS row`;
      expect(masked?.row).toEqual({
        buyer_snapshot: "[masked]",
        recipient_snapshot: "[masked]",
        card: "[masked]",
        public_token: "[masked]",
        status: "active",
      });
      expect(JSON.stringify(audit)).not.toMatch(
        /Test Buyer|Test Recipient|Thinking of you/u,
      );
    });

    // -----------------------------------------------------------------------------------------
    // AC-23: S1 and S2 after their events committed (TASK-483)
    // -----------------------------------------------------------------------------------------

    function recordingMailer(): { mailer: Mailer; sent: MailMessage[] } {
      const sent: MailMessage[] = [];
      return {
        sent,
        mailer: {
          send(message) {
            sent.push(message);
            return Promise.resolve({ providerRef: `rec-${randomUUID()}` });
          },
        },
      };
    }

    const emailDeps = (mailer: Mailer) => ({
      transaction,
      mailer: () => mailer,
      provider: () => "capture" as const,
      sendTestPlans: true,
      origin: "https://flowers.example.test",
      termsPdf: () => ({
        filename: "terms-2026-10.pdf",
        url: "https://flowers.example.test/terms-2026-10.pdf",
      }),
    });

    it("AC-23: S1 goes once after subscription.paid commits, with every date and the terms PDF; S2 once per move; a re-run sends nothing", async () => {
      await adminUser();
      const { subscriptionId } = await placePlan({
        firstDate: "2027-04-12",
        deliveries: 3,
        mode: "live",
      });
      await payPlan(subscriptionId, new Date("2027-03-20T10:00:00.000Z"));
      const reference = planReference(subscriptionId);
      const mine = (sent: readonly MailMessage[]) =>
        sent.filter((message) => message.subject.includes(reference));

      const first = recordingMailer();
      await sendDuePlanEmails(emailDeps(first.mailer));
      const [confirmed] = mine(first.sent);
      expect(mine(first.sent)).toHaveLength(1);
      expect(confirmed?.tag).toBe("plan_confirmed");
      expect(confirmed?.to).toBe("buyer@example.test");
      expect(confirmed?.text).toContain("Thank you, Test.");
      expect(confirmed?.text).toContain(
        "Monthly flowers arrive in Gdańsk from",
      );
      const dates = (await deliveries(subscriptionId)).map(
        (row) => row.scheduled_date,
      );
      for (const date of dates) {
        const shown = new Intl.DateTimeFormat("en", {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        }).formatToParts(new Date(`${date}T12:00:00Z`));
        expect(confirmed?.text).toContain(
          shown.find((part) => part.type === "month")?.value ?? "?",
        );
      }
      expect(confirmed?.attachments?.map((file) => file.filename)).toEqual([
        "terms-2026-10.pdf",
      ]);
      expect(confirmed?.text).not.toMatch(/refund/iu);

      const again = recordingMailer();
      await sendDuePlanEmails(emailDeps(again.mailer));
      expect(mine(again.sent)).toEqual([]);

      const [delivery] = await deliveries(subscriptionId);
      const moved = await adminMoveDelivery(
        ADMIN,
        { deliveryId: delivery?.id ?? "", date: "2027-04-07" },
        { transaction: adminTransaction, now: () => SUMMER_NIGHT },
      );
      expect(moved.ok).toBe(true);
      const third = recordingMailer();
      await sendDuePlanEmails(emailDeps(third.mailer));
      expect(mine(third.sent).map((message) => message.tag)).toEqual([
        "plan_moved",
      ]);
      expect(mine(third.sent)[0]?.text).toContain(
        "Your April delivery now arrives on Wednesday, 7 April, as agreed.",
      );
      expect(mine(third.sent)[0]?.text).not.toMatch(/refund/iu);
      const fourth = recordingMailer();
      await sendDuePlanEmails(emailDeps(fourth.mailer));
      expect(mine(fourth.sent)).toEqual([]);

      const ledger = await scratch.sql<
        { template_key: string; status: string }[]
      >`
        SELECT n.template_key, n.status FROM notification_delivery n
        JOIN subscription_event e ON n.source_key = 'subscription_event:' || e.id::text
        WHERE e.subscription_id = ${subscriptionId} ORDER BY n.created_at`;
      expect(ledger).toEqual([
        { template_key: "plan-confirmed", status: "sent" },
        { template_key: "plan-delivery-moved", status: "sent" },
      ]);
    });

    it("AC-23: two sweeps at once (a double tick) send S1 once", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-04-14",
        deliveries: 3,
      });
      await payPlan(subscriptionId, new Date("2027-03-20T10:00:00.000Z"));
      const reference = planReference(subscriptionId);
      const left = recordingMailer();
      const right = recordingMailer();
      await Promise.all([
        sendDuePlanEmails(emailDeps(left.mailer)),
        sendDuePlanEmails(emailDeps(right.mailer)),
      ]);
      const sent = [...left.sent, ...right.sent].filter((message) =>
        message.subject.includes(reference),
      );
      expect(sent.map((message) => message.tag)).toEqual(["plan_confirmed"]);
    });

    it("AC-23: a live plan whose terms PDF is not configured gets no S1 and no ledger row; it goes once the PDF exists", async () => {
      const { subscriptionId } = await placePlan({
        firstDate: "2027-04-13",
        deliveries: 3,
        mode: "live",
      });
      await payPlan(subscriptionId, new Date("2027-03-20T10:00:00.000Z"));
      const reference = planReference(subscriptionId);
      const none = recordingMailer();
      const counts = await sendDuePlanEmails({
        ...emailDeps(none.mailer),
        termsPdf: () => null,
      });
      expect(counts.failed).toBeGreaterThan(0);
      expect(
        none.sent.filter((message) => message.subject.includes(reference)),
      ).toEqual([]);
      const rows = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM notification_delivery n
        JOIN subscription_event e ON n.source_key = 'subscription_event:' || e.id::text
        WHERE e.subscription_id = ${subscriptionId}`;
      expect(rows).toEqual([{ n: 0 }]);
      const later = recordingMailer();
      await sendDuePlanEmails(emailDeps(later.mailer));
      expect(
        later.sent.filter((message) => message.subject.includes(reference)),
      ).toHaveLength(1);
    });
  },
);

export {};
