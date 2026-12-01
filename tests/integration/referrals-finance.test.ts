/**
 * Spec 050 §10 T-39 (AC-39; TASK-487): spec 030b's finance lines for referrals on a migrated PG16
 * scratch database, never the shared database.
 *
 * The fixture is AC-13's purchase: two GBP orders of list 3000 and 1500, the friend's 500 offer
 * split 333 and 167, so gross 2667 and 1333; one PLN referral of 15000 with a 2500 offer; one
 * order the referrer paid 4000 for with 150 of store credit (a 200 redeem and a 50 release); one
 * order nobody referred. Outstanding: the GBP grant's 500 less 150, so 350; a PLN grant that
 * expired unspent before the range counts for nothing. Every read runs as
 * `app_web` with the admin role, as the finance pages do.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type FinanceRange,
  financeOrders,
  orderMoney,
  portfolioOverview,
} from "../../src/modules/admin/finance/index.ts";
import type { OrderExecutor } from "../../src/modules/orders/index.ts";
import {
  ensureReferralCode,
  referralFinance,
  referralMetrics,
  type ReferralsRange,
} from "../../src/modules/referrals/index.ts";
import { insertPlacedOrder } from "../fixtures/order-state.ts";
import * as make from "./support/rows.ts";
import { runnerOf } from "./support/sql-runner.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const NOW = new Date("2027-01-20T12:00:00Z");
const PLACED = "2027-01-10T10:00:00Z";
const ZONE = "UTC";
const JANUARY: FinanceRange = {
  from: "2027-01-01",
  to: "2027-01-31",
  basis: "paid",
  mode: "live",
};
const JANUARY_INSTANTS: ReferralsRange = {
  from: new Date("2027-01-01T00:00:00Z"),
  to: new Date("2027-02-01T00:00:00Z"),
  mode: "live",
};

interface World {
  readonly referredOrders: readonly string[];
  readonly firstOrder: string;
  readonly creditOrder: string;
  readonly plainOrder: string;
}

async function customer(tx: Tx, tag: string): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised) VALUES (${`${make.unique(tag)}@example.test`})
    RETURNING id`;
  return row?.id ?? "";
}

/** A paid purchase of orders with these totals (already reduced), captured on `PLACED`. */
async function paidPurchase(
  tx: Tx,
  countryId: string,
  customerId: string,
  currency: string,
  totals: readonly number[],
): Promise<{ purchaseId: string; orderIds: string[] }> {
  const sum = totals.reduce((acc, total) => acc + total, 0);
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
    VALUES ('live', ${currency}, ${sum}, 'en', ${customerId}) RETURNING id`;
  const purchaseId = row?.id ?? "";
  const orderIds: string[] = [];
  for (const total of totals) {
    orderIds.push(
      await insertPlacedOrder(tx, {
        customerId,
        recipientId: await make.recipient(tx, customerId),
        countryId,
        mode: "live",
        currencyCode: currency,
        totalMinor: total,
        purchaseId,
      }),
    );
  }
  await tx`
    INSERT INTO payment (purchase_id, provider, provider_ref, status, method, amount_minor,
                         currency_code, livemode, capture_method, amount_captured_minor,
                         captured_at)
    VALUES (${purchaseId}, 'stripe', ${make.unique("pi_")}, 'captured', 'card', ${sum},
            ${currency}, true, 'automatic', ${sum}, ${PLACED}::timestamptz)`;
  return { purchaseId, orderIds };
}

async function referral(
  tx: Tx,
  codeId: string,
  referrerId: string,
  friendId: string,
  purchaseId: string,
  currency: string,
  reductions: readonly (readonly [string, number])[],
): Promise<string> {
  const id = randomUUID();
  const offer = reductions.reduce((acc, [, amount]) => acc + amount, 0);
  await tx`
    INSERT INTO referral (id, referral_code_id, referrer_customer_id, friend_customer_id,
                          purchase_id, mode, currency_code, friend_reduction_minor,
                          min_order_minor, reward_minor, reward_currency_code, status,
                          rewarded_at, created_at)
    VALUES (${id}, ${codeId}, ${referrerId}, ${friendId}, ${purchaseId}, 'live', ${currency},
            ${offer}, 3000, 500, 'GBP', 'rewarded', ${PLACED}::timestamptz,
            ${PLACED}::timestamptz)`;
  for (const [orderId, amount] of reductions) {
    await tx`
      INSERT INTO order_reduction (order_id, kind, source_id, amount_minor, currency_code)
      VALUES (${orderId}, 'referral_friend', ${id}, ${amount}, ${currency})`;
  }
  return id;
}

async function fixture(tx: Tx): Promise<World> {
  const countryId = await make.country(tx, "PL");
  const referrerId = await customer(tx, "ref");
  const code = await ensureReferralCode(runnerOf(tx), referrerId, "GBP");
  const codeId = code?.id ?? "";

  const friend = await customer(tx, "friend");
  const gbp = await paidPurchase(tx, countryId, friend, "GBP", [2667, 1333]);
  const [firstOrder = "", secondOrder = ""] = gbp.orderIds;
  const gbpReferral = await referral(
    tx,
    codeId,
    referrerId,
    friend,
    gbp.purchaseId,
    "GBP",
    [
      [firstOrder, 333],
      [secondOrder, 167],
    ],
  );

  const plnFriend = await customer(tx, "friend");
  const pln = await paidPurchase(tx, countryId, plnFriend, "PLN", [12500]);
  const plnReferral = await referral(
    tx,
    codeId,
    referrerId,
    plnFriend,
    pln.purchaseId,
    "PLN",
    [[pln.orderIds[0] ?? "", 2500]],
  );
  // A PLN grant from before the range that expired unspent: no liability any more.
  await tx`
    INSERT INTO store_credit_grant (customer_id, mode, currency_code, amount_minor, source,
                                    referral_id, granted_at, expires_at)
    VALUES (${referrerId}, 'live', 'PLN', 2500, 'referral', ${plnReferral},
            '2026-06-01T00:00:00Z', '2026-12-01T00:00:00Z')`;

  // The referrer's credit: granted for the GBP referral, 200 spent on an order, 50 given back.
  const [grant] = await tx<{ id: string }[]>`
    INSERT INTO store_credit_grant (customer_id, mode, currency_code, amount_minor, source,
                                    referral_id, granted_at, expires_at)
    VALUES (${referrerId}, 'live', 'GBP', 500, 'referral', ${gbpReferral},
            '2027-01-12T00:00:00Z', '2027-07-12T00:00:00Z')
    RETURNING id`;
  const own = await paidPurchase(tx, countryId, referrerId, "GBP", [3850]);
  const creditOrder = own.orderIds[0] ?? "";
  for (const [kind, amount] of [
    ["redeem", -200],
    ["release", 50],
  ] as const) {
    await tx`
      INSERT INTO store_credit_movement (grant_id, currency_code, kind, amount_minor, order_id,
                                         purchase_id, actor, idempotency_key, occurred_at)
      VALUES (${grant?.id ?? ""}, 'GBP', ${kind}, ${amount}, ${creditOrder}, ${own.purchaseId},
              'test', ${make.unique(kind)}, '2027-01-15T00:00:00Z')`;
  }
  await tx`
    INSERT INTO order_reduction (order_id, kind, source_id, amount_minor, currency_code)
    VALUES (${creditOrder}, 'store_credit', ${referrerId}, 150, 'GBP')`;

  const plain = await paidPurchase(
    tx,
    countryId,
    await customer(tx, "plain"),
    "GBP",
    [4500],
  );
  return {
    referredOrders: [...gbp.orderIds, ...pln.orderIds],
    firstOrder,
    creditOrder,
    plainOrder: plain.orderIds[0] ?? "",
  };
}

/** The fixture, then the admin's session as the finance pages run it (`app_web`, RLS on). */
async function adminFixture(tx: Tx): Promise<World> {
  const world = await fixture(tx);
  await asApp(tx, { role: "admin" });
  return world;
}

/** An executor that counts the statements it runs. */
function counting(tx: Tx): { executor: OrderExecutor; count: () => number } {
  const inner = runnerOf(tx);
  let n = 0;
  return {
    executor: {
      execute: (query) => {
        n += 1;
        return inner.execute(query);
      },
    },
    count: () => n,
  };
}

describe.skipIf(server.url === undefined)(
  `spec 050 finance lines${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let sql: Sql;

    beforeAll(async () => {
      scratch = await scratchDatabase(
        server.url as string,
        "referrals_finance",
      );
      sql = scratch.sql;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-39 (AC-39): AC-13's first order shows list price 3000, friend offer 333, gross 2667, and the margin is unchanged from gross down", async () => {
      await rolledBack(sql, async (tx) => {
        const world = await adminFixture(tx);
        const money = await orderMoney(
          runnerOf(tx),
          world.firstOrder,
          ZONE,
          NOW,
        );
        expect(money?.listPriceMinor).toBe(3000n);
        expect(money?.friendOfferMinor).toBe(333n);
        expect(money?.storeCreditMinor).toBe(0n);
        expect(money?.grossMinor).toBe(2667n);

        const credit = await orderMoney(
          runnerOf(tx),
          world.creditOrder,
          ZONE,
          NOW,
        );
        expect(credit?.listPriceMinor).toBe(4000n);
        expect(credit?.storeCreditMinor).toBe(150n);
        expect(credit?.friendOfferMinor).toBe(0n);

        // From gross down: the same output once the reduction rows are gone.
        await tx.unsafe("RESET ROLE");
        await tx`DELETE FROM order_reduction WHERE order_id = ${world.firstOrder}`;
        await asApp(tx, { role: "admin" });
        const bare = await orderMoney(
          runnerOf(tx),
          world.firstOrder,
          ZONE,
          NOW,
        );
        expect(bare?.listPriceMinor).toBe(2667n);
        expect({ ...bare, listPriceMinor: 0n, friendOfferMinor: 0n }).toEqual({
          ...money,
          listPriceMinor: 0n,
          friendOfferMinor: 0n,
        });
      });
    });

    it("T-39 (AC-39): the overview's referral cost and outstanding per currency equal /admin/referrals' figures", async () => {
      await rolledBack(sql, async (tx) => {
        await adminFixture(tx);
        const metrics = await referralMetrics(
          runnerOf(tx),
          JANUARY_INSTANTS,
          NOW,
        );
        const overview = await portfolioOverview(
          runnerOf(tx),
          JANUARY,
          ZONE,
          NOW,
        );
        expect(overview.referrals).toEqual([
          {
            currency: "GBP",
            referralCostMinor: 500n + 150n,
            creditOutstandingMinor: 350n,
          },
          {
            currency: "PLN",
            referralCostMinor: 2500n,
            creditOutstandingMinor: 0n,
          },
        ]);
        expect(
          overview.referrals.map((entry) => [
            entry.currency,
            entry.referralCostMinor,
            entry.creditOutstandingMinor,
          ]),
        ).toEqual(
          metrics.map((entry) => [
            entry.currency,
            BigInt(entry.friendReductionsMinor + entry.creditRedeemedMinor),
            BigInt(entry.creditOutstandingMinor),
          ]),
        );
        // A range with no referral activity keeps only the liability, as /admin/referrals does.
        const february = await referralFinance(
          runnerOf(tx),
          {
            ...JANUARY_INSTANTS,
            from: new Date("2027-02-01T00:00:00Z"),
            to: new Date("2027-02-08T00:00:00Z"),
          },
          NOW,
        );
        expect(february).toEqual([
          {
            currency: "GBP",
            referralCostMinor: 0n,
            creditOutstandingMinor: 350n,
          },
        ]);
      });
    });

    it("T-39 (AC-39): the Referred filter lists exactly the referred orders", async () => {
      await rolledBack(sql, async (tx) => {
        const world = await adminFixture(tx);
        const { orders } = await financeOrders(
          runnerOf(tx),
          JANUARY,
          ZONE,
          NOW,
        );
        expect(orders).toHaveLength(5);
        expect(
          orders
            .filter((order) => order.referred)
            .map((order) => order.orderId)
            .sort(),
        ).toEqual([...world.referredOrders].sort());
        expect(
          orders.find((order) => order.orderId === world.plainOrder)?.referred,
        ).toBe(false);
      });
    });

    it("030b AC-22: the overview stays at 7 statements with the referral lines", async () => {
      await rolledBack(sql, async (tx) => {
        await adminFixture(tx);
        const counted = counting(tx);
        await portfolioOverview(counted.executor, JANUARY, ZONE, NOW);
        expect(counted.count()).toBe(7);
      });
    });
  },
);
