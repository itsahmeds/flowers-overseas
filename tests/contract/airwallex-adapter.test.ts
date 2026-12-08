/**
 * The Airwallex adapter against recorded shapes (spec 014 AC-5, AC-6 wire half, AC-7, AC-8
 * adapter half; T-05, T-07; TASK-500). MSW serves `support/airwallex-emulator.ts`; no key, no
 * network: the server errors on any request it does not handle.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { server } from "../msw/server.ts";
import {
  PAYMENT_PROVIDER_CONTRACT,
  isProviderFailure,
  type CreateIntentInput,
  type PaymentProvider,
  type PaymentProviderHarness,
  type ProviderIntent,
} from "../../src/modules/payments/provider.ts";
import {
  AirwallexResponseInvalid,
  createAirwallexProvider,
} from "../../src/modules/payments/airwallex/adapter.ts";
import { UnknownProviderStatus } from "../../src/modules/payments/airwallex/status.ts";
import {
  AIRWALLEX_API_BASES,
  AIRWALLEX_API_VERSION,
} from "../../src/modules/payments/airwallex/version.ts";
import { AirwallexEmulator } from "./support/airwallex-emulator.ts";

const BASE = AIRWALLEX_API_BASES.demo;
const CLIENT_ID = "placeholder-airwallex-client-id";
const API_KEY = "placeholder-airwallex-api-key";
const WEBHOOK_SECRET = "placeholder-airwallex-webhook-secret";
const START = new Date("2026-10-20T09:30:00Z");

let clock = START;
let emulator: AirwallexEmulator;

function provider(): PaymentProvider {
  return createAirwallexProvider(
    {
      environment: "demo",
      clientId: CLIENT_ID,
      apiKey: API_KEY,
      webhookSecret: WEBHOOK_SECRET,
    },
    { now: () => clock },
  );
}

beforeEach(() => {
  clock = START;
  emulator = new AirwallexEmulator({
    baseUrl: BASE,
    clientId: CLIENT_ID,
    apiKey: API_KEY,
    webhookSecret: WEBHOOK_SECRET,
    now: () => clock,
    pageSize: 2,
  });
  server.use(...emulator.handlers());
});
afterEach(() => {
  server.resetHandlers();
});

const PAYMENT_ID = "0b6c2f4e-8a1d-4c55-b1e2-7d9a3f5c2e10";
const PURCHASE_ID = "6f1c1a52-2f7e-4a3f-9d55-0c6f3e1b7a01";

function input(overrides: Partial<CreateIntentInput> = {}): CreateIntentInput {
  return {
    amount: { amountMinor: 4599, currency: "GBP" },
    captureMethod: "automatic",
    methodTypes: ["card"],
    metadata: {
      purchaseId: PURCHASE_ID,
      paymentId: PAYMENT_ID,
      orderCount: 1,
      destinationCountries: ["PL"],
      buyerCountryDeclared: "GB",
      isFirstOrder: true,
      orderMode: "test",
    },
    description: "FO-7K2M-9QXA",
    idempotencyKey: `pi:create:${PAYMENT_ID}`,
    ...overrides,
  };
}

function intentOf(value: unknown): ProviderIntent {
  if (isProviderFailure(value)) throw new Error(`failure ${value.failure}`);
  return value as ProviderIntent;
}

function creates() {
  return emulator.requests.filter((r) =>
    r.path.endsWith("/payment_intents/create"),
  );
}

/**
 * Two cases of spec 013's suite ask for what Airwallex does not publish: an early fraud warning
 * API, and an event list with one entry per transition (spec 014 §5.2 itself replaces it with
 * synthetic `sync:` events). They are escalated in `docs/tasks/TASK-500.md`; the adapter's own
 * behaviour for both is asserted below. Every other case runs unchanged.
 */
const OUTSIDE_AIRWALLEX = ["early fraud warning lookup", "events"] as const;

describe("PaymentProvider contract: Airwallex adapter (MSW, API 2026-08-21) (spec 014 AC-5)", () => {
  const harness = (): PaymentProviderHarness => ({
    provider: provider(),
    livemode: false,
    simulateSuccess: (ref) => emulator.simulateSuccess(ref),
    simulateHold: (ref) => emulator.simulateHold(ref),
    simulateDecline: (ref, code) => emulator.simulateDecline(ref, code),
    chargeRefOf: (ref) => emulator.chargeRefOf(ref),
    simulateDispute: (ref, reason) => emulator.simulateDispute(ref, reason),
    simulateDisputeOutcome: (ref, outcome) =>
      emulator.simulateDisputeOutcome(ref, outcome),
    simulateEarlyFraudWarning: () => emulator.simulateEarlyFraudWarning(),
    simulateEvent: (type, ref, at) =>
      Promise.resolve(emulator.simulateEvent(type, ref, at)),
    eventBodyOf: (event) => emulator.eventBodyOf(event.id),
    sign: (rawBody, at) => ({
      rawBody,
      headers: emulator.signatureHeaders(rawBody, at),
    }),
    now: () => clock,
  });
  for (const contractCase of PAYMENT_PROVIDER_CONTRACT) {
    const group = contractCase.name.split(":")[0] ?? "";
    if ((OUTSIDE_AIRWALLEX as readonly string[]).includes(group)) continue;
    it(contractCase.name, async () => {
      await contractCase.run(harness());
    });
  }

  it("leaves out exactly the two escalated cases, so a new case is never silently skipped", () => {
    const groups = PAYMENT_PROVIDER_CONTRACT.map(
      (c) => c.name.split(":")[0] ?? "",
    );
    const outside = groups.filter((g) =>
      (OUTSIDE_AIRWALLEX as readonly string[]).includes(g),
    );
    expect(outside).toEqual(["early fraud warning lookup", "events"]);
  });
});

describe("the fixtures (AC-5)", () => {
  const dir = join(import.meta.dirname, "fixtures", "airwallex");

  it("live under a directory named exactly the pinned version", () => {
    expect(readdirSync(dir)).toEqual([AIRWALLEX_API_VERSION]);
  });

  it("hold no email address and no phone number in any value", () => {
    const values = (value: unknown): string[] =>
      typeof value === "string"
        ? [value]
        : typeof value === "object" && value !== null
          ? Object.values(value).flatMap(values)
          : [];
    const files = readdirSync(join(dir, AIRWALLEX_API_VERSION)).filter((f) =>
      f.endsWith(".json"),
    );
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const file of files) {
      const json: unknown = JSON.parse(
        readFileSync(join(dir, AIRWALLEX_API_VERSION, file), "utf8"),
      );
      for (const text of values(json)) {
        expect(text, file).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
        expect(text.replace(/[ ()-]/g, ""), file).not.toMatch(/^\+?\d{9,15}$/);
      }
    }
  });
});

describe("createIntent: the wire body (AC-6, AC-7, T-07)", () => {
  const totals: Record<"GBP" | "EUR" | "PLN", readonly [number, string][]> = {
    GBP: [
      [1, "0.01"],
      [10, "0.10"],
      [100, "1.00"],
      [4599, "45.99"],
      [5490, "54.90"],
      [9_999_999, "99999.99"],
    ],
    EUR: [
      [3990, "39.90"],
      [6990, "69.90"],
      [12_900, "129.00"],
      [100_000, "1000.00"],
    ],
    PLN: [
      [14_900, "149.00"],
      [29_999, "299.99"],
      [50_005, "500.05"],
    ],
  };

  for (const [currency, rows] of Object.entries(totals) as [
    "GBP" | "EUR" | "PLN",
    readonly [number, string][],
  ][]) {
    it(`sends ${currency} totals as their exact decimal text, with the purchase's currency`, async () => {
      const adapter = provider();
      for (const [index, [minor, text]] of rows.entries()) {
        const created = intentOf(
          await adapter.createIntent(
            input({
              amount: { amountMinor: minor, currency },
              idempotencyKey: `pi:create:${currency}-${String(index)}`,
            }),
          ),
        );
        const raw = creates().at(-1)?.rawBody ?? "";
        expect(raw).toContain(`"amount":${text},`);
        expect(JSON.parse(raw)).toMatchObject({
          currency,
          request_id: `pi:create:${currency}-${String(index)}`,
        });
        expect(created.amount).toEqual({ amountMinor: minor, currency });
      }
    });
  }

  it("sends exactly the request id, purchase, metadata keys, auto capture and forced 3DS, and nothing personal", async () => {
    await provider().createIntent(input());
    const body = JSON.parse(creates()[0]?.rawBody ?? "{}") as Record<
      string,
      unknown
    >;
    expect(Object.keys(body).sort()).toEqual(
      [
        "amount",
        "currency",
        "merchant_order_id",
        "metadata",
        "payment_method_options",
        "request_id",
      ].sort(),
    );
    expect(body["request_id"]).toBe(`pi:create:${PAYMENT_ID}`);
    expect(body["merchant_order_id"]).toBe(PURCHASE_ID);
    expect(body["payment_method_options"]).toEqual({
      card: { three_ds_action: "FORCE_3DS", auto_capture: true },
    });
    expect(body["metadata"]).toEqual({
      purchase_id: PURCHASE_ID,
      payment_id: PAYMENT_ID,
      order_count: "1",
      destination_countries: "PL",
      buyer_country_declared: "GB",
      is_first_order: "true",
      order_mode: "test",
    });
    const raw = creates()[0]?.rawBody ?? "";
    expect(raw).not.toMatch(/customer|shipping|"order"|email|phone|address/i);
    expect(raw).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  it("names a plan's intent by its subscription, never a purchase (spec 049)", async () => {
    await provider().createIntent(
      input({
        metadata: {
          ...input().metadata,
          subject: "subscription",
          subscriptionId: "sub-1",
        },
      }),
    );
    const body = JSON.parse(creates()[0]?.rawBody ?? "{}") as Record<
      string,
      Record<string, unknown>
    >;
    expect(body["merchant_order_id"]).toBe("sub-1");
    expect(body["metadata"]?.["subscription_id"]).toBe("sub-1");
    expect(body["metadata"]?.["purchase_id"]).toBeUndefined();
  });

  it("a second create with the same key makes no second intent and returns the first", async () => {
    const adapter = provider();
    const first = intentOf(await adapter.createIntent(input()));
    const again = intentOf(await adapter.createIntent(input()));
    expect(again.ref).toBe(first.ref);
    expect(creates()).toHaveLength(2);
    const listed = emulator.requests.filter(
      (r) => r.method === "GET" && r.path.endsWith("/payment_intents"),
    );
    expect(listed[0]?.query.get("merchant_order_id")).toBe(PURCHASE_ID);
  });

  it("refuses a currency outside the table before any request", async () => {
    await expect(
      provider().createIntent(
        input({ amount: { amountMinor: 9990, currency: "SEK" } }),
      ),
    ).rejects.toThrow(/SEK/);
    expect(emulator.requests).toHaveLength(0);
  });

  it("pins x-api-version on every request, the login included", async () => {
    const adapter = provider();
    const created = intentOf(await adapter.createIntent(input()));
    await adapter.retrieveIntent(created.ref);
    expect(emulator.requests.length).toBeGreaterThanOrEqual(3);
    for (const request of emulator.requests) {
      expect(request.headers["x-api-version"]).toBe(AIRWALLEX_API_VERSION);
    }
  });
});

describe("refund: the wire body (spec 014 §5.2)", () => {
  it("sends the refund row's id as request_id, the exact amount text and only ids in metadata", async () => {
    const adapter = provider();
    const paid = intentOf(await adapter.createIntent(input()));
    await emulator.simulateSuccess(paid.ref);
    await adapter.refund(
      paid.ref,
      { amountMinor: 10, currency: "GBP" },
      "refund-row-1",
      {
        orderId: "order-1",
        refundId: "refund-row-1",
        reason: "buyer_cancel",
      },
    );
    const raw =
      emulator.requests.find((r) => r.path.endsWith("/refunds/create"))
        ?.rawBody ?? "";
    expect(raw).toContain('"amount":0.10,');
    expect(JSON.parse(raw)).toEqual({
      request_id: "refund-row-1",
      payment_intent_id: paid.ref,
      amount: 0.1,
      reason: "buyer_cancel",
      metadata: { order_id: "order-1", refund_id: "refund-row-1" },
    });
  });
});

describe("token auth and cache (spec 014 §5.2 Auth)", () => {
  it("logs in once and reuses the token until 60 s before it expires", async () => {
    const adapter = provider();
    const created = intentOf(await adapter.createIntent(input()));
    await adapter.retrieveIntent(created.ref);
    expect(emulator.logins).toBe(1);
    clock = new Date(START.getTime() + 29 * 60_000 - 1);
    await adapter.retrieveIntent(created.ref);
    expect(emulator.logins).toBe(1);
    clock = new Date(START.getTime() + 29 * 60_000);
    await adapter.retrieveIntent(created.ref);
    expect(emulator.logins).toBe(2);
  });

  it("sends the credentials only to the login, and the bearer token everywhere else", async () => {
    const adapter = provider();
    await adapter.createIntent(input());
    const [login, create] = emulator.requests;
    expect(login?.headers["x-client-id"]).toBe(CLIENT_ID);
    expect(login?.headers["x-api-key"]).toBe(API_KEY);
    expect(create?.headers["x-api-key"]).toBeUndefined();
    expect(create?.headers["authorization"]).toBe(
      "Bearer placeholder-airwallex-token-1",
    );
  });

  it("two concurrent calls with a cold cache make one login", async () => {
    const adapter = provider();
    await Promise.all([
      adapter.createIntent(input({ idempotencyKey: "pi:create:a" })),
      adapter.createIntent(input({ idempotencyKey: "pi:create:b" })),
      adapter.retrieveIntent("int_unknown"),
    ]);
    expect(emulator.logins).toBe(1);
  });

  it("a token that expires mid-request is dropped, a new one fetched, and the call retried once", async () => {
    const adapter = provider();
    const created = intentOf(await adapter.createIntent(input()));
    emulator.expireTokens();
    const read = intentOf(await adapter.retrieveIntent(created.ref));
    expect(read.ref).toBe(created.ref);
    expect(emulator.logins).toBe(2);
  });

  it("a second 401 is unavailable, with no third try", async () => {
    const adapter = provider();
    await adapter.createIntent(input());
    emulator.failNext.push(
      { status: 401, code: "unauthorized" },
      { status: 401, code: "unauthorized" },
    );
    const before = emulator.requests.length;
    const result = await adapter.retrieveIntent("int_any");
    expect(result).toEqual({
      kind: "provider_failure",
      failure: "unavailable",
      code: "unauthorized",
    });
    // two calls and one login between them
    expect(emulator.requests.length - before).toBe(3);
  });

  it("refused credentials are unavailable, and no failure carries the key or a token", async () => {
    const adapter = createAirwallexProvider(
      {
        environment: "demo",
        clientId: CLIENT_ID,
        apiKey: "placeholder-wrong-key",
        webhookSecret: WEBHOOK_SECRET,
      },
      { now: () => clock },
    );
    const result = await adapter.retrieveIntent("int_any");
    expect(result).toEqual({
      kind: "provider_failure",
      failure: "unavailable",
      code: "credentials_invalid",
    });
    expect(JSON.stringify(result)).not.toContain("placeholder-wrong-key");
  });
});

describe("failures are typed results; a malformed response throws (spec 014 §5.2)", () => {
  it("a 5xx and a 429 are unavailable; an unknown object is not_found", async () => {
    const adapter = provider();
    await adapter.createIntent(input());
    emulator.failNext.push({ status: 503, code: "service_unavailable" });
    expect(await adapter.retrieveIntent("int_x")).toMatchObject({
      failure: "unavailable",
    });
    emulator.failNext.push({ status: 429, code: "too_many_requests" });
    expect(await adapter.retrieveIntent("int_x")).toMatchObject({
      failure: "unavailable",
    });
    expect(await adapter.retrieveIntent("int_x")).toMatchObject({
      failure: "not_found",
      code: "resource_not_found",
    });
  });

  it("a network failure is unavailable", async () => {
    const adapter = provider();
    await adapter.createIntent(input());
    server.use(
      http.get(`${BASE}/api/v1/pa/payment_intents/:id`, () =>
        HttpResponse.error(),
      ),
    );
    expect(await adapter.retrieveIntent("int_x")).toEqual({
      kind: "provider_failure",
      failure: "unavailable",
    });
  });

  it("a 200 that is not JSON, or not the pinned shape, throws AirwallexResponseInvalid", async () => {
    const adapter = provider();
    const created = intentOf(await adapter.createIntent(input()));
    emulator.rawNext.push("<html>gateway</html>");
    await expect(adapter.retrieveIntent(created.ref)).rejects.toBeInstanceOf(
      AirwallexResponseInvalid,
    );
    emulator.rawNext.push(
      JSON.stringify({ id: created.ref, status: "SUCCEEDED" }),
    );
    await expect(adapter.retrieveIntent(created.ref)).rejects.toBeInstanceOf(
      AirwallexResponseInvalid,
    );
  });

  it("an intent status outside the table throws UnknownProviderStatus (AC-8)", async () => {
    const adapter = provider();
    const created = intentOf(await adapter.createIntent(input()));
    emulator.setIntentStatus(created.ref, "REQUIRES_SOMETHING_NEW");
    await expect(adapter.retrieveIntent(created.ref)).rejects.toBeInstanceOf(
      UnknownProviderStatus,
    );
  });
});

describe("what Airwallex does not publish (escalated contract cases)", () => {
  it("early fraud warnings: none listed, any lookup not_found", async () => {
    const adapter = provider();
    expect(await adapter.listEarlyFraudWarnings("int_any")).toEqual([]);
    expect(await adapter.retrieveEarlyFraudWarning("efw_any")).toMatchObject({
      failure: "not_found",
    });
  });

  it("listEventsSince: one sync event per intent and refund updated since, oldest first, the same on a second run", async () => {
    const adapter = provider();
    const old = intentOf(
      await adapter.createIntent(input({ idempotencyKey: "pi:create:old" })),
    );
    clock = new Date(START.getTime() + 60_000);
    const since = clock;
    const paid = intentOf(
      await adapter.createIntent(input({ idempotencyKey: "pi:create:paid" })),
    );
    clock = new Date(START.getTime() + 120_000);
    await emulator.simulateSuccess(paid.ref);
    clock = new Date(START.getTime() + 180_000);
    const refund = await adapter.refund(
      paid.ref,
      { amountMinor: 100, currency: "GBP" },
      "refund-1",
      {
        orderId: "o",
        refundId: "refund-1",
        reason: "goodwill",
      },
    );
    if (isProviderFailure(refund)) throw new Error("refund failed");
    clock = new Date(START.getTime() + 240_000);
    const first = await adapter.listEventsSince(since);
    const second = await adapter.listEventsSince(since);
    expect(first).toEqual(second);
    expect(
      isProviderFailure(first)
        ? []
        : first.map((e) => [e.id, e.type, e.objectType]),
    ).toEqual([
      [
        `sync:${paid.ref}:SUCCEEDED`,
        "payment_intent.succeeded",
        "payment_intent",
      ],
      [`sync:${refund.ref}:RECEIVED`, "refund.received", "refund"],
    ]);
    expect(JSON.stringify(first)).not.toContain(old.ref);
  });
});
