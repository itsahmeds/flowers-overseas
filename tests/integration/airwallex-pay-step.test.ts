/**
 * Spec 014's Airwallex step 4 end to end on a scratch database (TASK-502), through spec 010's
 * checkout and spec 013's lifecycle with two fakes (the Airwallex one answering to
 * `airwallex`), the two flags mocked as `processorFor` reads them:
 *
 *  - **AC-21:** "Pay" on a destination switched to the fallback places the basket and answers the
 *    hosted page's intent; the one Airwallex intent is created for the review's total, the
 *    payment row holds that integer in that currency, and Stripe is never called.
 *  - **Pay twice** (the buyer closed the hosted page, or the island crashed between the intent
 *    and the redirect): the same intent comes back, one create, one payment row. A create that
 *    fails answers the unavailable notice and the next press creates with the same key.
 *  - **AC-4 through Pay:** the flags flipped between step 4's render and the press answers a
 *    redirect to step 4 with `methodsChanged`, creates nothing on either processor, and the next
 *    press for the new processor pays.
 *  - **AC-22:** the return reads nothing but the cookie's purchase: an Airwallex intent still
 *    unpaid leaves every order `placed` whatever the buyer typed into the address; a paid one is
 *    reconciled through the payment row's provider, once, however often the buyer returns.
 *  - **AC-26, the pay step's half:** over the journey above (place, pay twice, a processor change,
 *    the return), every log line's keys are spec 013 §11's list plus `processor` and the
 *    checkout's purchase ids, and no line holds the client secret, the buyer's email or name, or
 *    the recipient's name, phone or address.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import { PAYMENT_METHODS } from "../../src/config/payment-methods.ts";
import { listProducts, listTiers, priceProjection } from "@/modules/catalog";
import {
  type CheckoutFlagReader,
  type DraftConnection,
  type StepOutcome,
  assessBasket,
  draftTokenFromCookieHeader,
  loadDraft,
  nextDeliveryDate,
  paymentReturnLocation,
  runBuyerStep,
  runCardStep,
  runPay,
  runRecipientStep,
  startCheckout,
} from "@/modules/checkout";
import { logger } from "@/lib/logger";
import type { OrderExecutor } from "@/modules/orders";
import { airwallexPaymentStep } from "@/modules/payments/airwallex/steps";
import { FakePaymentProvider } from "@/modules/payments/fake";
import type { PaymentTransaction } from "@/modules/payments/lifecycle";
import type { MethodSources } from "@/modules/payments/methods";
import { registerStripePaymentSteps } from "@/modules/payments/pay-step";
import { setAirwallexStep } from "@/modules/payments/processor";
import {
  type CreateIntentInput,
  type PaymentProvider,
  providerFailure,
} from "@/modules/payments/provider";

import { country, partner } from "./support/rows.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
  type Tx,
} from "./support/scratch-db.ts";
import { runnerOf } from "./support/sql-runner.ts";

/** The two flags, as `processorFor` reads them (no database read). */
const flags = vi.hoisted(() => ({ fallback: false }));
vi.mock("@/lib/flags", () => ({
  isEnabled: (key: string, scope?: { kind: string; ref: string }) =>
    Promise.resolve(
      key === "payments.airwallex"
        ? flags.fallback
        : key === "payments.fallback"
          ? flags.fallback && scope?.ref === "PL"
          : false,
    ),
}));

const server = await probeLocalServer();

const T0 = new Date(`${FX_SNAPSHOT_AS_OF}T09:00:00.000Z`);
const at = (minutes: number): Date => new Date(T0.getTime() + minutes * 60_000);
const DAY = 24 * 60;

const [PRODUCT] = await listProducts({ countryIso: "PL" });
if (PRODUCT === undefined) throw new Error("the dataset needs a PL product");
const [TIER] = await listTiers(PRODUCT.sku);
if (TIER === undefined) throw new Error("the product needs a tier");

const OPEN: CheckoutFlagReader = () => Promise.resolve(true);
const SAMPLE = CHECKOUT_SAMPLES.PL;
const DELIVERY_DATE =
  nextDeliveryDate("PL", new Date(T0.getTime() + 3 * DAY * 60_000)) ?? "";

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

/** A fake recording every create; `failNext` answers one create with a 5xx. */
class RecordingFake extends FakePaymentProvider {
  readonly inputs: CreateIntentInput[] = [];
  failNext = false;

  constructor(namespace: string) {
    super({ now: () => at(2), namespace });
  }

  override createIntent(input: CreateIntentInput) {
    this.inputs.push(input);
    if (this.failNext) {
      this.failNext = false;
      return Promise.resolve(providerFailure("unavailable"));
    }
    return super.createIntent(input);
  }
}

/** `fake` answering to `airwallex` on the payment row, every method its own. */
function asAirwallex(fake: FakePaymentProvider): PaymentProvider {
  return new Proxy(fake, {
    get(target, key) {
      if (key === "name") return "airwallex";
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

let current: {
  stripe: RecordingFake;
  airwallex: RecordingFake;
  executor: OrderExecutor;
} | null = null;
const transaction = (<T>(fn: (executor: OrderExecutor) => Promise<T>) => {
  if (current === null) throw new Error("no transaction");
  return fn(current.executor);
}) as PaymentTransaction;
const lifecycle = {
  transaction,
  now: () => at(2),
  alert: () => undefined,
  providers: (name: string) => {
    if (current === null) throw new Error("no provider");
    return name === "airwallex"
      ? asAirwallex(current.airwallex)
      : current.stripe;
  },
};
registerStripePaymentSteps({
  routingReady: () => true,
  deps: {
    provider: () => {
      if (current === null) throw new Error("no provider");
      return current.stripe;
    },
    publishableKey: "pk_test_fixture",
    methodSources: () => Promise.resolve(METHODS_ON),
    lifecycle,
    prePay: () => Promise.resolve({ ok: true }),
  },
});
setAirwallexStep(
  "test",
  airwallexPaymentStep("test", {
    provider: () => {
      if (current === null) throw new Error("no provider");
      return asAirwallex(current.airwallex);
    },
    methodSources: () => Promise.resolve(METHODS_ON),
    lifecycle,
    prePay: () => Promise.resolve({ ok: true }),
  }),
);

let db: ScratchDatabase | undefined;
let runs = 0;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "airwallex_step");
  }
}, 600_000);

afterAll(async () => {
  await db?.drop();
});

async function seeded(tx: Tx): Promise<DraftConnection> {
  const plId = await country(tx, "PL");
  await tx`
    INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                         substitution_class, freshness_days)
    VALUES (${PRODUCT?.sku ?? ""}, 'bouquet', 'roses', 'red', 'classic', 'classic',
            'main_flower', 5)
    ON CONFLICT DO NOTHING`;
  const [florists] = await tx<{ n: number }[]>`
    SELECT count(*)::int AS n FROM fulfillment_partner WHERE status = 'demo'`;
  if ((florists?.n ?? 0) === 0) await partner(tx, plId, "demo");
  await asApp(tx, { role: "system" });
  return { executor: runnerOf(tx) };
}

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

function ctx(connection: DraftConnection, token: string, minutes = 1) {
  return {
    locale: "pl",
    token,
    connection,
    flags: OPEN,
    now: () => at(minutes),
  };
}

function location(outcome: StepOutcome): string {
  if (outcome.kind !== "redirect") {
    throw new Error(`expected a redirect, got ${JSON.stringify(outcome)}`);
  }
  return outcome.location;
}

/** A `test` basket of one PL bouquet, steps 1 to 3 filled; its token. */
async function basket(connection: DraftConnection): Promise<string> {
  const display = (
    await priceProjection("pl", {
      productId: PRODUCT?.sku ?? "",
      tierKey: TIER?.tierKey ?? "",
      countryIso: "PL",
      now: T0,
    })
  ).displayPrice;
  const response = await startCheckout(
    new Request("http://flowersoverseas.test/api/checkout/start", {
      method: "POST",
      headers: {
        host: "flowersoverseas.test",
        origin: "http://flowersoverseas.test",
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        locale: "pl",
        countryIso: "PL",
        sku: PRODUCT?.sku ?? "",
        tierKey: TIER?.tierKey ?? "",
        expectedTotalMinor: String(display.amountMinor),
        expectedCurrency: display.currency,
        then: "checkout",
      }).toString(),
    }),
    { now: () => T0, connection, flags: OPEN },
  );
  const token = draftTokenFromCookieHeader(
    response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("fo_checkout=")),
  );
  if (token === null) throw new Error("no basket");
  location(
    await runRecipientStep(
      ctx(connection, token),
      form({
        line: "1",
        ...SAMPLE.recipient.fields,
        fullName: "Anna Przykładowa",
        placeKind: SAMPLE.recipient.placeKind,
        deliveryNote: "",
        deliveryDate: DELIVERY_DATE,
      }),
    ),
  );
  location(
    await runCardStep(
      ctx(connection, token),
      form({
        line: "1",
        cardMessage: "Wszystkiego najlepszego",
        signAs: "Sam",
      }),
    ),
  );
  location(
    await runBuyerStep(
      ctx(connection, token),
      form({
        email: SAMPLE.buyer.email,
        buyerName: SAMPLE.buyer.buyerName,
        buyerPhone: "",
        residenceCountry: SAMPLE.buyer.residenceCountry,
      }),
    ),
  );
  return token;
}

/** The review's total, as step 4 shows it and posts it back. */
async function shownTotal(connection: DraftConnection, token: string) {
  const lookup = await loadDraft(token, at(2), connection);
  if (lookup.status !== "active") throw new Error("no draft");
  const assessed = await assessBasket(lookup.draft, {
    locale: "pl",
    now: at(2),
    flags: OPEN,
  });
  if (assessed.total === null) throw new Error("no total");
  return assessed.total;
}

function payForm(
  total: { amountMinor: number; currency: string },
  processor: "stripe" | "airwallex",
): FormData {
  return form({
    seenTotalMinor: String(total.amountMinor),
    seenCurrency: total.currency,
    processor,
  });
}

/** One rolled-back run with fresh fakes on the test's own transaction. */
function scenario(
  fn: (
    connection: DraftConnection,
    fakes: { stripe: RecordingFake; airwallex: RecordingFake },
    tx: Tx,
  ) => Promise<void>,
): Promise<void> {
  runs += 1;
  const fakes = {
    stripe: new RecordingFake(`s${String(runs)}`),
    airwallex: new RecordingFake(`a${String(runs)}`),
  };
  return rolledBack((db as ScratchDatabase).sql as Sql, async (tx) => {
    const connection = await seeded(tx);
    current = { ...fakes, executor: runnerOf(tx) };
    try {
      await fn(connection, fakes, tx);
    } finally {
      current = null;
      flags.fallback = false;
    }
  });
}

async function paymentsOf(tx: Tx) {
  return tx<
    {
      provider: string;
      status: string;
      amount_minor: string;
      currency_code: string;
    }[]
  >`SELECT provider, status, amount_minor::text, currency_code FROM payment ORDER BY created_at`;
}

async function statuses(tx: Tx): Promise<string[]> {
  const rows = await tx<{ status: string }[]>`SELECT status FROM "order"`;
  return rows.map((row) => row.status);
}

const describeDb = server.url === undefined ? describe.skip : describe;

describeDb(`the Airwallex pay step (${server.reason})`, () => {
  // A test key makes `checkoutMode()` answer `test` (spec 010), as in `pay-step.test.ts`.
  beforeAll(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_placeholder");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("AC-21: Pay places the basket and answers the hosted page's intent for the shown total, Stripe untouched", async () => {
    await scenario(async (connection, fakes, tx) => {
      flags.fallback = true;
      const token = await basket(connection);
      const total = await shownTotal(connection, token);
      const outcome = await runPay(
        ctx(connection, token, 2),
        payForm(total, "airwallex"),
      );
      expect(outcome.kind).toBe("hosted");
      expect(fakes.stripe.calls).toEqual([]);
      expect(fakes.airwallex.inputs).toHaveLength(1);
      const [input] = fakes.airwallex.inputs;
      expect(input?.amount).toEqual({
        amountMinor: total.amountMinor,
        currency: total.currency,
      });
      expect(await paymentsOf(tx)).toEqual([
        {
          provider: "airwallex",
          status: "pending",
          amount_minor: String(total.amountMinor),
          currency_code: total.currency,
        },
      ]);
      expect(await statuses(tx)).toEqual(["placed"]);
    });
  });

  it("Pay twice (hosted page closed, or a crash before the redirect): the same intent, one create, one row", async () => {
    await scenario(async (connection, fakes, tx) => {
      flags.fallback = true;
      const token = await basket(connection);
      const total = await shownTotal(connection, token);
      const first = await runPay(
        ctx(connection, token, 2),
        payForm(total, "airwallex"),
      );
      const again = await runPay(
        ctx(connection, token, 3),
        payForm(total, "airwallex"),
      );
      expect(first.kind === "hosted" && first.intentId).toBeTruthy();
      expect(again).toEqual(first);
      // The lifecycle asks again under the same key, so the processor answers the same intent.
      const keys = fakes.airwallex.inputs.map((input) => input.idempotencyKey);
      expect(new Set(keys).size).toBe(1);
      expect(await paymentsOf(tx)).toHaveLength(1);
      expect(fakes.stripe.calls).toEqual([]);
    });
  });

  it("a create that fails says payments are unavailable; the next press creates with the same key", async () => {
    await scenario(async (connection, fakes, tx) => {
      flags.fallback = true;
      const token = await basket(connection);
      const total = await shownTotal(connection, token);
      fakes.airwallex.failNext = true;
      expect(
        await runPay(ctx(connection, token, 2), payForm(total, "airwallex")),
      ).toEqual({ kind: "error", messageKey: "payments.error.unavailable" });
      const retried = await runPay(
        ctx(connection, token, 3),
        payForm(total, "airwallex"),
      );
      expect(retried.kind).toBe("hosted");
      const keys = fakes.airwallex.inputs.map((input) => input.idempotencyKey);
      expect(keys).toHaveLength(2);
      expect(keys[1]).toBe(keys[0]);
      expect(keys[0]).toMatch(/^pi:create:/u);
      expect(await paymentsOf(tx)).toHaveLength(1);
    });
  });

  it("AC-4: the flags flipped between step 4 and Pay: a redirect to step 4 saying so, nothing created, then the new processor pays", async () => {
    await scenario(async (connection, fakes, tx) => {
      const token = await basket(connection);
      const total = await shownTotal(connection, token);
      flags.fallback = true;
      expect(
        await runPay(ctx(connection, token, 2), payForm(total, "stripe")),
      ).toEqual({
        kind: "redirect",
        location: "/pl/checkout?step=review",
        methodsChanged: true,
      });
      expect(fakes.stripe.calls).toEqual([]);
      expect(fakes.airwallex.calls).toEqual([]);
      expect(await paymentsOf(tx)).toEqual([]);
      expect(await statuses(tx)).toEqual(["placed"]);
      // The unpaid step 4, rendered again for Airwallex, pays on the hosted page.
      const paid = await runPay(
        ctx(connection, token, 3),
        payForm(total, "airwallex"),
      );
      expect(paid.kind).toBe("hosted");
      // And switched back: a press from the Airwallex render is refused the same way.
      flags.fallback = false;
      expect(
        await runPay(ctx(connection, token, 4), payForm(total, "airwallex")),
      ).toMatchObject({ kind: "redirect", methodsChanged: true });
    });
  });

  it("AC-22: the return trusts no address: an unpaid Airwallex intent leaves the order placed; a paid one is reconciled once, however often the buyer returns", async () => {
    await scenario(async (connection, fakes, tx) => {
      flags.fallback = true;
      const token = await basket(connection);
      const total = await shownTotal(connection, token);
      const outcome = await runPay(
        ctx(connection, token, 2),
        payForm(total, "airwallex"),
      );
      if (outcome.kind !== "hosted") throw new Error("not hosted");
      // Back from the hosted page without paying (a forged `?status=SUCCEEDED` is never read:
      // `paymentReturnLocation` takes the locale and the cookie's token, nothing else).
      expect(await paymentReturnLocation(ctx(connection, token, 3))).toBe(
        "/pl/checkout/done",
      );
      expect(await statuses(tx)).toEqual(["placed"]);
      // Paid on the hosted page: the return reconciles through the payment row's provider.
      await fakes.airwallex.simulateSuccess(outcome.intentId);
      for (const minutes of [4, 5]) {
        expect(
          await paymentReturnLocation(ctx(connection, token, minutes)),
        ).toBe("/pl/checkout/done");
      }
      expect(await statuses(tx)).toEqual(["paid_unrouted"]);
      expect((await paymentsOf(tx)).map((row) => row.status)).toEqual([
        "captured",
      ]);
      const captured = await tx<{ actor: string }[]>`
        SELECT actor FROM order_event WHERE type = 'order.captured'`;
      expect(captured).toEqual([{ actor: "system:payments" }]);
      expect(fakes.stripe.calls).toEqual([]);
    });
  });

  /** Spec 013 §11's fields, plus `processor` (spec 014 §8) and the checkout's own ids. */
  const ALLOWED_LOG_KEYS = new Set([
    "request_id",
    "order_id",
    "payment_id",
    "refund_id",
    "dispute_id",
    "inbox_id",
    "outbox_id",
    "event_id",
    "event_type",
    "target",
    "provider",
    "livemode",
    "mode",
    "intent_status",
    "from_status",
    "to_status",
    "order_event",
    "seq",
    "amount_minor",
    "currency",
    "decline_code",
    "reason",
    "attempt",
    "job",
    "duration_ms",
    "outcome",
    "processor",
    // Spec 010's and spec 014's purchase-level lines (ids and the processor a page was rendered for).
    "purchase_id",
    "draft_id",
    "rendered",
    // Spec 010's placement line and the order engine's transition line: catalogue ids, counts
    // and closed-set words, never personal data.
    "sku",
    "tier_key",
    "country_iso",
    "order_count",
    "event",
    "actor_class",
  ]);

  it("AC-26: the journey logs only allowed keys and no secret or personal data", async () => {
    const lines: unknown[][] = [];
    let secret = "";
    try {
      await scenario(async (connection, fakes) => {
        const token = await basket(connection);
        const total = await shownTotal(connection, token);
        // From the pay press on: steps 1 to 3 are spec 010's lines, not this spec's paths.
        for (const level of ["info", "warn", "error", "debug"] as const) {
          vi.spyOn(logger, level).mockImplementation((...args: unknown[]) => {
            lines.push(args);
            return undefined as never;
          });
        }
        flags.fallback = true;
        await runPay(ctx(connection, token, 2), payForm(total, "stripe"));
        const outcome = await runPay(
          ctx(connection, token, 3),
          payForm(total, "airwallex"),
        );
        if (outcome.kind !== "hosted") throw new Error("not hosted");
        secret = outcome.clientSecret;
        await runPay(ctx(connection, token, 4), payForm(total, "airwallex"));
        await fakes.airwallex.simulateSuccess(outcome.intentId);
        await paymentReturnLocation(ctx(connection, token, 5));
      });
    } finally {
      vi.restoreAllMocks();
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(secret).not.toBe("");
    const text = JSON.stringify(lines);
    for (const forbidden of [
      secret,
      SAMPLE.buyer.email,
      SAMPLE.buyer.buyerName,
      "Anna Przykładowa",
      "Wszystkiego najlepszego",
      ...Object.values(SAMPLE.recipient.fields).filter(
        (value) => value.length > 3,
      ),
    ]) {
      expect(text, forbidden).not.toContain(forbidden);
    }
    expect(text).not.toMatch(/client_?secret|x-signature|bearer /iu);
    const keys = new Set(
      lines.flatMap((args) =>
        typeof args[0] === "object" && args[0] !== null
          ? Object.keys(args[0])
          : [],
      ),
    );
    expect(
      [...keys].filter((key) => !ALLOWED_LOG_KEYS.has(key)).join(","),
    ).toBe("");
  });
});
