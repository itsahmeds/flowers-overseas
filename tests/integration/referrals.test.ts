/**
 * Spec 050's data half on a migrated PG16 scratch database (§10 T-01 seeds, T-02, T-03, T-04,
 * T-15 database half, T-21 raw insert, T-24 to T-29, T-34 to T-36, T-43 erasure half, T-46;
 * AC-1 to AC-4, AC-15, AC-21, AC-24 to AC-29, AC-34 to AC-36, AC-43, AC-46; TASK-484), never the
 * shared database.
 */
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readCatalogue } from "../../scripts/db-check-live.ts";
import { outboxTargets } from "../../src/modules/orders/index.ts";
import {
  CreditChangedError,
  applyReferralEvent,
  commitReferralReductions,
  ensureReferralCode,
  expireCredit,
  grantCredit,
  onCustomerErased,
  type ReferralQuote,
  referralSwitchReadiness,
  saveReferralSettings,
  redeemCredit,
  usableLots,
} from "../../src/modules/referrals/index.ts";
import { insertPlacedOrder, walkOrderTo } from "../fixtures/order-state.ts";
import * as make from "./support/rows.ts";
import { runnerOf } from "./support/sql-runner.ts";
import {
  MIGRATE_LOCK,
  asApp,
  pgFailure,
  probeLocalServer,
  rolledBack,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The migrate round trip below runs the real migration runner four runs (down to this migration, a refused down, a down, up). Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 2 170 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;

const MIGRATIONS = resolve(import.meta.dirname, "../../db/migrations");
const FORWARD = readdirSync(MIGRATIONS)
  .filter(
    (name) => /^\d{4}_.+\.sql$/u.test(name) && !name.endsWith(".down.sql"),
  )
  .sort();
const MINE = FORWARD.find((name) => name.endsWith("_referrals.sql")) ?? "";
const MY_VERSION = MINE.slice(0, 4);
const BEFORE = FORWARD[FORWARD.indexOf(MINE) - 1]?.slice(0, 4) ?? "";

const NOW = new Date("2026-08-31T10:00:00Z");

interface World {
  readonly countryId: string;
  readonly referrerId: string;
  readonly friendId: string;
  readonly codeId: string;
  readonly purchaseId: string;
  readonly orderIds: readonly string[];
  readonly referralId: string;
}

async function customer(
  tx: Tx,
  email: string,
  phone: string | null = null,
): Promise<string> {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised, phone_e164) VALUES (${email}, ${phone}) RETURNING id`;
  return row?.id ?? "";
}

/** A purchase of `totals` (one order each) for `customerId`, in GBP. */
async function purchaseOf(
  tx: Tx,
  countryId: string,
  customerId: string,
  totals: readonly number[],
  mode: "test" | "live" = "live",
): Promise<{ purchaseId: string; orderIds: string[] }> {
  const [purchase] = await tx<{ id: string }[]>`
    INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
    VALUES (${mode}, 'GBP', ${totals.reduce((a, b) => a + b, 0)}, 'en', ${customerId})
    RETURNING id`;
  const purchaseId = purchase?.id ?? "";
  const recipientId = await make.recipient(tx, customerId);
  const orderIds: string[] = [];
  for (const total of totals) {
    orderIds.push(
      await insertPlacedOrder(tx, {
        customerId,
        recipientId,
        countryId,
        mode,
        currencyCode: "GBP",
        totalMinor: total,
        purchaseId,
      }),
    );
  }
  return { purchaseId, orderIds };
}

/** A referrer, a friend with a purchase of 2667 + 1333 (AC-13's charged amounts), a referral. */
async function world(
  tx: Tx,
  options: {
    readonly totals?: readonly number[];
    readonly mode?: "test" | "live";
  } = {},
): Promise<World> {
  const countryId = await make.country(tx, "PL");
  const referrerId = await customer(
    tx,
    `${make.unique("ref")}@example.test`,
    "+447700900001",
  );
  const friendId = await customer(
    tx,
    `${make.unique("friend")}@example.test`,
    "+447700900002",
  );
  const code = await ensureReferralCode(runnerOf(tx), referrerId, "GBP");
  const { purchaseId, orderIds } = await purchaseOf(
    tx,
    countryId,
    friendId,
    options.totals ?? [2667, 1333],
    options.mode ?? "live",
  );
  const referralId = randomUUID();
  await tx`
    INSERT INTO referral (id, referral_code_id, referrer_customer_id, friend_customer_id,
                          purchase_id, mode, currency_code, friend_reduction_minor,
                          min_order_minor, reward_minor, reward_currency_code)
    VALUES (${referralId}, ${code?.id ?? ""}, ${referrerId}, ${friendId}, ${purchaseId},
            ${options.mode ?? "live"}, 'GBP', 500, 3000, 500, 'GBP')`;
  return {
    countryId,
    referrerId,
    friendId,
    codeId: code?.id ?? "",
    purchaseId,
    orderIds,
    referralId,
  };
}

const alerts: string[] = [];
const deps = {
  now: () => NOW,
  alert: (name: string) => void alerts.push(name),
};

async function event(
  tx: Tx,
  orderId: string,
  type: string,
  now = NOW,
): Promise<void> {
  await applyReferralEvent(
    runnerOf(tx),
    { orderId, type: type as never },
    { ...deps, now: () => now },
  );
}

async function referralState(tx: Tx, id: string) {
  const [row] = await tx<{ status: string; end_reason: string | null }[]>`
    SELECT status, end_reason FROM referral WHERE id = ${id}`;
  return row;
}

async function grantsOf(tx: Tx, customerId: string) {
  return tx<
    {
      id: string;
      amount_minor: string;
      expires_at: Date;
      source: string;
      mode: string;
    }[]
  >`
    SELECT id, amount_minor, expires_at, source, mode FROM store_credit_grant
     WHERE customer_id = ${customerId} ORDER BY granted_at, id`;
}

async function remaining(tx: Tx, grantId: string): Promise<number> {
  const [row] = await tx<{ r: string }[]>`
    SELECT remaining_minor AS r FROM store_credit_balance WHERE grant_id = ${grantId}`;
  return Number(row?.r);
}

async function payment(
  tx: Tx,
  purchaseId: string,
  amount: number,
  hmac: string | null,
) {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO payment (purchase_id, provider, provider_ref, status, method, amount_minor,
                         currency_code, livemode, capture_method, amount_captured_minor,
                         captured_at, card_fingerprint_hmac)
    VALUES (${purchaseId}, 'stripe', ${make.unique("pi_")}, 'captured', 'card', ${amount}, 'GBP',
            true, 'automatic', ${amount}, ${NOW.toISOString()}::timestamptz, ${hmac})
    RETURNING id`;
  return row?.id ?? "";
}

async function refund(
  tx: Tx,
  paymentId: string,
  w: World,
  orderId: string,
  amount: number,
) {
  await tx`
    INSERT INTO refund (payment_id, order_id, purchase_id, provider_ref, amount_minor,
                        currency_code, reason, status, requested_by, succeeded_at)
    VALUES (${paymentId}, ${orderId}, ${w.purchaseId}, ${make.unique("re_")}, ${amount}, 'GBP',
            'goodwill', 'succeeded', 'admin', now())`;
}

describe.skipIf(server.url === undefined)(
  `spec 050 referral data${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let sql: Sql;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "referrals");
      sql = scratch.sql;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-01 (AC-1): the seeds and the flag, off", async () => {
      expect(
        await sql`SELECT currency_code, reward_minor::int, min_order_minor::int
                    FROM referral_setting ORDER BY currency_code`,
      ).toEqual([
        { currency_code: "EUR", reward_minor: 600, min_order_minor: 3500 },
        { currency_code: "GBP", reward_minor: 500, min_order_minor: 3000 },
        { currency_code: "PLN", reward_minor: 2500, min_order_minor: 15000 },
      ]);
      expect(
        await sql`SELECT credit_valid_months, max_rewards_per_referrer, max_credit_share_bp,
                         cookie_days, max_friend_uses_per_code_day FROM referral_programme`,
      ).toEqual([
        {
          credit_valid_months: 6,
          max_rewards_per_referrer: 10,
          max_credit_share_bp: 5000,
          cookie_days: 30,
          max_friend_uses_per_code_day: 20,
        },
      ]);
      expect(
        await sql`SELECT enabled_default FROM feature_flag WHERE key = 'referrals.enabled'`,
      ).toEqual([{ enabled_default: false }]);
    });

    it("T-46 (AC-46): partner, customer and public read no row and insert none", async () => {
      const tables = [
        "referral_programme",
        "referral_setting",
        "referral_code",
        "referral",
        "store_credit_grant",
        "store_credit_movement",
        "order_reduction",
        "store_credit_balance",
      ];
      for (const role of ["partner", "customer", "public"]) {
        await rolledBack(sql, async (tx) => {
          await asApp(tx, { role, userId: randomUUID() });
          for (const table of tables) {
            const rows = await tx.unsafe(`SELECT 1 FROM ${table}`);
            expect([table, rows.length]).toEqual([table, 0]);
          }
          const failure = await pgFailure(
            tx,
            (sp) =>
              sp`INSERT INTO referral_setting (currency_code, reward_minor, min_order_minor)
               VALUES ('USD', 100, 200)`,
          );
          expect(failure.code).toBe("42501");
        });
      }
    });

    it("T-15 (AC-15): email_match_key folds case, +tag and Gmail dots", async () => {
      const [row] = await sql<{ a: string; b: string; c: string }[]>`
        SELECT email_match_key('Anna.Nowak+flowers@gmail.com') AS a,
               email_match_key('annanowak@googlemail.com') AS b,
               email_match_key(' Anna.Nowak+x@Example.com ') AS c`;
      expect(row).toEqual({
        a: "annanowak@gmail.com",
        b: "annanowak@gmail.com",
        c: "anna.nowak@example.com",
      });
    });

    it("T-04 (AC-4): one code per customer, repeated, concurrent, clashing; none when redacted", async () => {
      const ids = await sql.begin(async (tx) => {
        const a = await customer(tx, `${make.unique("c")}@example.test`);
        const b = await customer(tx, `${make.unique("c")}@example.test`);
        return { a, b };
      });
      const runs = await Promise.all(
        [1, 2].map(() =>
          sql.begin((tx) => ensureReferralCode(runnerOf(tx), ids.a, "GBP")),
        ),
      );
      const again = await sql.begin((tx) =>
        ensureReferralCode(runnerOf(tx), ids.a, "GBP"),
      );
      expect(new Set([...runs, again].map((code) => code?.code)).size).toBe(1);
      expect(again?.code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/u);
      expect(again?.currency).toBe("GBP");
      expect(
        (
          await sql`SELECT count(*)::int AS n FROM referral_code WHERE customer_id = ${ids.a}`
        )[0],
      ).toEqual({ n: 1 });

      // A forced clash: the first draw is A's code, the second is free.
      const taken = again?.code ?? "";
      const draws = [
        Buffer.from(
          taken
            .split("")
            .map((ch) => "0123456789ABCDEFGHJKMNPQRSTVWXYZ".indexOf(ch)),
        ),
        Buffer.alloc(8, 1),
      ];
      const clashed = await sql.begin((tx) =>
        ensureReferralCode(
          runnerOf(tx),
          ids.b,
          "GBP",
          () => draws.shift() ?? Buffer.alloc(8, 2),
        ),
      );
      expect(clashed?.code).toBe("11111111");

      await rolledBack(sql, async (tx) => {
        const c = await customer(tx, `${make.unique("c")}@example.test`);
        await tx`UPDATE customer SET redacted = true, redacted_at = now() WHERE id = ${c}`;
        expect(await ensureReferralCode(runnerOf(tx), c, "GBP")).toBeNull();
      });
    });

    it("T-21 (AC-21): a second live referral for one friend is refused by referral_friend_once", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx);
        const other = await purchaseOf(tx, w.countryId, w.friendId, [4000]);
        const failure = await pgFailure(
          tx,
          (sp) =>
            sp`INSERT INTO referral (referral_code_id, referrer_customer_id, friend_customer_id,
                                   purchase_id, mode, currency_code, friend_reduction_minor,
                                   min_order_minor, reward_minor, reward_currency_code)
             VALUES (${w.codeId}, ${w.referrerId}, ${w.friendId}, ${other.purchaseId}, 'live',
                     'GBP', 500, 3000, 500, 'GBP')`,
        );
        expect(failure.constraint).toBe("referral_friend_once");
      });
    });

    it("T-24, T-25 (AC-24, AC-25): delivery grants once; replay and the second order add nothing; no order event", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx);
        const [first, second] = w.orderIds as [string, string];
        for (const status of [
          "paid_unrouted",
          "routed",
          "accepted",
          "paid",
          "in_production",
          "out_for_delivery",
        ]) {
          await walkOrderTo(tx, first, status);
          await event(tx, first, "order.captured");
          expect(await grantsOf(tx, w.referrerId)).toEqual([]);
        }
        await walkOrderTo(tx, first, "delivered");
        const events = async () =>
          (
            await tx<
              { n: number }[]
            >`SELECT count(*)::int AS n FROM order_event`
          )[0]?.n;
        const before = await events();
        await event(tx, first, "order.delivered");
        await event(tx, first, "order.delivered");
        expect(await events()).toBe(before);
        await walkOrderTo(tx, second, "delivered");
        await event(tx, second, "order.delivered");
        const grants = await grantsOf(tx, w.referrerId);
        expect(
          grants.map((g) => [
            g.amount_minor,
            g.source,
            g.mode,
            g.expires_at.toISOString(),
          ]),
        ).toEqual([["500", "referral", "live", "2027-03-01T00:00:00.000Z"]]);
        expect(await referralState(tx, w.referralId)).toEqual({
          status: "rewarded",
          end_reason: null,
        });
      });
    });

    it("T-24 (AC-24): a test purchase grants in test mode; a demo order has no referrals row", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx, { mode: "test" });
        await walkOrderTo(tx, w.orderIds[0] ?? "", "delivered");
        await event(tx, w.orderIds[0] ?? "", "order.delivered");
        expect((await grantsOf(tx, w.referrerId)).map((g) => g.mode)).toEqual([
          "test",
        ]);
      });
      expect(
        outboxTargets("order.delivered", "demo").map((t) => t.name),
      ).not.toContain("referrals");
      expect(
        outboxTargets("order.delivered", "live").map((t) => t.name),
      ).toContain("referrals");
    });

    it("T-26 (AC-26): unpaid, cancelled, self-referral card and repeat card each void; delivery then grants nothing", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx);
        await walkOrderTo(tx, w.orderIds[0] ?? "", "abandoned");
        await event(tx, w.orderIds[0] ?? "", "order.abandoned");
        expect(await referralState(tx, w.referralId)).toEqual({
          status: "void",
          end_reason: "purchase_not_paid",
        });
      });
      await rolledBack(sql, async (tx) => {
        const w = await world(tx, { totals: [4000] });
        await walkOrderTo(tx, w.orderIds[0] ?? "", "cancelled");
        await event(tx, w.orderIds[0] ?? "", "order.cancelled");
        expect(await referralState(tx, w.referralId)).toEqual({
          status: "void",
          end_reason: "purchase_cancelled",
        });
      });
      await rolledBack(sql, async (tx) => {
        alerts.length = 0;
        const w = await world(tx);
        const own = await purchaseOf(tx, w.countryId, w.referrerId, [3000]);
        const hmac = "a".repeat(64);
        await payment(tx, own.purchaseId, 3000, hmac);
        await payment(tx, w.purchaseId, 4000, hmac);
        await event(tx, w.orderIds[0] ?? "", "order.captured");
        await event(tx, w.orderIds[1] ?? "", "order.captured");
        expect(await referralState(tx, w.referralId)).toEqual({
          status: "void",
          end_reason: "self_referral_payment",
        });
        expect(alerts).toEqual(["referrals.self_referral_payment"]);
        await walkOrderTo(tx, w.orderIds[0] ?? "", "delivered");
        await event(tx, w.orderIds[0] ?? "", "order.delivered");
        expect(await grantsOf(tx, w.referrerId)).toEqual([]);
      });
      await rolledBack(sql, async (tx) => {
        alerts.length = 0;
        const w = await world(tx);
        const stranger = await customer(tx, `${make.unique("s")}@example.test`);
        const theirs = await purchaseOf(tx, w.countryId, stranger, [3000]);
        const hmac = "b".repeat(64);
        await payment(tx, theirs.purchaseId, 3000, hmac);
        await payment(tx, w.purchaseId, 4000, hmac);
        await event(tx, w.orderIds[0] ?? "", "order.captured");
        expect(await referralState(tx, w.referralId)).toEqual({
          status: "void",
          end_reason: "repeat_card",
        });
        expect(alerts).toEqual(["referrals.repeat_card"]);
      });
    });

    it("T-27 (AC-27): partial refunds keep the referral until kept + reduction falls under the minimum", async () => {
      for (const rewardedFirst of [false, true]) {
        await rolledBack(sql, async (tx) => {
          const w = await world(tx, { totals: [3500] });
          const orderId = w.orderIds[0] ?? "";
          const paymentId = await payment(tx, w.purchaseId, 3500, null);
          await walkOrderTo(tx, orderId, "delivered");
          if (rewardedFirst) await event(tx, orderId, "order.delivered");
          await refund(tx, paymentId, w, orderId, 400);
          await event(tx, orderId, "order.refunded_partial");
          expect((await referralState(tx, w.referralId))?.status).toBe(
            rewardedFirst ? "rewarded" : "pending",
          );
          await refund(tx, paymentId, w, orderId, 700);
          await event(tx, orderId, "order.refunded_partial");
          expect(await referralState(tx, w.referralId)).toEqual(
            rewardedFirst
              ? { status: "revoked", end_reason: "below_minimum" }
              : { status: "void", end_reason: "below_minimum" },
          );
          if (rewardedFirst) {
            const [grant] = await grantsOf(tx, w.referrerId);
            expect(await remaining(tx, grant?.id ?? "")).toBe(0);
          }
        });
      }
    });

    it("T-28 (AC-28): a full refund after 300 of 500 is spent revokes 200; after 500 nothing", async () => {
      for (const [spent, revoked] of [
        [300, 200],
        [500, null],
      ] as const) {
        await rolledBack(sql, async (tx) => {
          const w = await world(tx, { totals: [4000] });
          const orderId = w.orderIds[0] ?? "";
          const paymentId = await payment(tx, w.purchaseId, 4000, null);
          await walkOrderTo(tx, orderId, "delivered");
          await event(tx, orderId, "order.delivered");
          const [grant] = await grantsOf(tx, w.referrerId);
          const own = await purchaseOf(tx, w.countryId, w.referrerId, [3000]);
          await redeemCredit(runnerOf(tx), {
            lots: await usableLots(runnerOf(tx), {
              customerId: w.referrerId,
              mode: "live",
              now: NOW,
              lock: true,
            }),
            currency: "GBP",
            purchaseId: own.purchaseId,
            orders: [{ orderId: own.orderIds[0] ?? "", amountMinor: spent }],
          });
          await refund(tx, paymentId, w, orderId, 4000);
          await walkOrderTo(tx, orderId, "refunded_full");
          await event(tx, orderId, "order.refunded_full");
          const revokes = await tx<{ amount_minor: string }[]>`
            SELECT amount_minor FROM store_credit_movement WHERE grant_id = ${grant?.id ?? ""} AND kind = 'revoke'`;
          expect(revokes.map((r) => Number(r.amount_minor))).toEqual(
            revoked === null ? [] : [-revoked],
          );
          expect(await remaining(tx, grant?.id ?? "")).toBe(0);
          expect(
            (
              await tx`SELECT 1 FROM refund WHERE purchase_id = ${own.purchaseId}`
            ).length,
          ).toBe(0);
        });
      }
    });

    it("T-29 (AC-29): the 11th friend's referral is written void, referrer_cap", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx);
        for (let index = 0; index < 9; index += 1) {
          const friend = await customer(tx, `${make.unique("f")}@example.test`);
          const p = await purchaseOf(tx, w.countryId, friend, [4000]);
          await tx`
            INSERT INTO referral (referral_code_id, referrer_customer_id, friend_customer_id,
                                  purchase_id, mode, currency_code, friend_reduction_minor,
                                  min_order_minor, reward_minor, reward_currency_code)
            VALUES (${w.codeId}, ${w.referrerId}, ${friend}, ${p.purchaseId}, 'live', 'GBP',
                    500, 3000, 500, 'GBP')`;
        }
        const eleventh = await customer(tx, `${make.unique("f")}@example.test`);
        const p = await purchaseOf(tx, w.countryId, eleventh, [4000]);
        const quote: ReferralQuote = {
          friend: {
            kind: "applied",
            amountMinor: 500,
            codeId: w.codeId,
            referrerCustomerId: w.referrerId,
            minOrderMinor: 3000,
            rewardMinor: 500,
            rewardCurrency: "GBP",
          },
          credit: null,
          codeDropped: false,
          reductionMinor: 500,
          shares: [],
        };
        const referralId = randomUUID();
        await commitReferralReductions(runnerOf(tx), {
          quote,
          mode: "live",
          currency: "GBP",
          purchaseId: p.purchaseId,
          buyerCustomerId: eleventh,
          referralId,
          orders: [{ orderKey: 1, orderId: p.orderIds[0] ?? "" }],
          recipients: [],
        });
        expect(await referralState(tx, referralId)).toEqual({
          status: "void",
          end_reason: "referrer_cap",
        });
        await walkOrderTo(tx, p.orderIds[0] ?? "", "delivered");
        await event(tx, p.orderIds[0] ?? "", "order.delivered");
        expect(
          await tx`SELECT 1 FROM store_credit_grant WHERE referral_id = ${referralId}`,
        ).toEqual([]);
      });
    });

    it("T-34 (AC-34): usable through 2027-02-28T23:59:59Z, expired once at 2027-03-01T00:00Z", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx, { totals: [4000] });
        await walkOrderTo(tx, w.orderIds[0] ?? "", "delivered");
        await event(tx, w.orderIds[0] ?? "", "order.delivered");
        const lots = (now: string) =>
          usableLots(runnerOf(tx), {
            customerId: w.referrerId,
            mode: "live",
            now: new Date(now),
            lock: false,
          });
        expect(
          (await lots("2027-02-28T23:59:59Z")).map((lot) => lot.remainingMinor),
        ).toEqual([500]);
        expect(await lots("2027-03-01T00:00:00Z")).toEqual([]);
        expect(
          await expireCredit(runnerOf(tx), new Date("2027-02-28T23:59:59Z")),
        ).toBe(0);
        expect(
          await expireCredit(runnerOf(tx), new Date("2027-03-01T00:00:00Z")),
        ).toBe(1);
        expect(
          await expireCredit(runnerOf(tx), new Date("2027-03-01T00:00:00Z")),
        ).toBe(0);
        const [grant] = await grantsOf(tx, w.referrerId);
        expect(await remaining(tx, grant?.id ?? "")).toBe(0);
      });
    });

    it("T-35 (AC-35): abandoned releases; refunded in full restores once; partial restores nothing", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx, { totals: [4000] });
        await walkOrderTo(tx, w.orderIds[0] ?? "", "delivered");
        await event(tx, w.orderIds[0] ?? "", "order.delivered");
        const [grant] = await grantsOf(tx, w.referrerId);
        const spend = async (amount: number) => {
          const own = await purchaseOf(tx, w.countryId, w.referrerId, [3000]);
          await redeemCredit(runnerOf(tx), {
            lots: await usableLots(runnerOf(tx), {
              customerId: w.referrerId,
              mode: "live",
              now: NOW,
              lock: true,
            }),
            currency: "GBP",
            purchaseId: own.purchaseId,
            orders: [{ orderId: own.orderIds[0] ?? "", amountMinor: amount }],
          });
          return own.orderIds[0] ?? "";
        };
        const abandoned = await spend(200);
        await walkOrderTo(tx, abandoned, "abandoned");
        await event(tx, abandoned, "order.abandoned");
        await event(tx, abandoned, "order.abandoned");
        expect(await remaining(tx, grant?.id ?? "")).toBe(500);

        const refundedLater = new Date("2027-02-20T00:00:00Z");
        const refunded = await spend(300);
        await walkOrderTo(tx, refunded, "refunded_full");
        await event(tx, refunded, "order.refunded_full", refundedLater);
        await event(tx, refunded, "order.refunded_full", refundedLater);
        const partial = await spend(100);
        await event(tx, partial, "order.refunded_partial", refundedLater);
        const restores = (await grantsOf(tx, w.referrerId)).filter(
          (g) => g.source === "restore",
        );
        expect(
          restores.map((g) => [g.amount_minor, g.expires_at.toISOString()]),
        ).toEqual([["300", "2027-03-22T00:00:00.000Z"]]);
      });
    });

    it("T-36 (AC-36): two concurrent spends of the same 500 make one set of redeems; the ledger refuses the rest", async () => {
      const w = await sql.begin(async (tx) => {
        const made = await world(tx, { totals: [4000] });
        await walkOrderTo(tx, made.orderIds[0] ?? "", "delivered");
        await event(tx, made.orderIds[0] ?? "", "order.delivered");
        const a = await purchaseOf(tx, made.countryId, made.referrerId, [3000]);
        const b = await purchaseOf(tx, made.countryId, made.referrerId, [3000]);
        return { ...made, a, b };
      });
      const spend = (target: { purchaseId: string; orderIds: string[] }) =>
        sql.begin(async (tx) => {
          const lots = await usableLots(runnerOf(tx), {
            customerId: w.referrerId,
            mode: "live",
            now: NOW,
            lock: true,
          });
          await redeemCredit(runnerOf(tx), {
            lots,
            currency: "GBP",
            purchaseId: target.purchaseId,
            orders: [{ orderId: target.orderIds[0] ?? "", amountMinor: 500 }],
          });
        });
      const outcomes = await Promise.allSettled([spend(w.a), spend(w.b)]);
      expect(outcomes.map((o) => o.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      const rejected = outcomes.find((o) => o.status === "rejected");
      expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(
        CreditChangedError,
      );
      const [grant] = await sql<{ id: string }[]>`
        SELECT id FROM store_credit_grant WHERE customer_id = ${w.referrerId}`;
      expect(
        (
          await sql`SELECT count(*)::int AS n FROM store_credit_movement WHERE grant_id = ${grant?.id ?? ""} AND kind = 'redeem'`
        )[0],
      ).toEqual({ n: 1 });

      await rolledBack(sql, async (tx) => {
        const over = await pgFailure(tx, async (sp) => {
          await sp`
            INSERT INTO store_credit_movement (grant_id, currency_code, kind, amount_minor, actor, idempotency_key)
            VALUES (${grant?.id ?? ""}, 'GBP', 'revoke', -1, 'system:test', ${make.unique("k")})`;
          await sp`SET CONSTRAINTS store_credit_balance_check IMMEDIATE`;
        });
        expect(over.raised).toBe("STORE_CREDIT_BALANCE_OUT_OF_RANGE");
        const update = await pgFailure(
          tx,
          (sp) =>
            sp`UPDATE store_credit_grant SET amount_minor = 600 WHERE id = ${grant?.id ?? ""}`,
        );
        expect(update.raised).toBe("STORE_CREDIT_IMMUTABLE");
        const remove = await pgFailure(
          tx,
          (sp) =>
            sp`DELETE FROM store_credit_movement WHERE grant_id = ${grant?.id ?? ""}`,
        );
        expect(remove.raised).toBe("STORE_CREDIT_IMMUTABLE");
      });
    });

    it("T-43 (AC-43): erasing a referrer disables the code, revokes the remainder, voids pending", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx, { totals: [4000] });
        const other = await world(tx, { totals: [4000] });
        await tx`UPDATE referral SET referrer_customer_id = ${w.referrerId}, referral_code_id = ${w.codeId}
                  WHERE id = ${other.referralId}`;
        await walkOrderTo(tx, w.orderIds[0] ?? "", "delivered");
        await event(tx, w.orderIds[0] ?? "", "order.delivered");
        await onCustomerErased(runnerOf(tx), w.referrerId, NOW);
        expect(
          await tx`SELECT status, disabled_reason FROM referral_code WHERE id = ${w.codeId}`,
        ).toEqual([{ status: "disabled", disabled_reason: "erasure" }]);
        const [grant] = await grantsOf(tx, w.referrerId);
        expect(await remaining(tx, grant?.id ?? "")).toBe(0);
        expect(await referralState(tx, other.referralId)).toEqual({
          status: "void",
          end_reason: "referrer_erased",
        });
        expect(await referralState(tx, w.referralId)).toEqual({
          status: "rewarded",
          end_reason: null,
        });
      });
    });

    it("T-02 (AC-2): a valid save is used next; each invalid one changes nothing", async () => {
      await rolledBack(sql, async (tx) => {
        const executor = runnerOf(tx);
        const [row] = await tx<{ updated_at: Date }[]>`
          SELECT updated_at FROM referral_setting WHERE currency_code = 'GBP'`;
        const updatedAt = row?.updated_at.toISOString() ?? "";
        const refused = [
          { currency: "GBP", rewardMinor: 0, minOrderMinor: 3500, updatedAt },
          { currency: "GBP", rewardMinor: 600, minOrderMinor: 600, updatedAt },
          {
            currency: "GBP",
            rewardMinor: 600.5,
            minOrderMinor: 3500,
            updatedAt,
          },
          { currency: "XXX", rewardMinor: 600, minOrderMinor: 3500, updatedAt },
          {
            currency: "GBP",
            rewardMinor: 600,
            minOrderMinor: 3500,
            updatedAt: "2020-01-01T00:00:00.000Z",
          },
        ];
        for (const input of refused) {
          const result = await saveReferralSettings(executor, input, null);
          expect(result.ok).toBe(false);
        }
        expect(
          await tx`SELECT reward_minor::int, min_order_minor::int FROM referral_setting WHERE currency_code = 'GBP'`,
        ).toEqual([{ reward_minor: 500, min_order_minor: 3000 }]);
        expect(
          await saveReferralSettings(
            executor,
            {
              currency: "GBP",
              rewardMinor: 600,
              minOrderMinor: 3500,
              updatedAt,
            },
            null,
          ),
        ).toEqual({ ok: true });
        expect(
          await tx`SELECT reward_minor::int, min_order_minor::int FROM referral_setting WHERE currency_code = 'GBP'`,
        ).toEqual([{ reward_minor: 600, min_order_minor: 3500 }]);
      });
    });

    it("T-03 (AC-3): readiness names exactly what is missing", async () => {
      await rolledBack(sql, async (tx) => {
        const executor = runnerOf(tx);
        const open = await referralSwitchReadiness(executor, {
          currencies: ["GBP", "EUR", "PLN", "USD"],
          termsPublished: () => false,
        });
        expect(open.missing).toEqual([
          "settings_currency",
          "terms_unpublished",
          "tax_question_open",
        ]);
        const ready = await referralSwitchReadiness(executor, {
          currencies: ["GBP", "EUR", "PLN"],
          termsPublished: () => true,
          config: {
            ...(await import("../../src/config/referrals.ts")).REFERRALS_CONFIG,
            taxQuestions: {
              referralVat: {
                state: "confirmed",
                evidence: "docs/compliance/referral-vat.md",
              },
            },
          },
        });
        const [delivered] = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM "order" o
           WHERE o.mode = 'live' AND EXISTS (
             SELECT 1 FROM order_event e WHERE e.order_id = o.id AND e.to_status = 'delivered')`;
        expect(ready).toEqual({
          ready: true,
          missing: [],
          deliveredLiveOrders: delivered?.n,
        });
      });
    });

    it("grantCredit is idempotent by referral", async () => {
      await rolledBack(sql, async (tx) => {
        const w = await world(tx);
        const grant = {
          customerId: w.referrerId,
          mode: "live" as const,
          currency: "GBP",
          amountMinor: 500,
          grantedAt: NOW,
          expiresAt: new Date("2027-03-01T00:00:00Z"),
          source: { kind: "referral" as const, referralId: w.referralId },
        };
        expect(await grantCredit(runnerOf(tx), grant)).toBe(true);
        expect(await grantCredit(runnerOf(tx), grant)).toBe(false);
      });
    });
  },
);

describe.skipIf(server.url === undefined)(
  `spec 050 rollback (AC-46, T-46)${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let db: ScratchDatabase;

    async function locked<T>(fn: () => Promise<T>): Promise<T> {
      const admin = postgres(server.url as string, {
        max: 1,
        onnotice: () => undefined,
      });
      await admin`SELECT pg_advisory_lock(${MIGRATE_LOCK})`;
      try {
        return await fn();
      } finally {
        await admin`SELECT pg_advisory_unlock(${MIGRATE_LOCK})`;
        await admin.end({ timeout: 5 });
      }
    }

    async function down(): Promise<string> {
      await locked(() => runner(db.url, ["--down", "--to", MY_VERSION]));
      try {
        await locked(() => runner(db.url, ["--down", "--to", BEFORE]));
        return "rolled back";
      } catch (error) {
        const stderr = (error as { stderr?: string }).stderr ?? "";
        return `${stderr} ${error instanceof Error ? error.message : String(error)}`;
      }
    }

    beforeAll(async () => {
      db = await scratchDatabase(server.url as string, "referrals_rb");
    }, 300_000);

    afterAll(async () => {
      await db.drop();
    });

    it(
      "refuses with a live referral, then rolls back and migrates again cleanly",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        expect(BEFORE < MY_VERSION).toBe(true);
        const first = await readCatalogue(db.sql);
        await db.sql.begin((tx) => world(tx));
        // The refusal leaves the database at this migration; the later ones are rolled back first,
        // so "nothing changed" is measured at this version (TASK-434: the rule held only while
        // 0056 was the last migration).
        await locked(() => runner(db.url, ["--down", "--to", MY_VERSION]));
        const atMine = await readCatalogue(db.sql);

        expect(await down()).toContain("REFERRALS_ROLLBACK_LIVE_ROWS");
        expect(await readCatalogue(db.sql)).toEqual(atMine);

        await db.sql`DELETE FROM referral`;
        expect(await down()).toBe("rolled back");
        const [gone] = await db.sql<{ t: string | null }[]>`
        SELECT to_regclass('public.referral')::text AS t`;
        expect(gone?.t).toBeNull();

        await locked(() => runner(db.url));
        expect(await readCatalogue(db.sql)).toEqual(first);
      },
    );
  },
);
