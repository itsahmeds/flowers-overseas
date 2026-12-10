/**
 * Spec 050's reductions through the real checkout (§10 T-13, T-17, T-19, T-20, T-30 placement
 * halves; AC-13, AC-17, AC-19, AC-20, AC-30; TASK-485): a two-delivery basket started through the
 * start route and the step runners, switched to `test` mode with a recording payment step, the
 * friend's code from `fo_ref` on the step-4 screen, then `runPlaceOrder`, inside a transaction
 * that is rolled back. The flags, the clock and the buyer session are injected.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FX_SNAPSHOT_AS_OF } from "../../src/config/catalogue/fx.data.ts";
import { CHECKOUT_SAMPLES } from "../../src/config/checkout-samples.ts";
import {
  listProducts,
  listTiers,
  priceProjection,
  VatLineSchema,
  vatBreakdown,
} from "@/modules/catalog";
import {
  type CheckoutFlagReader,
  type DiscountFlagReader,
  type DraftConnection,
  type StepOutcome,
  type StepScreen,
  checkoutScreen,
  confirmationFor,
  draftTokenFromCookieHeader,
  nextDeliveryDate,
  registerPaymentStep,
  runBuyerStep,
  runCardStep,
  runPlaceOrder,
  runRecipientStep,
  startCheckout,
} from "@/modules/checkout";
import { runReferralChoice } from "@/modules/checkout/reductions";
import { ensureReferralCode, grantCredit } from "@/modules/referrals";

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
const CODES_ON: DiscountFlagReader = () => Promise.resolve(true);
const SAMPLE = CHECKOUT_SAMPLES.PL;
const DELIVERY_DATE =
  nextDeliveryDate("PL", new Date(T0.getTime() + 3 * DAY * 60_000)) ?? "";

let db: ScratchDatabase | undefined;

beforeAll(async () => {
  if (server.url !== undefined) {
    db = await scratchDatabase(server.url, "checkout_referrals");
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
  const display = (
    await priceProjection("pl", {
      productId: sku,
      tierKey,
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
        ...(token === null ? {} : { cookie: `fo_checkout=${token}` }),
      },
      body: new URLSearchParams({
        locale: "pl",
        countryIso: "PL",
        sku,
        tierKey,
        expectedTotalMinor: String(display.amountMinor),
        expectedCurrency: display.currency,
        then: "checkout",
      }).toString(),
    }),
    { now: () => T0, connection, flags: OPEN },
  );
  if (token !== null) return token;
  const started = draftTokenFromCookieHeader(
    response.headers.getSetCookie().find((c) => c.startsWith("fo_checkout=")),
  );
  if (started === null)
    throw new Error(`no basket: ${String(response.status)}`);
  return started;
}

function ctx(
  connection: DraftConnection,
  token: string,
  minutes = 1,
  discountFlag: DiscountFlagReader = CODES_ON,
) {
  return {
    locale: "pl",
    token,
    connection,
    flags: OPEN,
    discountFlag,
    now: () => at(minutes),
  };
}

function location(outcome: StepOutcome): string {
  if (outcome.kind !== "redirect") {
    throw new Error(`expected a redirect, got ${JSON.stringify(outcome)}`);
  }
  return outcome.location;
}

async function fill(connection: DraftConnection, token: string, lines: number) {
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
}

/** A basket of `lines` deliveries, filled to step 4. */
async function basket(
  connection: DraftConnection,
  lines: number,
): Promise<string> {
  let token = await add(connection, PRODUCT?.sku ?? "", TIER?.tierKey ?? "");
  for (let line = 2; line <= lines; line += 1) {
    token = await add(
      connection,
      SECOND?.sku ?? "",
      SECOND_TIER?.tierKey ?? "",
      token,
    );
  }
  await fill(connection, token, lines);
  return token;
}

/** Rows of the tables placement writes, as the superuser sees them. */
async function counts(tx: Tx): Promise<Record<string, number>> {
  await tx.unsafe("RESET ROLE");
  const [row] = await tx<Record<string, number>[]>`
    SELECT (SELECT count(*)::int FROM purchase) AS purchase,
           (SELECT count(*)::int FROM "order") AS orders,
           (SELECT count(*)::int FROM order_line) AS order_lines,
           (SELECT count(*)::int FROM order_event) AS events,
           (SELECT count(*)::int FROM outbox) AS outbox,
           (SELECT count(*)::int FROM payment) AS payments,
           (SELECT count(*)::int FROM order_discount) AS order_discounts,
           (SELECT count(*)::int FROM order_reduction) AS order_reductions,
           (SELECT count(*)::int FROM referral) AS referrals,
           (SELECT count(*)::int FROM store_credit_movement) AS movements`;
  await asApp(tx, { role: "system" });
  return row ?? {};
}

// The checkout's `test` mode: a registered test step, the Stripe flag (OPEN answers every flag
// on) and a test key; the step records nothing, so the orders stay `placed`.
registerPaymentStep({ mode: "test", authorise: async () => undefined });
process.env["STRIPE_SECRET_KEY"] = "sk_test_referrals_fixture";

let programmeOn = true;
const referralsFlag = () => Promise.resolve(programmeOn);

/** The referrer, their code, and the friend's offer at GBP-like amounts in PLN for the fixture. */
async function referrerWithCode(tx: Tx): Promise<{ id: string; code: string }> {
  await tx.unsafe("RESET ROLE");
  await tx`UPDATE referral_setting SET reward_minor = 500, min_order_minor = 3000
            WHERE currency_code = 'PLN'`;
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised, phone_e164)
    VALUES (${`ref-${randomUUID().slice(0, 8)}@example.test`}, '+447700900301') RETURNING id`;
  const code = await ensureReferralCode(runnerOf(tx), row?.id ?? "", "PLN");
  await asApp(tx, { role: "system" });
  return { id: row?.id ?? "", code: code?.code ?? "" };
}

async function reviewScreen(
  connection: DraftConnection,
  token: string,
  extra: { referralCookie?: string; sessionCustomerId?: string } = {},
): Promise<StepScreen> {
  const screen = await checkoutScreen({
    locale: "pl",
    token,
    step: "review",
    connection,
    flags: OPEN,
    discountFlag: CODES_ON,
    referralsFlag,
    now: () => at(2),
    ...extra,
  });
  if (screen.kind !== "step") throw new Error(`screen ${screen.kind}`);
  return screen;
}

function place(
  connection: DraftConnection,
  token: string,
  seen: { amountMinor: number; currency: string },
  sessionCustomerId: string | null = null,
) {
  return runPlaceOrder(
    { ...ctx(connection, token, 3), referralsFlag, sessionCustomerId },
    form({
      seenTotalMinor: String(seen.amountMinor),
      seenCurrency: seen.currency,
    }),
  );
}

const describeDb = server.url === undefined ? describe.skip : describe;

describeDb(`referral reductions at checkout (${server.reason})`, () => {
  const sql = (): Sql => {
    if (db === undefined) throw new Error("no scratch database");
    return db.sql;
  };

  it("AC-13, AC-19, T-13, T-19: the offer from fo_ref is in step 4's total and in every placed row", async () => {
    programmeOn = true;
    await rolledBack(sql(), async (tx) => {
      const connection = await seeded(tx);
      const referrer = await referrerWithCode(tx);
      const token = await basket(connection, 2);
      const screen = await reviewScreen(connection, token, {
        referralCookie: referrer.code.toLowerCase(),
      });
      const list = screen.lines.reduce(
        (sum, line) => sum + (line.totals?.total.amountMinor ?? 0),
        0,
      );
      expect(screen.reductions?.quote.friend?.kind).toBe("applied");
      expect(screen.total?.amountMinor).toBe(list - 500);
      const total = screen.total;
      if (total === null) throw new Error("no total");

      expect(location(await place(connection, token, total))).toBe(
        "/pl/checkout/done",
      );
      // Spec 050 §5.2 item 5 (TASK-582): the confirmation reads each delivery's reduction.
      const confirmed = await confirmationFor(token, at(3), connection);
      if (confirmed.kind !== "placed") throw new Error(confirmed.kind);

      await tx.unsafe("RESET ROLE");
      const orders = await tx<
        {
          id: string;
          buyer_total_minor: string;
          vat_breakdown: {
            rateBp: number;
            netMinor: number;
            vatMinor: number;
            grossMinor: number;
          }[];
          list_minor: string;
          reduction_minor: string;
          shares_minor: string;
          purchase_total: string;
        }[]
      >`
        SELECT o.id, o.buyer_total_minor::text, o.vat_breakdown,
               (SELECT sum(unit_retail_minor * qty)::text FROM order_line l WHERE l.order_id = o.id) AS list_minor,
               (SELECT sum(amount_minor)::text FROM order_reduction r WHERE r.order_id = o.id AND r.kind = 'referral_friend') AS reduction_minor,
               (SELECT sum(discount_minor)::text FROM order_line l WHERE l.order_id = o.id) AS shares_minor,
               p.total_minor::text AS purchase_total
          FROM "order" o JOIN purchase p ON p.id = o.purchase_id
         ORDER BY o.created_at, o.id`;
      expect(orders).toHaveLength(2);
      const shares = orders.map((order) => Number(order.reduction_minor));
      expect(shares.reduce((a, b) => a + b, 0)).toBe(500);
      // Keyed by order id: the confirmation is in basket order, `orders` in id order.
      expect(
        new Map(
          confirmed.deliveries.map((delivery) => [
            delivery.orderId,
            delivery.reductions,
          ]),
        ),
      ).toEqual(
        new Map(
          orders.map((order) => [
            order.id,
            [
              {
                kind: "referral_friend",
                labelKey: "checkout.reduction.friendOffer",
                amount: {
                  amountMinor: Number(order.reduction_minor),
                  currency: "PLN",
                },
              },
            ],
          ]),
        ),
      );
      for (const order of orders) {
        expect(Number(order.purchase_total)).toBe(total.amountMinor);
        expect(Number(order.shares_minor)).toBe(Number(order.reduction_minor));
        expect(Number(order.buyer_total_minor)).toBe(
          Number(order.list_minor) - Number(order.reduction_minor),
        );
        const lines = await tx<{ paid: string; rate: number }[]>`
          SELECT (unit_retail_minor * qty - discount_minor)::text AS paid, vat_rate_bp AS rate
            FROM order_line WHERE order_id = ${order.id} ORDER BY id`;
        expect(order.vat_breakdown).toEqual(
          vatBreakdown(
            lines.map((line) =>
              VatLineSchema.parse({
                rateBp: line.rate,
                grossMinor: Number(line.paid),
                currency: "PLN",
              }),
            ),
          ).map((split) => ({
            rateBp: split.rateBp,
            netMinor: split.netMinor,
            vatMinor: split.vatMinor,
            grossMinor: split.grossMinor,
          })),
        );
      }
      expect(
        await tx`SELECT status, friend_reduction_minor::int, min_order_minor::int,
                        reward_minor::int, reward_currency_code, mode FROM referral`,
      ).toEqual([
        {
          status: "pending",
          friend_reduction_minor: 500,
          min_order_minor: 3000,
          reward_minor: 500,
          reward_currency_code: "PLN",
          mode: "test",
        },
      ]);
      expect(
        await tx`SELECT count(*)::int AS n FROM order_line WHERE partner_payout_minor IS NOT NULL`,
      ).toEqual([{ n: 0 }]);
    });
  });

  it("AC-17, T-17: Remove offer takes it off step 4 and placement writes no referral", async () => {
    programmeOn = true;
    await rolledBack(sql(), async (tx) => {
      const connection = await seeded(tx);
      const referrer = await referrerWithCode(tx);
      const token = await basket(connection, 1);
      const offered = await reviewScreen(connection, token, {
        referralCookie: referrer.code,
      });
      expect(offered.reductions?.quote.reductionMinor).toBe(500);
      await runReferralChoice(ctx(connection, token, 2), {
        referralRemoved: true,
      });
      const screen = await reviewScreen(connection, token, {
        referralCookie: referrer.code,
      });
      expect(screen.reductions).toBeNull();
      const total = screen.total;
      if (total === null) throw new Error("no total");
      expect(total.amountMinor).toBe((offered.total?.amountMinor ?? 0) + 500);
      expect(location(await place(connection, token, total))).toBe(
        "/pl/checkout/done",
      );
      const after = await counts(tx);
      expect([after.referrals, after.order_reductions]).toEqual([0, 0]);
    });
  });

  it("AC-20, T-20: the programme switched off between step 4 and Pay writes nothing; the new total places", async () => {
    programmeOn = true;
    await rolledBack(sql(), async (tx) => {
      const connection = await seeded(tx);
      const referrer = await referrerWithCode(tx);
      const token = await basket(connection, 1);
      const seen = (
        await reviewScreen(connection, token, { referralCookie: referrer.code })
      ).total;
      if (seen === null) throw new Error("no total");
      const before = await counts(tx);
      programmeOn = false;
      // Spec 050 AC-20: the price-changed notice renders with both totals (TASK-486's state).
      expect(await place(connection, token, seen)).toEqual({
        kind: "render",
        state: {
          status: "reductions_changed",
          old: { amountMinor: seen.amountMinor, currency: "PLN" },
          new: { amountMinor: seen.amountMinor + 500, currency: "PLN" },
        },
      });
      expect(await counts(tx)).toEqual(before);
      const now = (await reviewScreen(connection, token)).total;
      if (now === null) throw new Error("no total");
      expect(now.amountMinor).toBe(seen.amountMinor + 500);
      expect(location(await place(connection, token, now))).toBe(
        "/pl/checkout/done",
      );
      programmeOn = true;
    });
  });

  it("AC-30, T-30: a signed-in buyer's credit is in the total by default and redeemed at placement", async () => {
    programmeOn = true;
    await rolledBack(sql(), async (tx) => {
      const connection = await seeded(tx);
      const referrer = await referrerWithCode(tx);
      await tx.unsafe("RESET ROLE");
      const [friend] = await tx<{ id: string }[]>`
        INSERT INTO customer (email_normalised) VALUES (${`f-${randomUUID().slice(0, 8)}@example.test`})
        RETURNING id`;
      const [purchase] = await tx<{ id: string }[]>`
        INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
        VALUES ('test', 'PLN', 0, 'pl', ${friend?.id ?? ""}) RETURNING id`;
      const referralId = randomUUID();
      const [code] = await tx<
        { id: string }[]
      >`SELECT id FROM referral_code WHERE customer_id = ${referrer.id}`;
      await tx`
        INSERT INTO referral (id, referral_code_id, referrer_customer_id, friend_customer_id,
                              purchase_id, mode, currency_code, friend_reduction_minor,
                              min_order_minor, reward_minor, reward_currency_code, status)
        VALUES (${referralId}, ${code?.id ?? ""}, ${referrer.id}, ${friend?.id ?? ""},
                ${purchase?.id ?? ""}, 'test', 'PLN', 500, 3000, 500, 'PLN', 'rewarded')`;
      await grantCredit(runnerOf(tx), {
        customerId: referrer.id,
        mode: "test",
        currency: "PLN",
        amountMinor: 500,
        grantedAt: at(0),
        expiresAt: at(60 * 24 * 180),
        source: { kind: "referral", referralId },
      });
      await asApp(tx, { role: "system" });
      const token = await basket(connection, 1);
      const plain = (await reviewScreen(connection, token)).total;
      const screen = await reviewScreen(connection, token, {
        sessionCustomerId: referrer.id,
      });
      if (plain === null || screen.total === null) throw new Error("no total");
      expect(screen.reductions?.quote.credit?.kind).toBe("applied");
      expect(screen.total.amountMinor).toBe(plain.amountMinor - 500);
      await runReferralChoice(ctx(connection, token, 2), { keepCredit: true });
      expect(
        (
          await reviewScreen(connection, token, {
            sessionCustomerId: referrer.id,
          })
        ).total,
      ).toEqual(plain);
      await runReferralChoice(ctx(connection, token, 2), { keepCredit: false });

      expect(
        location(await place(connection, token, screen.total, referrer.id)),
      ).toBe("/pl/checkout/done");
      await tx.unsafe("RESET ROLE");
      expect(
        await tx`SELECT kind, amount_minor::int FROM store_credit_movement ORDER BY occurred_at`,
      ).toEqual([{ kind: "redeem", amount_minor: -500 }]);
      expect(
        await tx`SELECT kind, amount_minor::int FROM order_reduction`,
      ).toEqual([{ kind: "store_credit", amount_minor: 500 }]);
      const [placed] = await tx<{ total: string }[]>`
        SELECT p.total_minor::text AS total FROM purchase p
         WHERE p.id <> ${purchase?.id ?? ""} ORDER BY p.created_at DESC LIMIT 1`;
      expect(Number(placed?.total)).toBe(screen.total.amountMinor);
    });
  });
});
