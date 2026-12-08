/**
 * Spec 014 (TASK-501): the processor is chosen per destination by the two flags and bound to the
 * payment row; every later call goes to the processor named on the row; a flip mid-payment moves
 * a placed purchase only once the old intent is cancelled; Airwallex webhooks, replay, refunds,
 * the ledger check and the per-processor silence monitor. Two fakes stand in for the processors
 * (the Airwallex one answers to the name `airwallex`); the webhook route runs the real Airwallex
 * adapter's HMAC verification. AC-2, AC-3, AC-4, AC-12, AC-13, AC-14, AC-15, AC-16, AC-18, AC-19.
 */
import { randomUUID } from "node:crypto";

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { PAYMENT_METHODS } from "@/config/payment-methods";
import type { OrderExecutor } from "@/modules/orders";
import { createAirwallexProvider } from "@/modules/payments/airwallex/adapter";
import { airwallexPaymentStep } from "@/modules/payments/airwallex/steps";
import { airwallexSignature } from "@/modules/payments/airwallex/webhook";
import { FakePaymentProvider } from "@/modules/payments/fake";
import {
  type LifecycleDeps,
  type PaymentTransaction,
  startPayment,
  sweepPayments,
  syncFromProvider,
} from "@/modules/payments/lifecycle";
import { runLedgerCheck } from "@/modules/payments/ledger";
import type { MethodSources } from "@/modules/payments/methods";
import { runPaymentsMonitor } from "@/modules/payments/monitor";
import { stripePaymentStep } from "@/modules/payments/pay-step";
import {
  type ProviderName,
  registerProvider,
  setAirwallexStep,
} from "@/modules/payments/processor";
import {
  type PaymentProvider,
  providerFailure,
} from "@/modules/payments/provider";
import { refund } from "@/modules/payments/refunds";
import { routedPaymentStep } from "@/modules/payments/routed-step";
import {
  ingestAirwallexWebhook,
  ingestWebhook,
  processWebhook,
  replayWebhooks,
} from "@/modules/payments/webhooks";

import { insertPlacedOrder, walkOrderTo } from "../fixtures/order-state.ts";
import { base, country, customer, recipient } from "./support/rows.ts";
import {
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

/** The two flags, as `processorFor` reads them (spec 012's reader, mocked: no database read). */
const flags = vi.hoisted(() => ({
  airwallex: false,
  fallback: new Set<string>(),
}));
vi.mock("@/lib/flags", () => ({
  isEnabled: (key: string, scope?: { kind: string; ref: string }) =>
    Promise.resolve(
      key === "payments.airwallex"
        ? flags.airwallex
        : key === "payments.fallback"
          ? scope !== undefined && flags.fallback.has(scope.ref)
          : false,
    ),
}));

const server = await probeLocalServer();

const T0 = new Date("2026-11-20T10:00:00.000Z");
const ADMIN = `admin:${randomUUID()}`;
const SECRET = "whsec_test_airwallex";

const METHODS_ON: MethodSources = {
  enabledFlags: new Set([
    "payments.method.card",
    "payments.method.apple_pay",
    "payments.method.google_pay",
  ]),
  registry: PAYMENT_METHODS.map((method) => ({
    ...method,
    available: method.id !== "blik",
    ...(method.id === "blik" ? {} : { processor: "stripe" as const }),
  })),
};

let fakes = 0;
function newFake(): FakePaymentProvider {
  fakes += 1;
  return new FakePaymentProvider({
    now: () => T0,
    namespace: `fb${String(fakes)}`,
  });
}

/** `fake` answering to `name` (the payment row's `provider`), every method its own. */
function as(name: "airwallex", fake: FakePaymentProvider): PaymentProvider {
  return new Proxy(fake, {
    get(target, key) {
      if (key === "name") return name;
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/** `fake` with `method` answering `failure` (a 5xx, a refused cancel). */
function failing(
  fake: PaymentProvider,
  method: keyof PaymentProvider,
  failure: "unavailable" | "state_conflict",
): PaymentProvider {
  return new Proxy(fake, {
    get(target, key) {
      if (key === method) {
        return () => Promise.resolve(providerFailure(failure));
      }
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe.skipIf(server.url === undefined)(
  `spec 014 processor choice and binding${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "fallback");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    afterEach(() => {
      flags.airwallex = false;
      flags.fallback.clear();
      setAirwallexStep("test", null);
      registerProvider("airwallex", null);
      registerProvider("stripe", null);
    });

    const transaction: PaymentTransaction = <T>(
      fn: (executor: OrderExecutor) => Promise<T>,
    ) => scratch.sql.begin((tx) => fn(runnerOf(tx))) as Promise<T>;

    /** Lifecycle deps whose new payments go to `provider`, existing ones to `pair`'s fakes. */
    function deps(
      provider: PaymentProvider,
      pair?: { stripe: PaymentProvider; airwallex: PaymentProvider },
    ): LifecycleDeps {
      return {
        provider,
        ...(pair === undefined
          ? {}
          : {
              providers: (name: ProviderName) =>
                pair[name === "airwallex" ? "airwallex" : "stripe"],
            }),
        transaction,
        now: () => T0,
        alert: () => undefined,
        methodSources: () => Promise.resolve(METHODS_ON),
      };
    }

    /** A committed `test` purchase to `destination` with every order `placed`. */
    async function placed(
      destination = "PL",
      totals: readonly number[] = [18_900],
    ): Promise<{ purchaseId: string; orderIds: string[] }> {
      return scratch.sql.begin(async (tx) => {
        await base(tx);
        const customerId = await customer(tx);
        const recipientId = await recipient(tx, customerId);
        const total = totals.reduce((a, b) => a + b, 0);
        const [row] = await tx<{ id: string }[]>`
          INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
          VALUES ('test', 'PLN', ${total}, 'en', ${customerId}) RETURNING id`;
        const purchaseId = row?.id ?? "";
        const countryId = await country(tx, destination);
        const orderIds: string[] = [];
        for (const totalMinor of totals) {
          const orderId = await insertPlacedOrder(tx, {
            customerId,
            recipientId,
            countryId,
            mode: "test",
            totalMinor,
            purchaseId,
          });
          await tx`UPDATE "order"
                   SET buyer_snapshot = '{"name": "Test Buyer", "countryIso2": "GB"}'::jsonb
                   WHERE id = ${orderId}`;
          orderIds.push(orderId);
        }
        return { purchaseId, orderIds };
      });
    }

    async function payments(purchaseId: string) {
      return scratch.sql<
        {
          id: string;
          provider: string;
          status: string;
          provider_ref: string | null;
        }[]
      >`SELECT id, provider, status, provider_ref FROM payment
        WHERE purchase_id = ${purchaseId} ORDER BY created_at, id`;
    }

    async function orderStatuses(purchaseId: string): Promise<string[]> {
      const rows = await scratch.sql<{ status: string }[]>`
        SELECT status FROM "order" WHERE purchase_id = ${purchaseId} ORDER BY id`;
      return rows.map((row) => row.status);
    }

    const writes = (fake: FakePaymentProvider) =>
      fake.calls.filter((call) =>
        ["createIntent", "cancel", "capture", "refund"].includes(call.method),
      );

    /** The routed `test` step over one Stripe fake and one Airwallex fake. */
    function routed(stripe: PaymentProvider, airwallex: PaymentProvider) {
      const pair = { stripe, airwallex };
      const lifecycle = {
        transaction,
        now: () => T0,
        alert: () => undefined,
        providers: (name: ProviderName) =>
          pair[name === "airwallex" ? "airwallex" : "stripe"],
      };
      setAirwallexStep(
        "test",
        airwallexPaymentStep("test", {
          provider: () => airwallex,
          methodSources: () => Promise.resolve(METHODS_ON),
          lifecycle,
          prePay: () => Promise.resolve({ ok: true }),
        }),
      );
      return routedPaymentStep(
        "test",
        stripePaymentStep("test", {
          provider: () => stripe,
          publishableKey: "pk_test_fallback",
          methodSources: () => Promise.resolve(METHODS_ON),
          lifecycle,
          prePay: () => Promise.resolve({ ok: true }),
        }),
        { transaction },
      );
    }

    // ---------------------------------------------------------------------------------------
    // AC-2, AC-4: the choice, ProcessorChanged and the placed-order switch
    // ---------------------------------------------------------------------------------------

    it("AC-2: with the fallback off, 100 checkouts against a failing Stripe create no Airwallex intent or row and change no flag", async () => {
      const stripe = failing(newFake(), "createIntent", "unavailable");
      const airwallexFake = newFake();
      flags.airwallex = true;
      const step = routed(stripe, as("airwallex", airwallexFake));
      for (let run = 0; run < 100; run += 1) {
        const { purchaseId } = await placed("PL");
        expect(
          await step.confirm?.(purchaseId, { processor: "stripe" }),
        ).toEqual({
          kind: "payments_unavailable",
        });
      }
      expect(airwallexFake.calls).toEqual([]);
      const [counted] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM payment WHERE provider = 'airwallex'`;
      expect(counted?.n).toBe(0);
      expect(flags.airwallex).toBe(true);
      expect([...flags.fallback]).toEqual([]);
    });

    it("AC-1, AC-4: prepare follows the flags; a press tagged with the old processor is processor_changed and creates nothing", async () => {
      const stripeFake = newFake();
      const airwallexFake = newFake();
      const step = routed(stripeFake, as("airwallex", airwallexFake));
      const input = {
        amountMinor: 18_900,
        currency: "PLN",
        buyerCountryDeclared: "GB",
        locale: "en",
        destinationCountries: ["PL"],
      };
      const before = await step.prepare?.(input);
      expect(before?.kind === "ready" && before.preparation.processor).toBe(
        undefined,
      );
      flags.airwallex = true;
      flags.fallback.add("PL");
      const after = await step.prepare?.(input);
      expect(after?.kind === "ready" && after.preparation.processor).toBe(
        "airwallex",
      );
      // A basket with one unswitched destination stays on the primary.
      const mixed = await step.prepare?.({
        ...input,
        destinationCountries: ["PL", "DE"],
      });
      expect(mixed?.kind === "ready" && mixed.preparation.processor).toBe(
        undefined,
      );

      const { purchaseId } = await placed("PL");
      expect(await step.confirm?.(purchaseId, { processor: "stripe" })).toEqual(
        {
          kind: "processor_changed",
        },
      );
      expect(writes(stripeFake)).toEqual([]);
      expect(writes(airwallexFake)).toEqual([]);
      expect(await payments(purchaseId)).toEqual([]);
    });

    it("AC-4: a placed purchase mid-payment on Stripe moves to Airwallex only after Stripe confirms the cancel", async () => {
      const stripeFake = newFake();
      const airwallexFake = newFake();
      const airwallex = as("airwallex", airwallexFake);
      const step = routed(stripeFake, airwallex);
      const { purchaseId } = await placed("PL");
      const first = await step.confirm?.(purchaseId, { processor: "stripe" });
      expect(first?.kind).toBe("confirm");
      const [stripePayment] = await payments(purchaseId);

      flags.airwallex = true;
      flags.fallback.add("PL");
      const moved = await step.confirm?.(purchaseId, {
        processor: "airwallex",
      });
      expect(moved?.kind).toBe("hosted");
      expect(
        stripeFake.calls.filter((call) => call.method === "cancel"),
      ).toEqual([
        {
          method: "cancel",
          ref: stripePayment?.provider_ref,
          key: `void:${stripePayment?.id ?? ""}`,
        },
      ]);
      const rows = await payments(purchaseId);
      expect(rows.map((row) => [row.provider, row.status])).toEqual([
        ["stripe", "failed"],
        ["airwallex", "pending"],
      ]);
      expect(
        airwallexFake.calls.filter((call) => call.method === "createIntent"),
      ).toHaveLength(1);
      // A second press resumes the same Airwallex intent: no second create.
      await step.confirm?.(purchaseId, { processor: "airwallex" });
      expect(
        airwallexFake.calls
          .filter((call) => call.method === "createIntent")
          .map((call) => call.key),
      ).toEqual([
        `pi:create:${rows[1]?.id ?? ""}`,
        `pi:create:${rows[1]?.id ?? ""}`,
      ]);
      expect(await orderStatuses(purchaseId)).toEqual(["placed"]);
    });

    it("AC-4: a refused or failing cancel, or Stripe money moving, keeps the purchase on Stripe with no Airwallex call", async () => {
      for (const variant of ["refused", "unreachable", "succeeded"] as const) {
        const stripeFake = newFake();
        const airwallexFake = newFake();
        const stripe =
          variant === "refused"
            ? failing(stripeFake, "cancel", "state_conflict")
            : variant === "unreachable"
              ? failing(stripeFake, "retrieveIntent", "unavailable")
              : stripeFake;
        const step = routed(stripe, as("airwallex", airwallexFake));
        const { purchaseId } = await placed("PL");
        await step.confirm?.(purchaseId, { processor: "stripe" });
        const [live] = await payments(purchaseId);
        if (variant === "succeeded") {
          await stripeFake.simulateSuccess(live?.provider_ref ?? "");
        }
        flags.airwallex = true;
        flags.fallback.add("PL");
        const answer = await step.confirm?.(purchaseId, {
          processor: "airwallex",
        });
        expect(answer).toEqual(
          variant === "succeeded"
            ? { kind: "not_payable" }
            : { kind: "payments_unavailable" },
        );
        expect(airwallexFake.calls).toEqual([]);
        expect(
          (await payments(purchaseId)).map((row) => [row.provider, row.status]),
        ).toEqual([["stripe", "pending"]]);
        flags.airwallex = false;
        flags.fallback.clear();
      }
    });

    it("AC-4: a switch racing a Stripe success never leaves two live payments or a charge on both", async () => {
      for (let run = 0; run < 50; run += 1) {
        const stripeFake = newFake();
        const airwallexFake = newFake();
        const pair = {
          stripe: stripeFake,
          airwallex: as("airwallex", airwallexFake),
        };
        const step = routed(pair.stripe, pair.airwallex);
        const { purchaseId } = await placed("PL");
        await step.confirm?.(purchaseId, { processor: "stripe" });
        const [live] = await payments(purchaseId);
        flags.airwallex = true;
        flags.fallback.add("PL");
        await Promise.allSettled([
          step.confirm?.(purchaseId, { processor: "airwallex" }),
          stripeFake
            .simulateSuccess(live?.provider_ref ?? "")
            .then(() => syncFromProvider(purchaseId, deps(stripeFake, pair))),
        ]);
        const rows = await payments(purchaseId);
        const open = rows.filter(
          (row) => !["cancelled", "failed"].includes(row.status),
        );
        expect(open.length).toBeLessThanOrEqual(1);
        const stripeCharged = await stripeFake.retrieveIntent(
          live?.provider_ref ?? "",
        );
        const airwallexIntents = airwallexFake.calls.filter(
          (call) => call.method === "createIntent",
        );
        if ("status" in stripeCharged && stripeCharged.status === "succeeded") {
          // Stripe took the money: Airwallex has nothing payable for this purchase.
          for (const row of rows.filter((r) => r.provider === "airwallex")) {
            expect(row.status).not.toBe("captured");
          }
        } else {
          expect(airwallexIntents.length).toBeLessThanOrEqual(2);
        }
        flags.airwallex = false;
        flags.fallback.clear();
      }
    }, 120_000);

    // ---------------------------------------------------------------------------------------
    // AC-3, AC-16: every later call goes to the processor on the row
    // ---------------------------------------------------------------------------------------

    it("AC-3, AC-16: sync, sweep and refund reach the processor named on the row, whatever the flags; the registry serves Airwallex without an injected resolver", async () => {
      const stripeFake = newFake();
      const airwallexFake = newFake();
      const airwallex = as("airwallex", airwallexFake);
      const pair = { stripe: stripeFake, airwallex };
      const onStripe = await placed("PL");
      const onAirwallex = await placed("PL");
      const s = await startPayment(onStripe.purchaseId, deps(stripeFake, pair));
      const a = await startPayment(
        onAirwallex.purchaseId,
        deps(airwallex, pair),
      );
      if (s.kind !== "started" || a.kind !== "started")
        throw new Error("not started");
      expect((await payments(onAirwallex.purchaseId))[0]?.provider).toBe(
        "airwallex",
      );

      for (const state of [
        [false, false],
        [true, true],
        [true, false],
        [false, true],
      ] as const) {
        flags.airwallex = state[0];
        if (state[1]) flags.fallback.add("PL");
        else flags.fallback.clear();
        stripeFake.calls.length = 0;
        airwallexFake.calls.length = 0;
        // Stripe is the injected provider; Airwallex comes from `providerFor`'s registry.
        registerProvider("airwallex", () => airwallex);
        await syncFromProvider(onAirwallex.purchaseId, deps(stripeFake));
        await syncFromProvider(onStripe.purchaseId, deps(stripeFake));
        expect(airwallexFake.calls.map((call) => call.ref)).toEqual([
          a.intentRef,
        ]);
        expect(stripeFake.calls.map((call) => call.ref)).toEqual([s.intentRef]);
      }

      // Paid on Airwallex with its switch off: the refund still goes to Airwallex.
      flags.airwallex = false;
      await airwallexFake.simulateSuccess(a.intentRef);
      expect(
        (await syncFromProvider(onAirwallex.purchaseId, deps(stripeFake, pair)))
          .outcome,
      ).toBe("captured");
      await scratch.sql.begin((tx) =>
        walkOrderTo(tx, onAirwallex.orderIds[0] ?? "", "delivered"),
      );
      stripeFake.calls.length = 0;
      airwallexFake.calls.length = 0;
      const refunded = await refund(
        {
          orderId: onAirwallex.orderIds[0] ?? "",
          amount: { amountMinor: 500, currency: "PLN" },
          reason: "goodwill",
          actor: ADMIN,
        },
        {
          provider: stripeFake,
          providers: (name) =>
            pair[name === "airwallex" ? "airwallex" : "stripe"],
          transaction,
          now: () => T0,
          alert: () => undefined,
        },
      );
      expect(refunded.kind).not.toBe("refused");
      const [row] = await scratch.sql<{ id: string }[]>`
        SELECT r.id FROM refund r JOIN payment p ON p.id = r.payment_id
        WHERE p.purchase_id = ${onAirwallex.purchaseId}`;
      expect(
        airwallexFake.calls.filter((call) => call.method === "refund"),
      ).toEqual([
        expect.objectContaining({
          method: "refund",
          ref: a.intentRef,
          key: row?.id,
        }),
      ]);
      expect(stripeFake.calls).toEqual([]);

      // The sweep closes a lapsed Stripe purchase at Stripe only.
      stripeFake.calls.length = 0;
      airwallexFake.calls.length = 0;
      await scratch.sql`UPDATE purchase SET created_at = ${new Date(T0.getTime() - 3 * 3_600_000)}
                        WHERE id = ${onStripe.purchaseId}`;
      await sweepPayments(deps(stripeFake, pair));
      expect(
        stripeFake.calls.some(
          (call) => call.method === "cancel" && call.ref === s.intentRef,
        ),
      ).toBe(true);
      expect(
        airwallexFake.calls.filter((call) => call.method === "cancel"),
      ).toEqual([]);
    });

    // ---------------------------------------------------------------------------------------
    // AC-12, AC-13, AC-14, AC-15: the Airwallex endpoint and processing
    // ---------------------------------------------------------------------------------------

    function airwallexRequest(
      body: string,
      headers: Record<string, string>,
    ): Request {
      return new Request("https://example.test/api/webhooks/airwallex", {
        method: "POST",
        body,
        headers: { "content-type": "application/json", ...headers },
      });
    }

    function signed(body: string, at: Date): Record<string, string> {
      const timestamp = String(at.getTime());
      return {
        "x-timestamp": timestamp,
        "x-signature": airwallexSignature(body, timestamp, SECRET),
      };
    }

    it("AC-12, AC-13: the endpoint stores a signed event once, refuses every bad signature, an old or future timestamp and an oversized body", async () => {
      const adapter = createAirwallexProvider(
        {
          environment: "demo",
          clientId: "c",
          apiKey: "k",
          webhookSecret: SECRET,
        },
        { now: () => T0, fetch: () => Promise.reject(new Error("no network")) },
      );
      const enqueued: string[] = [];
      const config = {
        provider: () => adapter,
        livemode: false,
        enqueue: (id: string) => {
          enqueued.push(id);
          return Promise.resolve();
        },
        transaction,
        now: () => T0,
      };
      const eventId = `evt_${randomUUID()}`;
      const body = JSON.stringify({
        id: eventId,
        name: "payment_intent.succeeded",
        created_at: T0.toISOString(),
        data: { object: { id: `int_${randomUUID()}` } },
      });
      const rows = () =>
        scratch.sql<
          { provider: string; livemode: boolean; event_type: string }[]
        >`
          SELECT provider, livemode, event_type FROM webhook_inbox WHERE event_id = ${eventId}`;

      const good = signed(body, T0);
      const wrongValue = { ...good, "x-signature": "0".repeat(64) };
      const wrongLength = { ...good, "x-signature": "ab" };
      const cases: [Record<string, string>, number][] = [
        [{ "x-timestamp": good["x-timestamp"] ?? "" }, 400],
        [{ "x-signature": good["x-signature"] ?? "" }, 400],
        [wrongValue, 400],
        [wrongLength, 400],
        [signed(body, new Date(T0.getTime() - 301_000)), 400],
        [signed(body, new Date(T0.getTime() + 301_000)), 400],
      ];
      for (const [headers, status] of cases) {
        const response = await ingestAirwallexWebhook(
          airwallexRequest(body, headers),
          config,
        );
        expect(response.status).toBe(status);
      }
      expect(await rows()).toEqual([]);
      const big = "x".repeat(1_048_577);
      expect(
        (
          await ingestAirwallexWebhook(
            airwallexRequest(big, signed(big, T0)),
            config,
          )
        ).status,
      ).toBe(413);

      const [one, two] = await Promise.all([
        ingestAirwallexWebhook(airwallexRequest(body, good), config),
        ingestAirwallexWebhook(airwallexRequest(body, good), config),
      ]);
      expect([one?.status, two?.status]).toEqual([200, 200]);
      expect(one?.headers.get("x-robots-tag")).toBe("noindex");
      expect(await rows()).toEqual([
        {
          provider: "airwallex",
          livemode: false,
          event_type: "payment_intent.succeeded",
        },
      ]);
      expect(new Set(enqueued).size).toBe(1);

      const broken = {
        ...config,
        transaction: (() =>
          Promise.reject(new Error("db down"))) as PaymentTransaction,
      };
      const other = body.replace(eventId, `evt_${randomUUID()}`);
      expect(
        (
          await ingestAirwallexWebhook(
            airwallexRequest(other, signed(other, T0)),
            broken,
          )
        ).status,
      ).toBe(500);
      expect(
        (
          await ingestAirwallexWebhook(airwallexRequest(body, good), {
            ...config,
            provider: () => null,
          })
        ).status,
      ).toBe(503);
    });

    it("AC-13, AC-14: an Airwallex success reconciles the purchase once; the same event replayed or sent under the wrong processor moves nothing", async () => {
      const stripeFake = newFake();
      const airwallexFake = newFake();
      const airwallex = as("airwallex", airwallexFake);
      const pair = { stripe: stripeFake, airwallex };
      const { purchaseId } = await placed("PL");
      const started = await startPayment(purchaseId, deps(airwallex, pair));
      if (started.kind !== "started") throw new Error(started.kind);
      await airwallexFake.simulateSuccess(started.intentRef);
      const event = await airwallexFake.simulateEvent(
        "payment_intent.succeeded",
        started.intentRef,
        T0,
      );
      const rawBody = airwallexFake.eventBodyOf(event);
      const { headers } = airwallexFake.sign(rawBody, T0);
      const enqueued: string[] = [];
      const ingest = (provider: PaymentProvider) =>
        ingestWebhook(
          rawBody,
          { ...headers },
          {
            provider,
            livemode: false,
            transaction,
            now: () => T0,
            enqueue: (id) => {
              enqueued.push(id);
              return Promise.resolve();
            },
          },
        );
      const process = (id: string) =>
        processWebhook(id, {
          provider: stripeFake,
          providers: (name) =>
            pair[name === "airwallex" ? "airwallex" : "stripe"],
          transaction,
          now: () => T0,
          alert: () => undefined,
          lifecycle: {
            transaction,
            methodSources: () => Promise.resolve(METHODS_ON),
          },
        });

      // The same event id under Stripe's name: Stripe's own row, about no Stripe payment.
      const wrong = await ingest(stripeFake);
      if (wrong.status !== 200) throw new Error("not stored");
      expect(await process(wrong.inboxId)).toEqual({
        kind: "ignored",
        reason: "unknown_object",
      });
      expect(await orderStatuses(purchaseId)).toEqual(["placed"]);

      const first = await ingest(airwallex);
      const again = await ingest(airwallex);
      if (first.status !== 200 || again.status !== 200)
        throw new Error("not stored");
      expect(again.inboxId).toBe(first.inboxId);
      const outcomes = await Promise.all([
        process(first.inboxId),
        process(first.inboxId),
      ]);
      expect(outcomes.filter((o) => o.kind === "processed")).toHaveLength(1);
      expect(await orderStatuses(purchaseId)).toEqual(["paid_unrouted"]);
      const [captures] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM order_event e JOIN "order" o ON o.id = e.order_id
        WHERE o.purchase_id = ${purchaseId} AND e.to_status = 'paid_unrouted'`;
      expect(captures?.n).toBe(1);
      expect(
        airwallexFake.calls.some((call) => call.method === "retrieveIntent"),
      ).toBe(true);
      expect(stripeFake.calls).toEqual([]);
    });

    it("AC-15: replay through the Airwallex adapter inserts its events once; a dry run writes nothing", async () => {
      const airwallexFake = newFake();
      const airwallex = as("airwallex", airwallexFake);
      const ref = `${randomUUID()}`;
      await airwallexFake.simulateEvent("payment_intent.succeeded", ref, T0);
      await airwallexFake.simulateEvent("refund.settled", ref, T0);
      const enqueued: string[] = [];
      const replayDeps = {
        provider: airwallex,
        livemode: false,
        transaction,
        now: () => T0,
        enqueue: (id: string) => {
          enqueued.push(id);
          return Promise.resolve();
        },
      };
      const since = new Date(T0.getTime() - 60_000);
      expect(await replayWebhooks({ since, dryRun: true }, replayDeps)).toEqual(
        { seen: 2, inserted: 0, enqueued: 0 },
      );
      expect(await replayWebhooks({ since }, replayDeps)).toEqual({
        seen: 2,
        inserted: 2,
        enqueued: 2,
      });
      expect(await replayWebhooks({ since }, replayDeps)).toEqual({
        seen: 2,
        inserted: 0,
        enqueued: 0,
      });
      const rows = await scratch.sql<{ provider: string }[]>`
        SELECT provider FROM webhook_inbox WHERE id = ANY(${enqueued})`;
      expect(rows.map((row) => row.provider)).toEqual([
        "airwallex",
        "airwallex",
      ]);
    });

    // ---------------------------------------------------------------------------------------
    // AC-18, AC-19: the ledger check and the per-processor silence monitor
    // ---------------------------------------------------------------------------------------

    it("AC-18: the ledger check agrees, then finds a one-unit difference, with only the allowed alert fields", async () => {
      const airwallexFake = newFake();
      const airwallex = as("airwallex", airwallexFake);
      const pair = { stripe: newFake(), airwallex };
      const { purchaseId } = await placed("PL");
      const started = await startPayment(purchaseId, deps(airwallex, pair));
      if (started.kind !== "started") throw new Error(started.kind);
      await airwallexFake.simulateSuccess(started.intentRef);
      await syncFromProvider(purchaseId, deps(airwallex, pair));
      await airwallexFake.simulateEvent(
        "payment_intent.succeeded",
        started.intentRef,
        T0,
      );
      await scratch.sql`UPDATE payment SET created_at = ${T0}, captured_at = ${T0}
                        WHERE id = ${started.paymentId}`;
      const nextDay = new Date(T0.getTime() + 86_400_000);
      const alerts: { alert: string; fields: Record<string, unknown> }[] = [];
      const check = () =>
        runLedgerCheck({
          providers: [{ name: "airwallex", provider: () => airwallex }],
          transaction,
          now: () => nextDay,
          alert: (alert, fields = {}) => {
            alerts.push({ alert, fields: { ...fields } });
          },
        });
      // Other tests' Airwallex payments of the same day are unknown to this fake: count ours.
      const ours = (await check()).mismatches.filter(
        (m) => m.kind === "amount_differs",
      );
      expect(ours).toEqual([]);
      await scratch.sql`UPDATE payment SET amount_minor = amount_minor + 1 WHERE id = ${started.paymentId}`;
      alerts.length = 0;
      const result = await check();
      const differs = result.mismatches.filter(
        (m) => m.kind === "amount_differs",
      );
      expect(differs).toEqual([
        {
          provider: "airwallex",
          currency: "PLN",
          kind: "amount_differs",
          count: 1,
          local_minor: 18_901,
          provider_minor: 18_900,
        },
      ]);
      for (const { alert, fields } of alerts) {
        expect(alert).toBe("payment.ledger_mismatch");
        expect(Object.keys(fields).sort()).toEqual([
          "count",
          "currency",
          "kind",
          "local_minor",
          "provider",
          "provider_minor",
        ]);
      }
    });

    it("AC-19: webhook.silent_24h fires for Airwallex under its own switch and payments, never for the other processor's", async () => {
      const now = new Date("2026-11-25T12:00:00.000Z");
      await scratch.sql`DELETE FROM webhook_inbox WHERE provider = 'airwallex'`;
      await scratch.sql`UPDATE payment SET created_at = ${new Date(now.getTime() - 3 * 86_400_000)}
                        WHERE provider = 'airwallex'`;
      await scratch.sql`UPDATE payment SET created_at = ${new Date(now.getTime() - 30 * 86_400_000)}
                        WHERE provider = 'stripe'`;
      await scratch.sql`
        INSERT INTO webhook_inbox (provider, event_id, signature_verified, raw, livemode, event_type,
                                   object_ref, received_at)
        VALUES ('airwallex', ${`evt_${randomUUID()}`}, true, '{}'::jsonb, false,
                'payment_intent.succeeded', 'int_x', ${new Date(now.getTime() - 25 * 3_600_000)})`;
      const run = async () => {
        const raised: unknown[] = [];
        const counts = await runPaymentsMonitor({
          transaction,
          now: () => now,
          livemode: false,
          alert: (alert, fields) => {
            if (alert === "webhook.silent_24h") raised.push(fields["provider"]);
          },
        });
        return { counts, raised };
      };
      const setSwitch = (on: boolean) => scratch.sql`
        INSERT INTO feature_flag_scope (flag_key, scope, scope_ref, enabled)
        VALUES ('payments.airwallex', 'global', '*', ${on})
        ON CONFLICT (flag_key, scope, scope_ref) DO UPDATE SET enabled = EXCLUDED.enabled`;
      await setSwitch(false);
      expect((await run()).raised).toEqual([]);
      await setSwitch(true);
      const on = await run();
      expect(on.raised).toEqual(["airwallex"]);
      expect(on.counts.silentProviders).toEqual(["airwallex"]);
      await scratch.sql`UPDATE webhook_inbox SET received_at = ${new Date(now.getTime() - 23 * 3_600_000)}
                        WHERE provider = 'airwallex'`;
      expect((await run()).raised).toEqual([]);
      await scratch.sql`UPDATE webhook_inbox SET received_at = ${new Date(now.getTime() - 25 * 3_600_000)}
                        WHERE provider = 'airwallex'`;
      await scratch.sql`UPDATE payment SET created_at = ${new Date(now.getTime() - 8 * 86_400_000)}
                        WHERE provider = 'airwallex'`;
      expect((await run()).raised).toEqual([]);
      await setSwitch(false);
    });
  },
);
