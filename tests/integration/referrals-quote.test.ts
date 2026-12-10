/**
 * Spec 050's two reductions as `quoteReferralReductions` reads them from a migrated PG16 (§10
 * T-13 allocation, T-14, T-15, T-16, T-22, T-23, T-30 quote half, T-31, T-32, T-33; AC-13 to
 * AC-16, AC-22, AC-23, AC-30 to AC-33; TASK-485). Step 4 and placement both run this function, so
 * what it answers is what the buyer sees and what is charged.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type ReferralQuoteInput,
  ensureReferralCode,
  grantCredit,
  quoteReferralReductions,
} from "../../src/modules/referrals/index.ts";
import { insertPlacedOrder, walkOrderTo } from "../fixtures/order-state.ts";
import * as make from "./support/rows.ts";
import { runnerOf } from "./support/sql-runner.ts";
import {
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();
const NOW = new Date("2026-11-01T12:00:00Z");

/** AC-13's basket: order 1 lines 2500 (800 bp) and 500 (2300 bp), order 2 one line of 1500. */
const AC13_LINES = [
  { orderKey: 1, lineKey: 0, listMinor: 2500, codeMinor: 0 },
  { orderKey: 1, lineKey: 1, listMinor: 500, codeMinor: 0 },
  { orderKey: 2, lineKey: 0, listMinor: 1500, codeMinor: 0 },
] as const;

async function customer(tx: Tx, email: string, phone: string | null = null) {
  const [row] = await tx<{ id: string }[]>`
    INSERT INTO customer (email_normalised, phone_e164) VALUES (${email}, ${phone}) RETURNING id`;
  return row?.id ?? "";
}

async function referrer(tx: Tx) {
  const id = await customer(
    tx,
    `${make.unique("ref")}@example.test`,
    "+447700900101",
  );
  const code = await ensureReferralCode(runnerOf(tx), id, "GBP");
  return { id, codeId: code?.id ?? "" };
}

function input(
  codeId: string | null,
  change: Partial<ReferralQuoteInput> = {},
): ReferralQuoteInput {
  return {
    mode: "live",
    currency: "GBP",
    lines: AC13_LINES,
    buyer: {
      email: `${make.unique("new")}@example.test`,
      phoneE164: "+447700900199",
    },
    sessionCustomerId: null,
    referralCodeId: codeId,
    referralRemoved: false,
    keepCredit: false,
    programmeOn: true,
    now: NOW,
    lock: false,
    ...change,
  };
}

/** A customer with a paid live order, walked to `status`. */
async function earlierBuyer(
  tx: Tx,
  email: string,
  phone: string | null,
  status: string,
) {
  const id = await customer(tx, email, phone);
  const countryId = await make.country(tx, "PL");
  const recipientId = await make.recipient(tx, id);
  const orderId = await insertPlacedOrder(tx, {
    customerId: id,
    recipientId,
    countryId,
    mode: "live",
    currencyCode: "GBP",
    totalMinor: 3000,
  });
  await walkOrderTo(tx, orderId, status);
  return id;
}

async function credit(
  tx: Tx,
  customerId: string,
  amountMinor: number,
  currency = "GBP",
) {
  await make.base(tx);
  const r = await referrer(tx);
  const friend = await customer(tx, `${make.unique("f")}@example.test`);
  const [purchase] = await tx<{ id: string }[]>`
    INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
    VALUES ('live', ${currency}, 0, 'en', ${friend}) RETURNING id`;
  const referralId = randomUUID();
  await tx`
    INSERT INTO referral (id, referral_code_id, referrer_customer_id, friend_customer_id,
                          purchase_id, mode, currency_code, friend_reduction_minor,
                          min_order_minor, reward_minor, reward_currency_code, status)
    VALUES (${referralId}, ${r.codeId}, ${r.id}, ${friend}, ${purchase?.id ?? ""}, 'live',
            ${currency}, 500, 3000, 500, ${currency}, 'rewarded')`;
  await grantCredit(runnerOf(tx), {
    customerId,
    mode: "live",
    currency,
    amountMinor,
    grantedAt: NOW,
    expiresAt: new Date("2027-05-02T00:00:00Z"),
    source: { kind: "referral", referralId },
  });
}

describe.skipIf(server.url === undefined)(
  `spec 050 reductions on the basket${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "referrals_quote");
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-13 (AC-13): 500 off a 4500 basket of two orders is 333 and 167, lines by largest remainder", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const r = await referrer(tx);
        const quote = await quoteReferralReductions(
          runnerOf(tx),
          input(r.codeId),
        );
        expect(quote.friend?.kind).toBe("applied");
        expect(quote.reductionMinor).toBe(500);
        expect(quote.shares).toEqual([
          { orderKey: 1, lineKey: 0, friendMinor: 278, creditMinor: 0 },
          { orderKey: 1, lineKey: 1, friendMinor: 55, creditMinor: 0 },
          { orderKey: 2, lineKey: 0, friendMinor: 167, creditMinor: 0 },
        ]);
      });
    });

    it("T-14 (AC-14): at 2999 the offer is absent and names 1 more; at 3000 it applies", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const r = await referrer(tx);
        const at = (total: number) =>
          quoteReferralReductions(
            runnerOf(tx),
            input(r.codeId, {
              lines: [
                { orderKey: 1, lineKey: 0, listMinor: total, codeMinor: 0 },
              ],
            }),
          );
        expect((await at(2999)).friend).toEqual({
          kind: "ineligible",
          reason: "below_minimum",
          amountMinor: 500,
          shortMinor: 1,
        });
        expect((await at(3000)).reductionMinor).toBe(500);
      });
    });

    it("T-15 (AC-15): an earlier paid order by email variant or phone is not a first order; refunded in full is", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const r = await referrer(tx);
        const reason = async (email: string, phone: string | null) =>
          (
            await quoteReferralReductions(
              runnerOf(tx),
              input(r.codeId, { buyer: { email, phoneE164: phone } }),
            )
          ).friend;
        await earlierBuyer(tx, "annanowak@googlemail.com", null, "paid");
        expect(
          await reason("Anna.Nowak+flowers@gmail.com", null),
        ).toMatchObject({
          kind: "ineligible",
          reason: "not_first_order",
        });
        await earlierBuyer(
          tx,
          `${make.unique("p")}@example.test`,
          "+447700900150",
          "paid",
        );
        expect(
          await reason(`${make.unique("n")}@example.test`, "+447700900150"),
        ).toMatchObject({
          reason: "not_first_order",
        });
        await earlierBuyer(tx, "refunded@example.test", null, "refunded_full");
        await earlierBuyer(
          tx,
          "cancelled@example.test",
          null,
          "cancelled_refunded",
        );
        expect((await reason("refunded@example.test", null))?.kind).toBe(
          "applied",
        );
        expect((await reason("cancelled@example.test", null))?.kind).toBe(
          "applied",
        );
      });
    });

    it("T-16 (AC-16): the referrer's own email variant or phone is refused as is_referrer", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const id = await customer(
          tx,
          "ola.kowalska@gmail.com",
          "+447700900160",
        );
        const code = await ensureReferralCode(runnerOf(tx), id, "GBP");
        for (const buyer of [
          { email: "Ola.Kowalska+me@gmail.com", phoneE164: null },
          {
            email: `${make.unique("x")}@example.test`,
            phoneE164: "+447700900160",
          },
        ]) {
          const quote = await quoteReferralReductions(
            runnerOf(tx),
            input(code?.id ?? null, { buyer }),
          );
          expect(quote.friend).toMatchObject({
            kind: "ineligible",
            reason: "is_referrer",
          });
          expect(quote.reductionMinor).toBe(0);
        }
      });
    });

    it("T-22 (AC-22): 20 referrals in 24 hours pause the code; at 24 hours and 1 second it applies again", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const r = await referrer(tx);
        const countryId = await make.country(tx, "PL");
        for (let index = 0; index < 20; index += 1) {
          const friend = await customer(tx, `${make.unique("v")}@example.test`);
          const recipientId = await make.recipient(tx, friend);
          const [purchase] = await tx<{ id: string }[]>`
            INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
            VALUES ('live', 'GBP', 3000, 'en', ${friend}) RETURNING id`;
          await insertPlacedOrder(tx, {
            customerId: friend,
            recipientId,
            countryId,
            mode: "live",
            currencyCode: "GBP",
            totalMinor: 3000,
            purchaseId: purchase?.id ?? "",
          });
          await tx`
            INSERT INTO referral (referral_code_id, referrer_customer_id, friend_customer_id,
                                  purchase_id, mode, currency_code, friend_reduction_minor,
                                  min_order_minor, reward_minor, reward_currency_code, created_at)
            VALUES (${r.codeId}, ${r.id}, ${friend}, ${purchase?.id ?? ""}, 'live', 'GBP', 500,
                    3000, 500, 'GBP', ${NOW.toISOString()}::timestamptz)`;
        }
        const paused = await quoteReferralReductions(
          runnerOf(tx),
          input(r.codeId),
        );
        expect(paused.friend).toMatchObject({
          kind: "ineligible",
          reason: "code_velocity",
        });
        const later = new Date(NOW.getTime() + 86_400_000 + 1000);
        const again = await quoteReferralReductions(
          runnerOf(tx),
          input(r.codeId, { now: later }),
        );
        expect(again.reductionMinor).toBe(500);
      });
    });

    it("T-23 (AC-23): a larger 047 code wins with the one-offer note; at a tie the friend's offer does", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const r = await referrer(tx);
        const withCode = (codeTotal: number) =>
          quoteReferralReductions(
            runnerOf(tx),
            input(r.codeId, {
              lines: [
                {
                  orderKey: 1,
                  lineKey: 0,
                  listMinor: 4000,
                  codeMinor: codeTotal,
                },
              ],
            }),
          );
        const larger = await withCode(800);
        expect(larger.friend).toEqual({ kind: "one_offer", amountMinor: 500 });
        expect([larger.codeDropped, larger.reductionMinor]).toEqual([false, 0]);
        const tie = await withCode(500);
        expect([tie.friend?.kind, tie.codeDropped, tie.reductionMinor]).toEqual(
          ["applied", true, 500],
        );
      });
    });

    it("T-30, T-33 (AC-30, AC-33): credit by default at the share, kept for later, after a code", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const buyer = await customer(tx, `${make.unique("b")}@example.test`);
        await credit(tx, buyer, 5000);
        const lines = [
          { orderKey: 1, lineKey: 0, listMinor: 4000, codeMinor: 0 },
        ];
        const quote = (change: Partial<ReferralQuoteInput>) =>
          quoteReferralReductions(
            runnerOf(tx),
            input(null, { sessionCustomerId: buyer, lines, ...change }),
          );
        expect((await quote({})).reductionMinor).toBe(2000);
        expect((await quote({ keepCredit: true })).credit).toEqual({
          kind: "kept",
          availableMinor: 5000,
        });
        // The highest share an admin may save (spec 050 AC-48; TASK-630, was 10 000).
        await tx`UPDATE referral_programme SET max_credit_share_bp = 7500`;
        expect((await quote({})).reductionMinor).toBe(3000);
        const afterCode = await quote({
          lines: [{ orderKey: 1, lineKey: 0, listMinor: 3000, codeMinor: 500 }],
        });
        expect(afterCode.reductionMinor).toBe(1875);
        // The minimum charge still binds where the share would pass it: 100 - 30, not 75.
        const small = await quote({
          lines: [{ orderKey: 1, lineKey: 0, listMinor: 100, codeMinor: 0 }],
        });
        expect(small.reductionMinor).toBe(70);
      });
    });

    it("T-30 (AC-30): two grants are taken oldest expiry first; shares follow what each order costs", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const buyer = await customer(tx, `${make.unique("b")}@example.test`);
        await credit(tx, buyer, 300);
        await credit(tx, buyer, 200);
        const quote = await quoteReferralReductions(
          runnerOf(tx),
          input(null, { sessionCustomerId: buyer }),
        );
        expect(quote.credit?.kind).toBe("applied");
        expect(quote.reductionMinor).toBe(500);
        expect(quote.shares.map((share) => share.creditMinor)).toEqual([
          278, 55, 167,
        ]);
      });
    });

    it("T-31, T-32 (AC-31, AC-32): a guest gets no credit; credit in another currency is named, not used", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const buyer = await customer(tx, `${make.unique("b")}@example.test`);
        await credit(tx, buyer, 500, "GBP");
        const guest = await quoteReferralReductions(runnerOf(tx), input(null));
        expect([guest.credit, guest.reductionMinor]).toEqual([null, 0]);
        const euro = await quoteReferralReductions(
          runnerOf(tx),
          input(null, { sessionCustomerId: buyer, currency: "EUR" }),
        );
        expect([euro.credit, euro.reductionMinor]).toEqual([
          { kind: "other_currency", currency: "GBP" },
          0,
        ]);
      });
    });

    it("AC-1: with the programme off the friend's offer is absent and credit still applies", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const r = await referrer(tx);
        await credit(tx, r.id, 500);
        const off = await quoteReferralReductions(
          runnerOf(tx),
          input(r.codeId, { programmeOn: false, sessionCustomerId: r.id }),
        );
        expect(off.friend).toMatchObject({
          kind: "ineligible",
          reason: "programme_off",
        });
        expect(off.reductionMinor).toBe(500);
      });
    });
  },
);
