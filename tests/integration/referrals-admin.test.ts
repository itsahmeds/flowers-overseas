/**
 * Spec 050's admin half on a migrated PG16 scratch database (§10 T-37, T-38; AC-37, AC-38, and
 * AC-2's first-amounts case of the admin's "Set"; TASK-487), never the shared database.
 *
 * The fixture is 12 referrals: 8 in GBP (4 waiting, 2 rewarded, 1 void, 1 removed after a partial
 * refund) and 4 in PLN, waiting. The ledger rows are written directly, so each figure is known
 * before the read: GBP grants 3 × 500, one redeem of 200 with a release of 50, the removed
 * grant's 500 revoked, nothing expired; outstanding 350 + 500.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { OrderExecutor } from "../../src/modules/orders/index.ts";
import {
  adminDisableCode,
  adminVoidReferral,
  ensureReferralCode,
  referralList,
  referralMetrics,
  type ReferralsRange,
  resolveReferralCode,
  saveReferralSettings,
} from "../../src/modules/referrals/index.ts";
import { insertPlacedOrder } from "../fixtures/order-state.ts";
import * as make from "./support/rows.ts";
import { runnerOf } from "./support/sql-runner.ts";
import {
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
const JANUARY: ReferralsRange = {
  from: new Date("2027-01-01T00:00:00Z"),
  to: new Date("2027-02-01T00:00:00Z"),
  mode: "live",
};

type Status = "pending" | "rewarded" | "void" | "revoked";

interface Fixture {
  readonly referrerId: string;
  readonly codeId: string;
  readonly referrals: readonly { id: string; status: Status }[];
  readonly orderIds: readonly string[];
}

async function customer(tx: Tx, tag: string): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised) VALUES (${`${make.unique(tag)}@example.test`})
    RETURNING id`;
  return row?.id ?? "";
}

/** One purchase of one order of `total` in `currency`, placed in January. */
async function purchase(
  tx: Tx,
  countryId: string,
  customerId: string,
  currency: string,
  total: number,
): Promise<{ purchaseId: string; orderId: string }> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
    VALUES ('live', ${currency}, ${total}, 'en', ${customerId}) RETURNING id`;
  const purchaseId = row?.id ?? "";
  const orderId = await insertPlacedOrder(tx, {
    customerId,
    recipientId: await make.recipient(tx, customerId),
    countryId,
    mode: "live",
    currencyCode: currency,
    totalMinor: total,
    purchaseId,
  });
  return { purchaseId, orderId };
}

async function fixture(tx: Tx): Promise<Fixture> {
  const countryId = await make.country(tx, "PL");
  const referrerId = await customer(tx, "ref");
  const code = await ensureReferralCode(runnerOf(tx), referrerId, "GBP");
  const codeId = code?.id ?? "";
  type Planned = readonly [string, number, number, Status];
  const gbp = (status: Status): Planned => ["GBP", 3000, 500, status];
  const pln: Planned = ["PLN", 15000, 2500, "pending"];
  const plan: readonly Planned[] = [
    gbp("pending"),
    gbp("pending"),
    gbp("pending"),
    gbp("pending"),
    gbp("rewarded"),
    gbp("rewarded"),
    gbp("void"),
    gbp("revoked"),
    pln,
    pln,
    pln,
    pln,
  ];
  const referrals: { id: string; status: Status }[] = [];
  const orderIds: string[] = [];
  for (const [currency, total, reduction, status] of plan) {
    const friendId = await customer(tx, "friend");
    const { purchaseId, orderId } = await purchase(
      tx,
      countryId,
      friendId,
      currency,
      total,
    );
    const id = randomUUID();
    const ended = status === "void" || status === "revoked";
    await tx`
      INSERT INTO referral (id, referral_code_id, referrer_customer_id, friend_customer_id,
                            purchase_id, mode, currency_code, friend_reduction_minor,
                            min_order_minor, reward_minor, reward_currency_code, status,
                            end_reason, ended_at, rewarded_at, created_at)
      VALUES (${id}, ${codeId}, ${referrerId}, ${friendId}, ${purchaseId}, 'live', ${currency},
              ${reduction}, ${total}, 500, 'GBP', ${status},
              ${ended ? (status === "void" ? "admin" : "below_minimum") : null},
              ${ended ? PLACED : null}::timestamptz,
              ${status === "rewarded" || status === "revoked" ? PLACED : null}::timestamptz,
              ${PLACED}::timestamptz)`;
    await tx`
      INSERT INTO order_reduction (order_id, kind, source_id, amount_minor, currency_code)
      VALUES (${orderId}, 'referral_friend', ${id}, ${reduction}, ${currency})`;
    referrals.push({ id, status });
    orderIds.push(orderId);
  }
  // The removed referral's friend had 1000 refunded: kept 2000.
  const removedOrder = orderIds[7] ?? "";
  const [paid] = await tx<{ id: string; purchase_id: string }[]>`
    INSERT INTO payment (purchase_id, provider, provider_ref, status, method, amount_minor,
                         currency_code, livemode, capture_method, amount_captured_minor,
                         captured_at)
    SELECT o.purchase_id, 'stripe', ${make.unique("pi_")}, 'captured', 'card', 3000, 'GBP',
           true, 'automatic', 3000, ${PLACED}::timestamptz
      FROM "order" o WHERE o.id = ${removedOrder}
    RETURNING id, purchase_id`;
  await tx`
    INSERT INTO refund (payment_id, order_id, purchase_id, provider_ref, amount_minor,
                        currency_code, reason, status, requested_by, succeeded_at)
    VALUES (${paid?.id ?? ""}, ${removedOrder}, ${paid?.purchase_id ?? ""}, ${make.unique("re_")},
            1000, 'GBP', 'goodwill', 'succeeded', 'admin', now())`;

  // The ledger: three grants of 500 (the two rewarded, the removed one).
  const grants: string[] = [];
  for (const index of [4, 5, 7]) {
    const [grant] = await tx<{ id: string }[]>`
      INSERT INTO store_credit_grant (customer_id, mode, currency_code, amount_minor, source,
                                      referral_id, granted_at, expires_at)
      VALUES (${referrerId}, 'live', 'GBP', 500, 'referral', ${referrals[index]?.id ?? ""},
              '2027-01-12T00:00:00Z', '2027-07-13T00:00:00Z')
      RETURNING id`;
    grants.push(grant?.id ?? "");
  }
  const own = await purchase(tx, countryId, referrerId, "GBP", 4000);
  const movement = (grantId: string, kind: string, amount: number) => tx`
    INSERT INTO store_credit_movement (grant_id, currency_code, kind, amount_minor, order_id,
                                       purchase_id, actor, idempotency_key, occurred_at)
    VALUES (${grantId}, 'GBP', ${kind}, ${amount},
            ${kind === "revoke" ? null : own.orderId},
            ${kind === "revoke" ? null : own.purchaseId}, 'test', ${make.unique(kind)},
            '2027-01-15T00:00:00Z')`;
  await movement(grants[0] ?? "", "redeem", -200);
  await movement(grants[0] ?? "", "release", 50);
  await movement(grants[2] ?? "", "revoke", -500);
  return { referrerId, codeId, referrals, orderIds };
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
  `spec 050 referral admin${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let sql: Sql;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "referrals_admin");
      sql = scratch.sql;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-37 (AC-37): per currency exactly the fixture's figures, never added across currencies", async () => {
      await rolledBack(sql, async (tx) => {
        await fixture(tx);
        const metrics = await referralMetrics(runnerOf(tx), JANUARY, NOW);
        expect(metrics).toEqual([
          {
            currency: "GBP",
            purchases: { pending: 4, rewarded: 2, void: 1, revoked: 1 },
            revenueKeptMinor: 8 * 3000 - 1000,
            friendReductionsMinor: 8 * 500,
            creditGrantedMinor: 1500,
            grants: 3,
            creditRedeemedMinor: 150,
            redeemedOrders: 1,
            creditExpiredMinor: 0,
            creditRevokedMinor: 500,
            creditOutstandingMinor: 350 + 500,
          },
          {
            currency: "PLN",
            purchases: { pending: 4, rewarded: 0, void: 0, revoked: 0 },
            revenueKeptMinor: 4 * 15000,
            friendReductionsMinor: 4 * 2500,
            creditGrantedMinor: 0,
            grants: 0,
            creditRedeemedMinor: 0,
            redeemedOrders: 0,
            creditExpiredMinor: 0,
            creditRevokedMinor: 0,
            creditOutstandingMinor: 0,
          },
        ]);
        const pln = await referralMetrics(
          runnerOf(tx),
          { ...JANUARY, currency: "PLN" },
          NOW,
        );
        expect(pln.map((entry) => entry.currency)).toEqual(["PLN"]);
        const february = await referralMetrics(
          runnerOf(tx),
          {
            ...JANUARY,
            from: new Date("2027-02-01T00:00:00Z"),
            to: new Date("2027-02-08T00:00:00Z"),
          },
          NOW,
        );
        // Outside the range only the outstanding liability (as of now) remains.
        expect(
          february.map((entry) => [
            entry.currency,
            entry.creditOutstandingMinor,
          ]),
        ).toEqual([["GBP", 850]]);
      });
    });

    it("T-37 (AC-37): the render's reads are 4 statements for 12 and for 600 referrals", async () => {
      await rolledBack(sql, async (tx) => {
        const world = await fixture(tx);
        const small = counting(tx);
        await referralMetrics(small.executor, JANUARY, NOW);
        const listed = await referralList(small.executor, JANUARY);
        expect(listed).toHaveLength(12);
        expect(small.count()).toBe(4);

        await tx`
          WITH c AS (
            INSERT INTO customer (email_normalised)
            SELECT 'bulk' || g || '@example.test' FROM generate_series(1, 588) g RETURNING id),
          p AS (
            INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
            SELECT 'live', 'GBP', 3000, 'en', id FROM c RETURNING id, customer_id)
          INSERT INTO referral (referral_code_id, referrer_customer_id, friend_customer_id,
                                purchase_id, mode, currency_code, friend_reduction_minor,
                                min_order_minor, reward_minor, reward_currency_code, created_at)
          SELECT ${world.codeId}, ${world.referrerId}, p.customer_id, p.id, 'live', 'GBP', 500,
                 3000, 500, 'GBP', ${PLACED}::timestamptz FROM p`;
        const large = counting(tx);
        const metrics = await referralMetrics(large.executor, JANUARY, NOW);
        await referralList(large.executor, JANUARY);
        expect(large.count()).toBe(4);
        expect(metrics[0]?.purchases.pending).toBe(4 + 588);
      });
    });

    it("T-38 (AC-38): void a waiting referral with its reason audited; refused on a rewarded one; no order row changes", async () => {
      await rolledBack(sql, async (tx) => {
        const world = await fixture(tx);
        const ordersBefore = await tx`
          SELECT o.*, (SELECT json_agg(r ORDER BY r.id) FROM order_reduction r
                        WHERE r.order_id = o.id) AS reductions,
                 (SELECT json_agg(l ORDER BY l.id) FROM order_line l
                   WHERE l.order_id = o.id) AS lines
            FROM "order" o ORDER BY o.id`;
        const [pending, , , , rewarded] = await referralList(
          runnerOf(tx),
          JANUARY,
        ).then((items) =>
          [...items].sort(
            (a, b) =>
              world.referrals.findIndex((r) => r.id === a.id) -
              world.referrals.findIndex((r) => r.id === b.id),
          ),
        );
        const reason = "Same household, checked by phone";
        await tx`
          SELECT set_config('app.role', 'admin', true),
                 set_config('app.audit_action', 'referrals.void', true),
                 set_config('app.audit_reason', ${reason}, true)`;
        expect(
          await adminVoidReferral(
            runnerOf(tx),
            {
              referralId: rewarded?.id ?? "",
              reason,
              updatedAt: rewarded?.updatedAt ?? "",
            },
            NOW,
          ),
        ).toEqual({ ok: false, reason: "not_pending" });
        expect(
          await adminVoidReferral(
            runnerOf(tx),
            {
              referralId: pending?.id ?? "",
              reason,
              updatedAt: "2020-01-01T00:00:00.000Z",
            },
            NOW,
          ),
        ).toEqual({ ok: false, reason: "stale" });
        expect(
          await adminVoidReferral(
            runnerOf(tx),
            {
              referralId: pending?.id ?? "",
              reason,
              updatedAt: pending?.updatedAt ?? "",
            },
            NOW,
          ),
        ).toEqual({ ok: true });
        const [voided] = await tx<{ status: string; end_reason: string }[]>`
          SELECT status, end_reason FROM referral WHERE id = ${pending?.id ?? ""}`;
        expect(voided).toEqual({ status: "void", end_reason: "admin" });
        const audit = await tx<{ action: string; reason: string }[]>`
          SELECT action, reason FROM audit_log
           WHERE entity_table = 'referral' AND entity_id = ${pending?.id ?? ""}`;
        expect(audit).toEqual([{ action: "referrals.void", reason }]);
        const [rewardedRow] = await tx<{ status: string }[]>`
          SELECT status FROM referral WHERE id = ${rewarded?.id ?? ""}`;
        expect(rewardedRow?.status).toBe("rewarded");

        await tx`SELECT set_config('app.audit_action', 'referrals.disable_code', true)`;
        const code = await tx<{ code: string }[]>`
          SELECT code FROM referral_code WHERE id = ${world.codeId}`;
        expect(
          (await resolveReferralCode(runnerOf(tx), code[0]?.code ?? ""))
            ?.active,
        ).toBe(true);
        expect(
          await adminDisableCode(runnerOf(tx), {
            codeId: world.codeId,
            reason: "admin_abuse",
          }),
        ).toEqual({ ok: true });
        const [disabled] = await tx<
          { status: string; disabled_reason: string }[]
        >`SELECT status, disabled_reason FROM referral_code WHERE id = ${world.codeId}`;
        expect(disabled).toEqual({
          status: "disabled",
          disabled_reason: "admin_abuse",
        });
        // The landing sets a cookie only for an active code.
        expect(
          (await resolveReferralCode(runnerOf(tx), code[0]?.code ?? ""))
            ?.active,
        ).toBe(false);
        expect(
          await adminDisableCode(runnerOf(tx), {
            codeId: randomUUID(),
            reason: "admin_other",
          }),
        ).toEqual({ ok: false, reason: "not_found" });

        const ordersAfter = await tx`
          SELECT o.*, (SELECT json_agg(r ORDER BY r.id) FROM order_reduction r
                        WHERE r.order_id = o.id) AS reductions,
                 (SELECT json_agg(l ORDER BY l.id) FROM order_line l
                   WHERE l.order_id = o.id) AS lines
            FROM "order" o ORDER BY o.id`;
        expect(ordersAfter).toEqual(ordersBefore);
        const grants = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM store_credit_grant`;
        expect(grants[0]?.n).toBe(3);
      });
    });

    it("AC-2: a sold currency without amounts gets its first row from the admin's Set", async () => {
      await rolledBack(sql, async (tx) => {
        await tx`
          INSERT INTO currency (code, minor_unit_exponent) VALUES ('CZK', 2)
          ON CONFLICT (code) DO NOTHING`;
        const executor = runnerOf(tx);
        const first = {
          currency: "CZK",
          rewardMinor: 15000,
          minOrderMinor: 90000,
          updatedAt: "none",
        };
        expect(await saveReferralSettings(executor, first, null)).toEqual({
          ok: true,
        });
        expect(await saveReferralSettings(executor, first, null)).toEqual({
          ok: false,
          fieldErrors: { updatedAt: "changed since you opened the page" },
        });
        expect(
          await tx`SELECT reward_minor::int, min_order_minor::int FROM referral_setting WHERE currency_code = 'CZK'`,
        ).toEqual([{ reward_minor: 15000, min_order_minor: 90000 }]);
        expect(
          (
            await saveReferralSettings(
              executor,
              { ...first, currency: "GBP" },
              null,
            )
          ).ok,
        ).toBe(false);
      });
    });
  },
);
