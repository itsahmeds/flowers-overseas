/**
 * Express checkout on step 3, server side, against a disposable PG16 and spec 013's fake
 * provider (spec 013 §14 A-founder-2026-10-25a X.3, X.4, X.7; AC-56, AC-57; T-56, T-57;
 * TASK-421). No network and no key: the provider is `FakePaymentProvider`, recording every
 * `createIntent` input, so "no provider call" is an empty record (the MSW-strict half of T-56:
 * nothing here can reach a host).
 *
 * The basket is filled through steps 1 and 2 only: the wallet's payer is the buyer, so step 3's
 * form is never posted.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import { PAYMENT_METHODS } from "../../src/config/payment-methods.ts";
import { logger } from "@/lib/logger";
import { listProducts, listTiers, priceProjection } from "@/modules/catalog";
import {
  type CheckoutFlagReader,
  type Draft,
  type DiscountFlagReader,
  type DraftConnection,
  type ExpressFlagReader,
  type StepOutcome,
  assessBasket,
  checkoutScreen,
  draftTokenFromCookieHeader,
  loadDraft,
  nextDeliveryDate,
  paymentReturnLocation,
  runCardStep,
  runPay,
  runApplyDiscount,
  runPayExpress,
  runPaymentDeclined,
  runRemoveDiscount,
  runRecipientStep,
  startCheckout,
  unpaidPurchase,
} from "@/modules/checkout";
import type { OrderExecutor } from "@/modules/orders";
import { FakePaymentProvider } from "@/modules/payments/fake";
import type { PaymentTransaction } from "@/modules/payments/lifecycle";
import type { MethodSources } from "@/modules/payments/methods";
import { registerStripePaymentSteps } from "@/modules/payments/pay-step";
import type { CreateIntentInput } from "@/modules/payments/provider";
import { stripeCreateIntentParams } from "@/modules/payments/stripe/params";
import { amountAfterShares } from "@/modules/ui/checkout/payment/express-controller.ts";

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

const server = await probeLocalServer();

const T0 = new Date(`${FX_SNAPSHOT_AS_OF}T09:00:00.000Z`);
const at = (minutes: number): Date => new Date(T0.getTime() + minutes * 60_000);
const DAY = 24 * 60;

const PRODUCTS = await listProducts({ countryIso: "PL" });
const [PRODUCT, SECOND] = PRODUCTS;
if (PRODUCT === undefined || SECOND === undefined) {
  throw new Error("the dataset needs two products priced for PL");
}
const [TIER] = await listTiers(PRODUCT.sku);
const [SECOND_TIER] = await listTiers(SECOND.sku);
if (TIER === undefined || SECOND_TIER === undefined) {
  throw new Error("each product needs a tier");
}

const OPEN: CheckoutFlagReader = () => Promise.resolve(true);
const SAMPLE = CHECKOUT_SAMPLES.PL;
const DELIVERY_DATE =
  nextDeliveryDate("PL", new Date(T0.getTime() + 3 * DAY * 60_000)) ?? "";

/** Every express flag on: the locale, the destination and the three wallets. */
const EXPRESS_ON: ExpressFlagReader = () => Promise.resolve(true);

/** A payer as the wallet's `billingDetails` give it, mapped by the island (X.3). */
const PAYER = {
  name: "Jan Kowalski",
  email: "jan.kowalski@example.com",
  phone: "+48 512 345 678",
  countryIso: "PL",
} as const;

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "checkout_express");
  }
}, 180_000);

afterAll(async () => {
  await db?.drop();
});

async function seeded(tx: Tx): Promise<DraftConnection> {
  const plId = await country(tx, "PL");
  await tx`INSERT INTO locale (code, bcp47, name) VALUES ('en-gb', 'en-GB', 'English (UK)')
           ON CONFLICT DO NOTHING`;
  for (const sku of [PRODUCT?.sku ?? "", SECOND?.sku ?? ""]) {
    await tx`
      INSERT INTO product (sku, product_type, primary_flower, colour_primary, style, price_tier,
                           substitution_class, freshness_days)
      VALUES (${sku}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
      ON CONFLICT DO NOTHING`;
  }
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

async function add(
  connection: DraftConnection,
  sku: string,
  tierKey: string,
  token: string | null = null,
): Promise<string> {
  const projection = await priceProjection("pl", {
    productId: sku,
    tierKey,
    countryIso: "PL",
    now: T0,
  });
  const response = await startCheckout(
    new Request("http://flowersoverseas.test/api/checkout/start", {
      method: "POST",
      headers: {
        host: "flowersoverseas.test",
        origin: "http://flowersoverseas.test",
        "content-type": "application/x-www-form-urlencoded",
        ...(token === null ? {} : { cookie: `fo_checkout=${token}` }),
      },
      body: new URLSearchParams({
        locale: "pl",
        countryIso: "PL",
        sku,
        tierKey,
        expectedTotalMinor: String(projection.displayPrice.amountMinor),
        expectedCurrency: projection.displayPrice.currency,
        then: "checkout",
      }).toString(),
    }),
    { now: () => T0, connection, flags: OPEN },
  );
  if (token !== null) return token;
  const started = draftTokenFromCookieHeader(
    response.headers
      .getSetCookie()
      .find((cookie) => cookie.startsWith("fo_checkout=")),
  );
  if (started === null) throw new Error("no basket");
  return started;
}

function ctx(
  connection: DraftConnection,
  token: string,
  minutes = 1,
  extra: { sessionCustomerId?: string; expressFlags?: ExpressFlagReader } = {},
) {
  return {
    locale: "pl",
    token,
    connection,
    flags: OPEN,
    expressFlags: EXPRESS_ON,
    now: () => at(minutes),
    ...extra,
  };
}

function location(outcome: StepOutcome): string {
  if (outcome.kind !== "redirect") throw new Error(JSON.stringify(outcome));
  return outcome.location;
}

/** Steps 1 and 2 of every line: the gift is chosen, the buyer is not given yet. */
async function fill(
  connection: DraftConnection,
  token: string,
  lines: number,
): Promise<void> {
  for (let line = 1; line <= lines; line += 1) {
    location(
      await runRecipientStep(
        ctx(connection, token),
        form({
          line: String(line),
          ...SAMPLE.recipient.fields,
          fullName: `Anna Przykładowa ${String(line)}`,
          placeKind: SAMPLE.recipient.placeKind,
          deliveryNote: "",
          deliveryDate: DELIVERY_DATE,
        }),
      ),
    );
  }
  for (let line = 1; line <= lines; line += 1) {
    location(
      await runCardStep(
        ctx(connection, token),
        form({ line: String(line), cardMessage: "Sto lat", signAs: "Sam" }),
      ),
    );
  }
}

async function draftOf(
  connection: DraftConnection,
  token: string,
): Promise<Draft> {
  const lookup = await loadDraft(token, at(2), connection);
  if (lookup.status !== "active") throw new Error(`draft ${lookup.status}`);
  return lookup.draft;
}

/** The basket's total, as the panel's `amount` shows it (the draft's confirmed total). */
async function basketTotal(
  connection: DraftConnection,
  token: string,
): Promise<{ amountMinor: number; currency: string }> {
  const draft = await draftOf(connection, token);
  const assessed = await assessBasket(
    { ...draft, buyerSaved: true },
    { locale: "pl", now: at(2), flags: OPEN },
  );
  if (assessed.total === null) throw new Error("no total");
  return assessed.total;
}

const METHODS_ON: MethodSources = {
  enabledFlags: new Set([
    "payments.method.card",
    "payments.method.apple_pay",
    "payments.method.google_pay",
    "payments.method.link",
  ]),
  registry: [
    ...PAYMENT_METHODS.map((method) => ({
      ...method,
      available: method.id !== "blik",
      ...(method.id === "blik" ? {} : { processor: "stripe" as const }),
    })),
  ],
};

class RecordingFake extends FakePaymentProvider {
  readonly inputs: CreateIntentInput[] = [];
  override createIntent(input: CreateIntentInput) {
    this.inputs.push(input);
    return super.createIntent(input);
  }
}

let current: { provider: RecordingFake; executor: OrderExecutor } | null = null;
registerStripePaymentSteps({
  routingReady: () => true,
  deps: {
    provider: () => {
      if (current === null) throw new Error("no provider");
      return current.provider;
    },
    publishableKey: "pk_test_fixture",
    methodSources: () => Promise.resolve(METHODS_ON),
    lifecycle: {
      transaction: (<T>(fn: (executor: OrderExecutor) => Promise<T>) => {
        if (current === null) throw new Error("no transaction");
        return fn(current.executor);
      }) as PaymentTransaction,
      now: () => at(2),
      alert: () => undefined,
    },
  },
});

/** The six tables a placement writes (T-56's row counts). */
const COUNTED = [
  "purchase",
  '"order"',
  "order_event",
  "payment",
  "customer",
  "recipient",
] as const;

const describeDb = server.url === undefined ? describe.skip : describe;

describeDb(`express checkout, server side (${server.reason})`, () => {
  const sql = (): Sql => {
    if (db === undefined) throw new Error("no scratch database");
    return db.sql;
  };

  beforeAll(() => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_placeholder");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  async function basket(tx: Tx, lines: number) {
    const connection = await seeded(tx);
    const fake = new RecordingFake({ now: () => at(2) });
    current = { provider: fake, executor: runnerOf(tx) };
    let token = await add(connection, PRODUCT?.sku ?? "", TIER?.tierKey ?? "");
    for (let line = 2; line <= lines; line += 1) {
      token = await add(
        connection,
        (line % 2 === 0 ? SECOND?.sku : PRODUCT?.sku) ?? "",
        (line % 2 === 0 ? SECOND_TIER?.tierKey : TIER?.tierKey) ?? "",
        token,
      );
    }
    await fill(connection, token, lines);
    expect((await draftOf(connection, token)).mode).toBe("test");
    const total = await basketTotal(connection, token);
    return { connection, token, fake, total };
  }

  async function counts(tx: Tx): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const table of COUNTED) {
      const [row] = await tx.unsafe<{ n: number }[]>(
        `SELECT count(*)::int AS n FROM ${table}`,
      );
      out[table] = row?.n ?? -1;
    }
    return out;
  }

  /** The draft's buyer columns, as stored. */
  async function draftBuyer(tx: Tx, token: string) {
    const [row] = await tx<{ buyer: unknown; buyer_saved: boolean }[]>`
      SELECT buyer, buyer_saved FROM checkout_draft
       WHERE id = (SELECT id FROM checkout_draft ORDER BY created_at DESC LIMIT 1)`;
    void token;
    return row;
  }

  /**
   * The draft's buyer as placement used it: every order's buyer snapshot (placement copies the
   * draft's buyer into each order, then clears the draft's personal fields, spec 010 §5.2).
   */
  async function placedBuyers(tx: Tx): Promise<unknown[]> {
    return (
      await tx<
        { buyer: unknown }[]
      >`SELECT buyer_snapshot AS buyer FROM "order"`
    ).map((row) => row.buyer);
  }

  function body(
    total: { amountMinor: number; currency: string },
    payer: Record<string, unknown> = PAYER,
  ) {
    return {
      expectedTotalMinor: total.amountMinor,
      expectedCurrency: total.currency,
      payer,
    };
  }

  /** Nothing written: no order rows, the draft's buyer untouched, no provider call. */
  async function expectNothingWritten(
    tx: Tx,
    token: string,
    fake: RecordingFake,
    before: Record<string, number>,
  ) {
    expect(await counts(tx)).toEqual(before);
    expect(await draftBuyer(tx, token)).toEqual({
      buyer: null,
      buyer_saved: false,
    });
    expect(fake.inputs).toEqual([]);
  }

  it("AC-56: a valid payer is saved as the buyer, the purchase is placed with checkout_express, and one intent for purchase.total_minor answers pay", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, fake, total } = await basket(tx, 2);
      const outcome = await runPayExpress(
        ctx(connection, token, 2),
        body(total),
      );
      if (outcome.outcome !== "pay") throw new Error(JSON.stringify(outcome));

      expect(await draftBuyer(tx, token)).toEqual({
        buyer: null,
        buyer_saved: true,
      });
      const mapped = {
        name: "Jan Kowalski",
        email: "jan.kowalski@example.com",
        phoneE164: "+48512345678",
        countryIso2: "PL",
      };
      expect(await placedBuyers(tx)).toEqual([mapped, mapped]);
      const purchaseId = (await draftOf(connection, token)).purchaseId ?? "";
      const orders = await tx<{ checkout_channel: string; status: string }[]>`
        SELECT checkout_channel, status FROM "order" WHERE purchase_id = ${purchaseId}`;
      expect(orders).toEqual([
        { checkout_channel: "checkout_express", status: "placed" },
        { checkout_channel: "checkout_express", status: "placed" },
      ]);
      const [purchase] = await tx<{ total_minor: string; currency: string }[]>`
        SELECT total_minor::text, buyer_currency_code AS currency FROM purchase
         WHERE id = ${purchaseId}`;
      expect(Number(purchase?.total_minor)).toBe(total.amountMinor);
      expect(fake.inputs).toHaveLength(1);
      const [input] = fake.inputs;
      if (input === undefined) throw new Error("no intent");
      expect(input.amount).toEqual({
        amountMinor: total.amountMinor,
        currency: purchase?.currency,
      });
      expect(outcome.clientSecret).toBe(
        `${
          (
            await tx<{ provider_ref: string }[]>`
          SELECT provider_ref FROM payment WHERE purchase_id = ${purchaseId}`
          )[0]?.provider_ref ?? ""
        }_secret_fake`,
      );
      const params = stripeCreateIntentParams(input);
      expect(params).not.toHaveProperty("shipping");
      expect(params).not.toHaveProperty("receipt_email");
      expect(Object.keys(params.metadata).sort()).toEqual(
        [
          "buyer_country_declared",
          "destination_countries",
          "is_first_order",
          "order_count",
          "order_mode",
          "payment_id",
          "purchase_id",
        ].sort(),
      );
      expect(JSON.stringify(params)).not.toContain("Anna Przykładowa");
      expect(params.payment_method_types).toEqual(["card", "link"]);
    });
  });

  it("AC-56: the rows equal a card placement of the same basket, and a repeat writes nothing and answers the same intent", async () => {
    const card = await rolledBack(sql(), async (tx) => {
      const { connection, token, total } = await basket(tx, 2);
      // The card path: step 3's form, then "Pay".
      const { runBuyerStep } = await import("@/modules/checkout");
      location(
        await runBuyerStep(
          ctx(connection, token),
          form({
            email: PAYER.email,
            buyerName: PAYER.name,
            buyerPhone: PAYER.phone,
            residenceCountry: PAYER.countryIso,
          }),
        ),
      );
      const paid = await runPay(
        ctx(connection, token, 2),
        form({
          seenTotalMinor: String(total.amountMinor),
          seenCurrency: total.currency,
        }),
      );
      expect(paid.kind).toBe("confirm");
      return counts(tx);
    });
    await rolledBack(sql(), async (tx) => {
      const { connection, token, fake, total } = await basket(tx, 2);
      const first = await runPayExpress(ctx(connection, token, 2), body(total));
      expect(first.outcome).toBe("pay");
      const after = await counts(tx);
      expect(after).toEqual(card);
      const again = await runPayExpress(ctx(connection, token, 3), body(total));
      expect(again).toEqual(first);
      expect(await counts(tx)).toEqual(after);
      // Two tabs: the other tab's card "Pay" confirms the same purchase's one intent.
      const otherTab = await runPay(ctx(connection, token, 3), form({}));
      expect(otherTab).toEqual({
        kind: "confirm",
        clientSecret: first.outcome === "pay" ? first.clientSecret : "",
      });
      expect(await counts(tx)).toEqual(after);
      expect(
        new Set(fake.inputs.map((entry) => entry.idempotencyKey)).size,
      ).toBe(1);
    });
  });

  it("AC-56: a body with an extra key is refused by the schema and writes nothing", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, fake, total } = await basket(tx, 1);
      const before = await counts(tx);
      expect(
        await runPayExpress(
          ctx(connection, token, 2),
          body(total, { ...PAYER, line1: "ul. Długa 1" }),
        ),
      ).toEqual({ outcome: "refused", reason: "invalid" });
      expect(
        await runPayExpress(ctx(connection, token, 2), {
          ...body(total),
          postalCode: "00-001",
        }),
      ).toEqual({ outcome: "refused", reason: "invalid" });
      await expectNothingWritten(tx, token, fake, before);
    });
  });

  for (const [name, change] of [
    ["one minor unit over", { delta: 1 }],
    ["one minor unit under", { delta: -1 }],
    ["another currency", { currency: "EUR" }],
    ["a zero total", { zero: true }],
  ] as const) {
    it(`AC-56: ${name} answers price_changed and writes nothing`, async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token, fake, total } = await basket(tx, 3);
        const before = await counts(tx);
        const sent = {
          amountMinor:
            "zero" in change
              ? 0
              : total.amountMinor + ("delta" in change ? change.delta : 0),
          currency: "currency" in change ? change.currency : total.currency,
        };
        const outcome = await runPayExpress(
          ctx(connection, token, 2),
          body(sent),
        );
        expect(outcome).toEqual({
          outcome: "refused",
          reason: "price_changed",
          old: sent,
          new: total,
        });
        await expectNothingWritten(tx, token, fake, before);
      });
    });
  }

  it("AC-56: a malformed email answers buyer_invalid and writes nothing", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, fake, total } = await basket(tx, 1);
      const before = await counts(tx);
      expect(
        await runPayExpress(
          ctx(connection, token, 2),
          body(total, { ...PAYER, email: "jan.kowalski@" }),
        ),
      ).toEqual({ outcome: "refused", reason: "buyer_invalid" });
      await expectNothingWritten(tx, token, fake, before);
    });
  });

  it("X.3: an unparseable phone is stored as null, never refused", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, total } = await basket(tx, 1);
      const outcome = await runPayExpress(
        ctx(connection, token, 2),
        body(total, { ...PAYER, phone: "12" }),
      );
      expect(outcome.outcome).toBe("pay");
      expect(await placedBuyers(tx)).toEqual([
        { name: PAYER.name, email: PAYER.email, countryIso2: "PL" },
      ]);
    });
  });

  it("AC-56: signed in, the stored email is the account's whatever the payer says, and the customer row is byte-equal", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, total } = await basket(tx, 1);
      await tx.unsafe("RESET ROLE");
      const [account] = await tx<{ id: string }[]>`
        INSERT INTO customer (email_normalised, name, phone_e164, country_iso2)
        VALUES ('account@example.com', 'Konto Właściciel', NULL, 'DE') RETURNING id`;
      await asApp(tx, { role: "system" });
      const id = account?.id ?? "";
      const snapshot = async () =>
        (
          await tx<{ row: string }[]>`
            SELECT row_to_json(c)::text AS row FROM customer c WHERE id = ${id}`
        )[0]?.row;
      const before = await snapshot();
      const outcome = await runPayExpress(
        ctx(connection, token, 2, { sessionCustomerId: id }),
        body(total),
      );
      expect(outcome.outcome).toBe("pay");
      expect(await placedBuyers(tx)).toEqual([
        {
          name: "Konto Właściciel",
          email: "account@example.com",
          // The profile has no phone: the wallet fills the blank.
          phoneE164: "+48512345678",
          countryIso2: "DE",
        },
      ]);
      expect(await snapshot()).toBe(before);
      const [order] = await tx<{ customer_id: string }[]>`
        SELECT customer_id FROM "order" LIMIT 1`;
      expect(order?.customer_id).toBe(id);
    });
  });

  for (const [name, flags] of [
    [
      "the locale row off",
      ((key, scope) =>
        Promise.resolve(!(scope?.kind === "locale"))) as ExpressFlagReader,
    ],
    [
      "the destination row off",
      ((key, scope) =>
        Promise.resolve(!(scope?.kind === "country"))) as ExpressFlagReader,
    ],
    [
      "all three method flags off",
      ((key) =>
        Promise.resolve(
          key === "checkout.express_checkout",
        )) as ExpressFlagReader,
    ],
  ] as const) {
    it(`X.2: with ${name}, payExpress answers unavailable and writes nothing`, async () => {
      await rolledBack(sql(), async (tx) => {
        const { connection, token, fake, total } = await basket(tx, 1);
        const before = await counts(tx);
        expect(
          await runPayExpress(
            ctx(connection, token, 2, { expressFlags: flags }),
            body(total),
          ),
        ).toEqual({ outcome: "refused", reason: "unavailable" });
        await expectNothingWritten(tx, token, fake, before);
      });
    });
  }

  it("X.4: a line whose price moved after the sheet opened answers price_changed with both totals and writes nothing", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, fake, total } = await basket(tx, 1);
      // The buyer last saw another price for the line: its notice is open now.
      const seenBefore = total.amountMinor - 500;
      await tx`UPDATE checkout_draft_line SET last_seen_total_minor = ${seenBefore}`;
      const before = await counts(tx);
      expect(
        await runPayExpress(ctx(connection, token, 2), body(total)),
      ).toEqual({
        outcome: "refused",
        reason: "price_changed",
        old: { amountMinor: seenBefore, currency: total.currency },
        new: total,
      });
      await expectNothingWritten(tx, token, fake, before);
    });
  });

  it("AC-57: a decline after placement leaves every order placed, step 4 resumes the same intent, and a good card moves each order to paid_unrouted once", async () => {
    const lines: unknown[] = [];
    const spies = (["info", "warn", "error", "debug"] as const).map((level) =>
      vi.spyOn(logger, level).mockImplementation((...args: unknown[]) => {
        lines.push(args);
        return undefined as never;
      }),
    );
    try {
      await rolledBack(sql(), async (tx) => {
        const { connection, token, fake, total } = await basket(tx, 3);
        const paid = await runPayExpress(
          ctx(connection, token, 2),
          body(total),
        );
        if (paid.outcome !== "pay") throw new Error(JSON.stringify(paid));
        const ref = paid.clientSecret.replace(/_secret_fake$/u, "");
        const purchaseId = (await draftOf(connection, token)).purchaseId ?? "";

        await fake.simulateDecline(ref, "card_declined");
        const declined = await runPaymentDeclined(ctx(connection, token, 3));
        expect(declined.kind).toBe("error");
        const statuses = async () =>
          (
            await tx<{ status: string }[]>`
              SELECT status FROM "order" WHERE purchase_id = ${purchaseId}`
          ).map((row) => row.status);
        expect(await statuses()).toEqual(["placed", "placed", "placed"]);
        expect(
          await checkoutScreen({
            locale: "pl",
            token,
            connection,
            flags: OPEN,
            now: () => at(4),
          }),
        ).toEqual({ kind: "unpaid", mode: "test" });

        // Step 4's card retry, on the same intent.
        const retried = await runPay(ctx(connection, token, 5), form({}));
        expect(retried).toEqual({
          kind: "confirm",
          clientSecret: paid.clientSecret,
        });
        await fake.simulateSuccess(ref);
        expect(await paymentReturnLocation(ctx(connection, token, 6))).toBe(
          "/pl/checkout/done",
        );
        await paymentReturnLocation(ctx(connection, token, 7));
        expect(await statuses()).toEqual([
          "paid_unrouted",
          "paid_unrouted",
          "paid_unrouted",
        ]);
        const [captured] = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM order_event e JOIN "order" o ON o.id = e.order_id
           WHERE o.purchase_id = ${purchaseId} AND e.type = 'order.captured'`;
        expect(captured?.n).toBe(3);
        expect(
          new Set(fake.inputs.map((entry) => entry.idempotencyKey)).size,
        ).toBe(1);

        // X.9: no log line carries the payer or the client secret.
        const logged = JSON.stringify(lines);
        expect(logged).not.toContain(paid.clientSecret);
        expect(logged).not.toMatch(/_secret_/u);
        for (const value of [PAYER.name, PAYER.email, "512345678"]) {
          expect(logged).not.toContain(value);
        }
        expect(logged).toContain("checkout.express.placed");
      });
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });
  /* TASK-422: the panel's server-visible conditions on the screen, and Link's defaults. */

  async function expressOf(
    connection: DraftConnection,
    token: string,
    step: string,
    expressFlags: ExpressFlagReader = EXPRESS_ON,
  ) {
    const screen = await checkoutScreen({
      locale: "pl",
      token,
      connection,
      flags: OPEN,
      expressFlags,
      step,
      now: () => at(2),
    });
    if (screen.kind !== "step") throw new Error(screen.kind);
    return { step: screen.step, express: screen.express };
  }

  it("AC-54 (server half): step 3 carries the methods whose flags are on; step 2, a flag off and a pending price notice carry none", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, total } = await basket(tx, 2);
      expect(await expressOf(connection, token, "details")).toEqual({
        step: "details",
        express: { applePay: true, googlePay: true, link: true },
      });
      expect(
        await expressOf(connection, token, "details", (key) =>
          Promise.resolve(key !== "payments.method.google_pay"),
        ),
      ).toEqual({
        step: "details",
        express: { applePay: true, googlePay: false, link: true },
      });
      expect(await expressOf(connection, token, "card")).toEqual({
        step: "card",
        express: null,
      });
      expect(
        await expressOf(connection, token, "details", (key, scope) =>
          Promise.resolve(
            !(key === "checkout.express_checkout" && scope?.kind === "country"),
          ),
        ),
      ).toEqual({ step: "details", express: null });
      // The buyer last saw another price for the first line: its notice is pending.
      await tx`UPDATE checkout_draft_line SET last_seen_total_minor = ${total.amountMinor - 1}
                WHERE position = 1`;
      expect(await expressOf(connection, token, "details")).toEqual({
        step: "details",
        express: null,
      });
    });
  });

  /** A 10 % code, live from yesterday (fixtures only). */
  async function tenPercent(tx: Tx, text: string): Promise<void> {
    await tx.unsafe("RESET ROLE");
    await tx`
      INSERT INTO discount_code (code, code_normalised, campaign_label, kind, percent_bp,
                                 starts_at, max_redemptions, max_per_email)
      VALUES (${text}, ${text}, 'Fixture campaign', 'percent', 1000,
              ${at(-DAY).toISOString()}::timestamptz, null, 1)`;
    await asApp(tx, { role: "system" });
  }

  const CODES_ON: DiscountFlagReader = () => Promise.resolve(true);
  const EXPRESS_OPEN = () => Promise.resolve(true);

  async function stepThree(connection: DraftConnection, token: string) {
    const screen = await checkoutScreen({
      locale: "pl",
      token,
      connection,
      flags: OPEN,
      expressFlags: EXPRESS_ON,
      discountFlag: CODES_ON,
      step: "details",
      now: () => at(2),
    });
    if (screen.kind !== "step") throw new Error(screen.kind);
    return screen;
  }

  it("TASK-448 (spec 047 §13 Q15 B): a code applied on step 3 before any detail is saved is the one total of the block, the sheet, the intent and the purchase", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, fake, total } = await basket(tx, 2);
      await tenPercent(tx, "POLONIA10");
      const apply = (expressOpen?: () => Promise<boolean>) =>
        runApplyDiscount(
          {
            ...ctx(connection, token, 2),
            discountFlag: CODES_ON,
            ...(expressOpen === undefined ? {} : { expressOpen }),
          },
          form({ code: "POLONIA10" }),
        );
      // Without the express panel, step 3 is not a place for a code: step 4 only, as before.
      expect(await apply()).toEqual({ kind: "elsewhere" });
      expect(await apply(() => Promise.resolve(false))).toEqual({
        kind: "elsewhere",
      });
      expect(await apply(EXPRESS_OPEN)).toMatchObject({
        kind: "notice",
        notice: { kind: "applied" },
      });

      const screen = await stepThree(connection, token);
      expect(screen.step).toBe("details");
      expect(screen.discountControl).toEqual({ lockedMinutes: null });
      expect(screen.discount?.code).toBe("POLONIA10");
      const off = screen.discount?.amount.amountMinor ?? 0;
      expect(off).toBe(Math.round(total.amountMinor / 10));
      const reduced = {
        amountMinor: total.amountMinor - off,
        currency: total.currency,
      };
      expect(screen.total).toEqual(reduced);
      // One sheet line per delivery, each less its own shares, summing to the reduced total.
      const lines = screen.lines.map((line) =>
        amountAfterShares(
          line.position,
          line.amount?.amountMinor ?? Number.NaN,
          screen.discount?.allocation ?? [],
        ),
      );
      expect(lines.reduce((sum, amount) => sum + amount, 0)).toBe(
        reduced.amountMinor,
      );

      // The full total is no longer the price: refused, nothing placed.
      expect(
        await runPayExpress(
          { ...ctx(connection, token, 3), discountFlag: CODES_ON },
          body(total),
        ),
      ).toMatchObject({ outcome: "refused", reason: "price_changed" });
      expect(fake.inputs).toEqual([]);

      const paid = await runPayExpress(
        { ...ctx(connection, token, 3), discountFlag: CODES_ON },
        body(reduced),
      );
      if (paid.outcome !== "pay") throw new Error(JSON.stringify(paid));
      const purchaseId = (await draftOf(connection, token)).purchaseId ?? "";
      const [purchase] = await tx<{ total_minor: string }[]>`
        SELECT total_minor::text FROM purchase WHERE id = ${purchaseId}`;
      expect(Number(purchase?.total_minor)).toBe(reduced.amountMinor);
      expect(fake.inputs.map((input) => input.amount.amountMinor)).toEqual([
        reduced.amountMinor,
      ]);
    });
  });

  it("TASK-448: removing the code on step 3 gives the full total back everywhere; with the panel's flags off, step 3 has no control", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, total } = await basket(tx, 1);
      await tenPercent(tx, "POLONIA10");
      const context = {
        ...ctx(connection, token, 2),
        discountFlag: CODES_ON,
        expressOpen: EXPRESS_OPEN,
      };
      await runApplyDiscount(context, form({ code: "POLONIA10" }));
      expect((await stepThree(connection, token)).total?.amountMinor).toBe(
        total.amountMinor - Math.round(total.amountMinor / 10),
      );
      expect(await runRemoveDiscount(context)).toMatchObject({
        kind: "notice",
      });
      const screen = await stepThree(connection, token);
      expect(screen.discount).toBeNull();
      expect(screen.total).toEqual(total);

      const closed = await checkoutScreen({
        locale: "pl",
        token,
        connection,
        flags: OPEN,
        expressFlags: () => Promise.resolve(false),
        discountFlag: CODES_ON,
        step: "details",
        now: () => at(2),
      });
      if (closed.kind !== "step") throw new Error(closed.kind);
      expect(closed.express).toBeNull();
      expect(closed.discountControl).toBeNull();
    });
  });

  it("AC-58: after a decline, the resumed step 4 has the buyer's email and name for Link", async () => {
    await rolledBack(sql(), async (tx) => {
      const { connection, token, total } = await basket(tx, 1);
      const paid = await runPayExpress(ctx(connection, token, 2), body(total));
      expect(paid.outcome).toBe("pay");
      const unpaid = await unpaidPurchase(ctx(connection, token, 3));
      expect(unpaid?.buyer).toEqual({
        email: PAYER.email,
        name: PAYER.name,
      });
    });
  });
});
