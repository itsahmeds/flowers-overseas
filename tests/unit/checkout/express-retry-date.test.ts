/**
 * Express pay on a purchase already placed and still unpaid re-checks each delivery date before
 * the intent is confirmed (spec 010 AC-19, AC-60; spec 013 §14 X.4; TASK-607, MONEY-4b of the
 * 2026-12-10 sweep: the same hole TASK-581 closed in `runPay`, on the wallet path).
 *
 * `runPayExpress` runs for real with step 1's date rule (`placedDateRefusal`, shared with
 * `runPay`); only the edges are replaced: the draft load, the registered `test` payment step (its
 * `confirm` and `sync` are spies) and the destination's calendar rows (none, so the configured
 * calendar is the whole calendar). Poland: Warsaw zone, 14:00 same-day cutoff, Monday to
 * Saturday. The clock is injected.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BasketLine, Draft } from "@/modules/checkout/draft";
import type {
  CheckoutPaymentStep,
  ConfirmOutcome,
  SyncOutcome,
} from "@/modules/checkout/payment-step";

const PURCHASE_ID = "00000000-0000-4000-8000-000000006070";

const state = vi.hoisted(() => ({
  draft: null as unknown,
  confirm:
    vi.fn<(purchaseId: string, options?: unknown) => Promise<ConfirmOutcome>>(),
  sync: vi.fn<(purchaseId: string) => Promise<SyncOutcome>>(),
  deliveryFacts: vi.fn(() =>
    Promise.resolve({ calendarDays: [], capacity: null }),
  ),
  placeBasket: vi.fn(),
}));

vi.mock("@/modules/checkout/draft", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/checkout/draft")>()),
  loadDraft: () => Promise.resolve({ status: "active", draft: state.draft }),
}));

vi.mock("@/modules/checkout/place", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/checkout/place")>()),
  placeBasket: state.placeBasket,
}));

vi.mock("@/modules/checkout/payment-step", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/checkout/payment-step")>()),
  paymentStepFor: (mode: string): Partial<CheckoutPaymentStep> | null =>
    mode === "test" ? { mode, confirm: state.confirm, sync: state.sync } : null,
}));

vi.mock("@/modules/geo", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/geo")>()),
  deliveryFacts: state.deliveryFacts,
}));

const { runPayExpress } = await import("@/modules/checkout/express");

const DAY_MS = 24 * 3_600_000;

function line(position: number, deliveryDate: string): BasketLine {
  return {
    id: `00000000-0000-4000-8000-00000000607${position}`,
    position,
    countryIso: "PL",
    sku: "sku",
    tierKey: "classic",
    deliveryDate,
    addonKeys: [],
    recipient: null,
    card: null,
    quote: null,
    lastSeen: null,
    stepsCompleted: 2,
    orderId: `00000000-0000-4000-8000-00000000608${position}`,
    quoteStamp: null,
  };
}

/** A placed, unpaid `test` basket: one order per date, the purchase set. */
function placedDraft(now: Date, dates: readonly string[]): Draft {
  return {
    id: "00000000-0000-4000-8000-000000006000",
    locale: "pl",
    mode: "test",
    currency: "PLN",
    buyer: null,
    buyerSaved: false,
    expected: null,
    confirmed: null,
    pendingNotice: null,
    purchaseId: PURCHASE_ID,
    discountCodeId: null,
    referralCodeId: null,
    referralRemoved: false,
    keepCredit: false,
    lastActivityAt: now,
    expiresAt: new Date(now.getTime() + 30 * DAY_MS),
    lines: dates.map((date, index) => line(index + 1, date)),
    plan: null,
  };
}

const BODY = {
  expectedTotalMinor: 19_900,
  expectedCurrency: "PLN",
  payer: {
    name: "Anna Nowak",
    email: "anna@example.com",
    phone: null,
    countryIso: "PL",
  },
};

/** The wallet sheet confirmed again at `now` on a basket placed for `dates`. */
function retry(now: Date, dates: readonly string[]) {
  state.draft = placedDraft(now, dates);
  return runPayExpress({ locale: "pl", token: "token", now: () => now }, BODY);
}

const PAY = { outcome: "pay", clientSecret: "pi_secret_607" } as const;
const DATE_GONE = {
  outcome: "refused",
  reason: "refused",
  messageKey: "checkout.error.dateGone",
};

/** Tuesday 10 November 2026 in Warsaw (UTC+1). */
const TUESDAY = "2026-11-10";
const THURSDAY_AFTER = "2026-11-12";

beforeEach(() => {
  state.confirm
    .mockReset()
    .mockResolvedValue({ kind: "confirm", clientSecret: "pi_secret_607" });
  state.sync
    .mockReset()
    .mockResolvedValue({ kind: "unpaid", messageKey: null });
  state.deliveryFacts.mockClear();
  state.placeBasket.mockReset();
});

describe("runPayExpress re-checks a placed purchase's dates before confirming (TASK-607)", () => {
  it("confirms the same purchase before the cutoff (13:59 in Warsaw)", async () => {
    const outcome = await retry(new Date("2026-11-10T12:59:00Z"), [TUESDAY]);
    expect(outcome).toEqual(PAY);
    expect(state.confirm).toHaveBeenCalledWith(PURCHASE_ID, {
      processor: "stripe",
    });
    expect(state.placeBasket).not.toHaveBeenCalled();
  });

  it("refuses today's order at 15:30 in Warsaw, after the 14:00 cutoff, and confirms nothing", async () => {
    const outcome = await retry(new Date("2026-11-10T14:30:00Z"), [TUESDAY]);
    expect(outcome).toEqual(DATE_GONE);
    expect(state.confirm).not.toHaveBeenCalled();
    expect(state.placeBasket).not.toHaveBeenCalled();
  });

  it("refuses at exactly 14:00 in Warsaw, the cutoff itself", async () => {
    const outcome = await retry(new Date("2026-11-10T13:00:00Z"), [TUESDAY]);
    expect(outcome).toEqual(DATE_GONE);
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("refuses a date already past (yesterday)", async () => {
    const outcome = await retry(new Date("2026-11-10T08:00:00Z"), [
      "2026-11-09",
    ]);
    expect(outcome).toEqual(DATE_GONE);
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("refuses when any one order's date is gone, the other still open", async () => {
    const outcome = await retry(new Date("2026-11-10T14:30:00Z"), [
      THURSDAY_AFTER,
      TUESDAY,
    ]);
    expect(outcome).toEqual(DATE_GONE);
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("reads the cutoff in Warsaw's own zone on each side of the October DST change", async () => {
    // Saturday 24 October, UTC+2: 12:30Z is 14:30 in Warsaw, past the cutoff.
    expect(
      await retry(new Date("2026-10-24T12:30:00Z"), ["2026-10-24"]),
    ).toEqual(DATE_GONE);
    // Monday 26 October, UTC+1: 12:30Z is 13:30 in Warsaw, before the cutoff.
    expect(
      await retry(new Date("2026-10-26T12:30:00Z"), ["2026-10-26"]),
    ).toEqual(PAY);
    expect(state.confirm).toHaveBeenCalledTimes(1);
  });

  it("reads the calendar rows without capacity: the placed order already holds its place", async () => {
    await retry(new Date("2026-11-10T12:59:00Z"), [TUESDAY]);
    expect(state.deliveryFacts).toHaveBeenCalledWith(
      expect.objectContaining({ countryIso: "PL", mode: null }),
    );
  });

  it("sends a purchase paid meanwhile (another tab, a webhook) to the confirmation", async () => {
    state.sync.mockResolvedValue({ kind: "paid" });
    const outcome = await retry(new Date("2026-11-10T14:30:00Z"), [TUESDAY]);
    expect(outcome).toEqual({
      outcome: "done",
      location: "/pl/checkout/done",
    });
    expect(state.confirm).not.toHaveBeenCalled();
  });

  it("sends a purchase whose attempts ended to step 4", async () => {
    state.sync.mockResolvedValue({ kind: "ended" });
    const outcome = await retry(new Date("2026-11-10T14:30:00Z"), [TUESDAY]);
    expect(outcome).toEqual({
      outcome: "refused",
      reason: "changed",
      location: "/pl/checkout?step=review",
    });
    expect(state.confirm).not.toHaveBeenCalled();
  });
});
