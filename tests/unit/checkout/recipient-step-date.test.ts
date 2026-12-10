/**
 * Step 1 refuses a delivery date its own calendar does not offer (spec 010 §2 "The date", AC-19;
 * TASK-600, QA-1 of the 2026-12-10 sweep: a posted yesterday moved on to the card step).
 *
 * `runRecipientStep` runs for real against the real catalogue and pricing; only the database
 * edges are replaced: the draft load and save, the checkout mode and the calendar rows (none, so
 * the destination's configured calendar is the whole calendar). Poland: Warsaw zone, 14:00
 * same-day cutoff, Monday to Saturday. The clock is injected.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CHECKOUT_SAMPLES } from "../../../src/config/checkout-samples.ts";
import { listProducts, listTiers } from "@/modules/catalog";
import { deriveLineQuote } from "@/modules/checkout/pricing";
import { DELIVERY_WINDOW_DAYS } from "@/modules/geo";
import type { BasketLine, Draft } from "@/modules/checkout/draft";

const state = vi.hoisted(() => ({
  draft: null as unknown,
  saveLine: vi.fn(() => Promise.resolve(true)),
}));

vi.mock("@/modules/checkout/draft", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/checkout/draft")>()),
  loadDraft: () => Promise.resolve({ status: "active", draft: state.draft }),
  saveLine: state.saveLine,
}));

vi.mock("@/modules/checkout/mode", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/checkout/mode")>()),
  currentCheckoutMode: () => Promise.resolve("demo"),
}));

vi.mock("@/modules/checkout/dates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/checkout/dates")>()),
  checkoutFacts: () => Promise.resolve({ calendarDays: [], capacity: null }),
}));

const { runRecipientStep } = await import("@/modules/checkout/steps");

const [PRODUCT] = await listProducts({ countryIso: "PL" });
if (PRODUCT === undefined) throw new Error("the dataset prices nothing for PL");
const [TIER] = await listTiers(PRODUCT.sku);
if (TIER === undefined) throw new Error(`${PRODUCT.sku} has no tier`);

const SAMPLE = CHECKOUT_SAMPLES.PL;
const DAY_MS = 24 * 3_600_000;

/** A one-line demo basket for PL, priced at `now` with no date yet, on its step 1. */
async function draftAt(now: Date): Promise<Draft> {
  const selection = {
    countryIso: "PL" as const,
    sku: PRODUCT?.sku ?? "",
    tierKey: TIER?.tierKey ?? "",
    deliveryDate: null,
    addonKeys: [] as string[],
  };
  const quote = await deriveLineQuote(selection, "PLN", "pl", now);
  const line: BasketLine = {
    id: "00000000-0000-4000-8000-000000000601",
    position: 1,
    ...selection,
    recipient: null,
    card: null,
    quote,
    lastSeen: { amountMinor: quote.totalMinor, currency: quote.currency },
    stepsCompleted: 0,
    orderId: null,
    quoteStamp: null,
  };
  return {
    id: "00000000-0000-4000-8000-000000000600",
    locale: "pl",
    mode: "demo",
    currency: "PLN",
    buyer: null,
    buyerSaved: false,
    expected: null,
    confirmed: null,
    pendingNotice: null,
    purchaseId: null,
    discountCodeId: null,
    referralCodeId: null,
    referralRemoved: false,
    keepCredit: false,
    lastActivityAt: now,
    expiresAt: new Date(now.getTime() + 30 * DAY_MS),
    lines: [line],
    plan: null,
  };
}

function recipientForm(deliveryDate: string): FormData {
  const data = new FormData();
  const values: Record<string, string> = {
    line: "1",
    ...SAMPLE.recipient.fields,
    placeKind: SAMPLE.recipient.placeKind,
    deliveryNote: "",
    deliveryDate,
  };
  for (const [key, value] of Object.entries(values)) data.append(key, value);
  return data;
}

/** Posts step 1 with `deliveryDate` at `now`. */
async function post(now: Date, deliveryDate: string) {
  state.draft = await draftAt(now);
  const form = recipientForm(deliveryDate);
  const outcome = await runRecipientStep(
    { locale: "pl", token: "token", now: () => now },
    form,
  );
  return { outcome, values: Object.fromEntries(form.entries()) };
}

/** The step 1 screen again, with the date field's own error and the posted values. */
function refused(values: Record<string, FormDataEntryValue>) {
  return {
    kind: "render",
    state: {
      status: "invalid",
      step: "recipient",
      line: 1,
      errors: { deliveryDate: [{ key: "checkout.error.dateInvalid" }] },
      values,
    },
  };
}

const ON_TO_CARD = {
  kind: "redirect",
  location: "/pl/checkout?step=card",
  basketCount: 1,
};

/** Tuesday 10 November 2026, 10:00 in Warsaw (UTC+1). */
const TUESDAY_MORNING = new Date("2026-11-10T09:00:00Z");

beforeEach(() => {
  state.saveLine.mockClear();
});

describe("runRecipientStep refuses a date the step 1 calendar does not offer (AC-19, TASK-600)", () => {
  it("refuses yesterday, and saves nothing", async () => {
    const { outcome, values } = await post(TUESDAY_MORNING, "2026-11-09");
    expect(outcome).toEqual(refused(values));
    expect(state.saveLine).not.toHaveBeenCalled();
  });

  it("moves on to the card step for an ordinary delivery day, saving that date", async () => {
    const { outcome } = await post(TUESDAY_MORNING, "2026-11-12");
    expect(outcome).toEqual(ON_TO_CARD);
    expect(state.saveLine).toHaveBeenCalledTimes(1);
    expect(state.saveLine.mock.calls[0]?.at(2)).toMatchObject({
      deliveryDate: "2026-11-12",
      stepsCompleted: 1,
    });
  });

  it("refuses today once the 14:00 Warsaw cutoff has passed, and accepts it a minute before", async () => {
    const before = await post(new Date("2026-11-10T12:59:00Z"), "2026-11-10");
    expect(before.outcome).toEqual(ON_TO_CARD);
    const after = await post(new Date("2026-11-10T13:00:00Z"), "2026-11-10");
    expect(after.outcome).toEqual(refused(after.values));
  });

  it("refuses a date beyond the calendar's horizon", async () => {
    const beyond = new Date(
      TUESDAY_MORNING.getTime() + (DELIVERY_WINDOW_DAYS + 1) * DAY_MS,
    )
      .toISOString()
      .slice(0, 10);
    const { outcome, values } = await post(TUESDAY_MORNING, beyond);
    expect(outcome).toEqual(refused(values));
    expect(state.saveLine).not.toHaveBeenCalled();
  });

  it("reads the cutoff in Warsaw's own zone across the October DST night", async () => {
    // Summer time ends at 01:00Z on Sunday 25 October 2026. 22:30Z on Saturday is already 00:30
    // on Sunday in Warsaw, so Saturday is yesterday there.
    const night = new Date("2026-10-24T22:30:00Z");
    const saturday = await post(night, "2026-10-24");
    expect(saturday.outcome).toEqual(refused(saturday.values));
    // Monday 26 October's cutoff is 14:00 CET = 13:00Z (not 12:00Z, the summer offset).
    const mondayBefore = await post(
      new Date("2026-10-26T12:59:00Z"),
      "2026-10-26",
    );
    expect(mondayBefore.outcome).toEqual(ON_TO_CARD);
    const mondayAfter = await post(
      new Date("2026-10-26T13:00:00Z"),
      "2026-10-26",
    );
    expect(mondayAfter.outcome).toEqual(refused(mondayAfter.values));
  });
});
