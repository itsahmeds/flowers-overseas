/**
 * TASK-598: the risk desk's decision action says what happened (spec 021 AC-20 to AC-22, AC-26).
 *
 * ADM-14: a refused decision carries its refusal code to the review page, which shows one
 * sentence per code instead of one sentence for all of them. ADM-15: without a card provider,
 * "Refund in full" on a post-routing review is refused with `PROVIDER_NOT_CONFIGURED` and writes
 * nothing (as the order page's refund does, TASK-361), and a pre-routing cancel says its refund
 * is recorded, not on its way. The real `decideReview` runs over a scripted executor; spec 013's
 * cancel and refund are spies.
 */
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { adminMessages } from "@/modules/admin";
import type { OrderExecutor } from "@/modules/orders";
import { REVIEW_REFUSAL_CODES } from "@/modules/risk";

import { decideReviewAction } from "../../src/app/admin/(signed-in)/risk/actions.ts";
import { outcomeNotice } from "../../src/app/admin/(signed-in)/risk/outcome.ts";

const REVIEW = "00000000-0000-4000-8000-0000000000a1";
const ORDER = "00000000-0000-4000-8000-0000000000b2";
const REFUND = "00000000-0000-4000-8000-0000000000c3";

const data = vi.hoisted(() => ({
  provider: null as null | { provider: object },
  kind: "post_routing" as "pre_routing" | "post_routing",
  orderStatus: "paid",
  cancel: { kind: "cancelled" } as
    { kind: "cancelled" } | { kind: "refused"; code: string },
  writes: [] as string[],
  cancelled: [] as string[],
  balance: [] as string[],
  submitted: [] as string[],
}));

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    redirect: (url: string) => {
      throw new Error(`REDIRECT ${url}`);
    },
  };
});

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  return {
    ...actual,
    requirePermission: () =>
      Promise.resolve({ userId: "00000000-0000-4000-8000-0000000000d4" }),
    adminRequestId: () => Promise.resolve("req-598"),
  };
});

vi.mock("@/modules/payments", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/payments")>();
  return {
    ...actual,
    adminRefundDeps: () => data.provider,
    cancelOrder: (orderId: string) => {
      data.cancelled.push(orderId);
      return Promise.resolve(data.cancel);
    },
    requestBalanceRefund: (orderId: string) => {
      data.balance.push(orderId);
      return Promise.resolve({ kind: "requested", refundId: REFUND });
    },
    submitRefund: (refundId: string) => {
      data.submitted.push(refundId);
      return Promise.resolve();
    },
  };
});

const dialect = new PgDialect();

/** Answers `lockReview`'s three reads; records every other statement as a write. */
const executor = {
  execute: (query: SQL) => {
    const text = dialect.sqlToQuery(query).sql;
    if (text.includes("SELECT order_id FROM risk_review")) {
      return Promise.resolve([{ order_id: ORDER }]);
    }
    if (text.includes('FROM "order" WHERE id')) {
      return Promise.resolve([{ status: data.orderStatus, mode: "test" }]);
    }
    if (text.includes("FROM risk_review r JOIN risk_assessment")) {
      return Promise.resolve([
        {
          id: REVIEW,
          order_id: ORDER,
          kind: data.kind,
          status: "open",
          decided_at: null,
          deadline_at: null,
          score: 45,
          liability_shift: true,
        },
      ]);
    }
    data.writes.push(text);
    return Promise.resolve([]);
  },
} as unknown as OrderExecutor;

vi.mock("@/modules/risk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/risk")>();
  return {
    ...actual,
    adminRiskTransaction:
      () =>
      <T>(fn: (run: OrderExecutor) => Promise<T>): Promise<T> =>
        fn(executor),
  };
});

function form(fields: Record<string, string>): FormData {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return body;
}

/** The URL the action redirects to. */
async function decide(fields: Record<string, string>): Promise<string> {
  try {
    await decideReviewAction(
      form({ reviewId: REVIEW, expectedStatus: "open", ...fields }),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.startsWith("REDIRECT ")) return message.slice(9);
    throw error;
  }
  throw new Error("the action did not redirect");
}

const page = (query: string): string => `/admin/risk/${REVIEW}?${query}`;

beforeEach(() => {
  data.provider = { provider: {} };
  data.kind = "post_routing";
  data.orderStatus = "paid";
  data.cancel = { kind: "cancelled" };
  data.writes = [];
  data.cancelled = [];
  data.balance = [];
  data.submitted = [];
});

describe("ADM-14: a refused decision names its refusal", () => {
  it("a missing reason is INPUT_INVALID", async () => {
    expect(await decide({ decision: "cancel", reason: "" })).toBe(
      page("result=refused&code=INPUT_INVALID"),
    );
  });

  it("a reason the decision does not allow is REASON_NOT_ALLOWED", async () => {
    expect(await decide({ decision: "approve", reason: "card_testing" })).toBe(
      page("result=refused&code=REASON_NOT_ALLOWED"),
    );
  });

  it("a post-routing review on an order no longer paid is POST_ROUTING_NO_ACTION", async () => {
    data.orderStatus = "accepted";
    expect(await decide({ decision: "cancel", reason: "efw" })).toBe(
      page("result=refused&code=POST_ROUTING_NO_ACTION"),
    );
    expect(data.balance).toEqual([]);
  });

  it("a cancel spec 013 refuses is CANCEL_REFUSED", async () => {
    data.kind = "pre_routing";
    data.orderStatus = "paid_unrouted";
    data.cancel = { kind: "refused", code: "ORDER_TRANSITION_ILLEGAL" };
    expect(await decide({ decision: "cancel", reason: "card_testing" })).toBe(
      page("result=refused&code=CANCEL_REFUSED"),
    );
    expect(data.writes).toEqual([]);
  });

  it("the review page has one sentence per refusal code, none of them the generic one", () => {
    const generic = adminMessages.admin.risk.result.refused;
    const sentences = REVIEW_REFUSAL_CODES.map(
      (code) => outcomeNotice("refused", code, "€100.00")?.text,
    );
    for (const sentence of sentences) {
      expect(sentence).toBeTypeOf("string");
      expect(sentence).not.toBe(generic);
    }
    expect(new Set(sentences).size).toBe(REVIEW_REFUSAL_CODES.length);
    expect(outcomeNotice("refused", "PROVIDER_NOT_CONFIGURED", "€1")).toEqual({
      tone: "refusal",
      text: adminMessages.admin.risk.refusal.PROVIDER_NOT_CONFIGURED,
    });
    expect(outcomeNotice("refused", undefined, "€1")).toEqual({
      tone: "refusal",
      text: generic,
    });
  });
});

describe("ADM-15: no refund is reported as on its way without a card provider", () => {
  it("Refund in full without a provider is refused with PROVIDER_NOT_CONFIGURED and writes nothing", async () => {
    data.provider = null;
    expect(await decide({ decision: "cancel", reason: "efw" })).toBe(
      page("result=refused&code=PROVIDER_NOT_CONFIGURED"),
    );
    expect(data.balance).toEqual([]);
    expect(data.submitted).toEqual([]);
    expect(data.writes).toEqual([]);
  });

  it("Refund in full with a provider requests the balance, closes the review and submits the refund", async () => {
    expect(await decide({ decision: "cancel", reason: "efw" })).toBe(
      page("result=refunded"),
    );
    expect(data.balance).toEqual([ORDER]);
    expect(data.submitted).toEqual([REFUND]);
    expect(data.writes).toHaveLength(1);
    expect(data.writes[0]).toContain("UPDATE risk_review");
  });

  it("a pre-routing cancel without a provider cancels and says the refund is recorded, not sent", async () => {
    data.provider = null;
    data.kind = "pre_routing";
    data.orderStatus = "paid_unrouted";
    expect(await decide({ decision: "cancel", reason: "card_testing" })).toBe(
      page("result=cancelled_unsent"),
    );
    expect(data.cancelled).toEqual([ORDER]);
    expect(outcomeNotice("cancelled_unsent", undefined, "€100.00")).toEqual({
      tone: "toast",
      text: adminMessages.admin.risk.result.cancelled_unsent.replace(
        "{amount}",
        "€100.00",
      ),
    });
  });

  it("a pre-routing cancel with a provider keeps the on-its-way sentence", async () => {
    data.kind = "pre_routing";
    data.orderStatus = "paid_unrouted";
    expect(await decide({ decision: "cancel", reason: "card_testing" })).toBe(
      page("result=cancelled"),
    );
  });

  it("the unsent sentences never say the refund is on its way", () => {
    const { result } = adminMessages.admin.risk;
    for (const sentence of [
      result.cancelled_unsent,
      result.cancelled_blocked_unsent,
    ]) {
      expect(sentence).not.toMatch(/on its way/u);
      expect(sentence).toContain("{amount}");
    }
  });
});
