/**
 * Step 1 opens with the earliest deliverable date selected (spec 004 AC-108, T-114 unit half; spec
 * 010 AC-19; founder 2026-12-08 "preselect the earliest date"; TASK-552).
 *
 * `stepOneDate` reads the chips step 1 already draws, the output of the destination's next-date
 * scan (`checkoutDeliveryWindow`: cutoff in the destination's zone, closed days, capacity), so each
 * case here runs the real scan for Poland (Warsaw, 14:00 same-day cutoff, Monday to Saturday) at
 * an injected instant and asserts the one date chosen. The render cases draw step 1 through the
 * page's own view and read the server HTML, which is what a buyer with JavaScript off receives:
 * exactly one `checked` radio, and its chip carries its surcharge.
 */
import { createTranslator } from "next-intl";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";

import { IntegerMoneySchema } from "../../src/modules/catalog";
import type {
  CalendarDay,
  ScreenLine,
  StepScreen,
} from "../../src/modules/checkout";
import { stepOneDate } from "../../src/modules/checkout/dates.ts";
import {
  type DeliveryCapacityDay,
  type DeliveryCalendarDay,
  checkoutDeliveryWindow,
} from "../../src/modules/geo";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

vi.mock("server-only", () => ({}));
vi.mock("next-intl/server", () => ({
  getTranslations: ({
    locale,
    namespace,
  }: {
    locale: string;
    namespace?: string;
  }) =>
    Promise.resolve(
      createTranslator({
        locale,
        messages: loadMessages(locale, MESSAGE_NAMESPACES),
        ...(namespace === undefined ? {} : { namespace }),
      } as Parameters<typeof createTranslator>[0]),
    ),
}));
vi.mock("../../src/app/[locale]/(account)/account/provider-actions", () => ({
  startProviderSignIn: vi.fn(),
}));
// The checkout's views read the public env at import time.
vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.flowersoverseas.com");

const { CheckoutStepBody } =
  await import("../../src/app/[locale]/(checkout)/_views/CheckoutView.tsx");

/** Step 1's chips at `now`, from the scan step 1 uses (`calendarFor` maps them one to one). */
function chips(
  now: Date,
  facts: {
    readonly calendarDays?: readonly DeliveryCalendarDay[];
    readonly capacity?: readonly DeliveryCapacityDay[];
  } = {},
): CalendarDay[] {
  return checkoutDeliveryWindow({
    countryIso: "PL",
    from: now,
    ...facts,
  }).dates.map((day) => ({
    date: day.date,
    selectable: day.selectable,
    surcharge: null,
    reasonKey: day.reasonKey ?? null,
    occasionKeys: day.occasionKeys,
  }));
}

/** Monday 9 November 2026 in Warsaw (CET, UTC+1): the same-day cutoff is 13:00Z. */
const MONDAY_BEFORE_CUTOFF = new Date("2026-11-09T12:59:00Z");
const MONDAY_AT_CUTOFF = new Date("2026-11-09T13:00:00Z");
const MONDAY_MORNING = new Date("2026-11-09T09:00:00Z");

describe("stepOneDate over the next-date scan (TASK-552)", () => {
  it("a cutoff boundary minute in Warsaw: today at 13:59, tomorrow at 14:00", () => {
    expect(stepOneDate(chips(MONDAY_BEFORE_CUTOFF), null)).toBe("2026-11-09");
    expect(stepOneDate(chips(MONDAY_AT_CUTOFF), null)).toBe("2026-11-10");
  });

  it("the DST night (25 October 2026): Saturday's cutoff in CEST, the repeated hour, Monday's in CET", () => {
    // Saturday 24 October, 13:59 and 14:00 CEST (UTC+2); Sunday has no delivery.
    expect(stepOneDate(chips(new Date("2026-10-24T11:59:00Z")), null)).toBe(
      "2026-10-24",
    );
    expect(stepOneDate(chips(new Date("2026-10-24T12:00:00Z")), null)).toBe(
      "2026-10-26",
    );
    // 02:30 local twice: before the clocks go back (CEST) and in the repeated hour (CET).
    expect(stepOneDate(chips(new Date("2026-10-25T00:30:00Z")), null)).toBe(
      "2026-10-26",
    );
    expect(stepOneDate(chips(new Date("2026-10-25T01:30:00Z")), null)).toBe(
      "2026-10-26",
    );
    // Monday 26 October, 13:30 CET: still before the cutoff (a CEST offset would say 14:30).
    expect(stepOneDate(chips(new Date("2026-10-26T12:30:00Z")), null)).toBe(
      "2026-10-26",
    );
    expect(stepOneDate(chips(new Date("2026-10-26T13:00:00Z")), null)).toBe(
      "2026-10-27",
    );
  });

  it("a full first date: the next open one", () => {
    const capacity: DeliveryCapacityDay[] = [
      "2026-11-09",
      "2026-11-10",
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-23",
    ].map((date) => ({
      date,
      state: date === "2026-11-09" ? "full" : "open",
    }));
    expect(stepOneDate(chips(MONDAY_MORNING, { capacity }), null)).toBe(
      "2026-11-10",
    );
  });

  it("a peak first date is chosen like any other", () => {
    const calendarDays: DeliveryCalendarDay[] = [
      { date: "2026-11-10", kind: "peak", orderBy: null },
    ];
    expect(stepOneDate(chips(MONDAY_AT_CUTOFF, { calendarDays }), null)).toBe(
      "2026-11-10",
    );
  });

  it("a date carried from the product page wins over the earliest", () => {
    expect(stepOneDate(chips(MONDAY_MORNING), "2026-11-12")).toBe("2026-11-12");
  });

  it("a carried date that is gone selects nothing (spec 024 AC-20)", () => {
    expect(stepOneDate(chips(MONDAY_AT_CUTOFF), "2026-11-09")).toBeNull();
  });

  it("no selectable date at all selects nothing", () => {
    expect(
      stepOneDate(
        chips(MONDAY_MORNING).map((day) => ({ ...day, selectable: false })),
        null,
      ),
    ).toBeNull();
  });
});

/* ------------------------------------------------------------------------------------------- */
/* Step 1's server HTML (JavaScript off)                                                          */
/* ------------------------------------------------------------------------------------------- */

const PEAK_FEE = IntegerMoneySchema.parse({
  amountMinor: 2500,
  currency: "EUR",
});

function stepOne(
  calendar: readonly CalendarDay[],
  deliveryDate: string | null,
  mode: StepScreen["mode"] = "test",
): StepScreen {
  const line = {
    position: 1,
    sku: "FO-BQ-001",
    productName: "Amber Hour",
    tier: null,
    countryIso: "PL",
    deliveryDate,
    addonKeys: [],
    amount: null,
    availability: { status: "ok" },
    totals: null,
    recipient: null,
    card: null,
    stepsCompleted: 0,
  } as unknown as ScreenLine;
  return {
    kind: "step",
    step: "recipient",
    line: 1,
    mode,
    locale: "en",
    lines: [line],
    calendar,
    address: null,
    account: null,
  } as unknown as StepScreen;
}

async function html(
  screen: StepScreen,
  echo?: Parameters<typeof CheckoutStepBody>[0]["echo"],
): Promise<string> {
  const { prelude } = await prerender(
    await CheckoutStepBody({
      screen,
      ...(echo === undefined ? {} : { echo }),
    }),
  );
  return new Response(prelude).text();
}

/** The values of the checked date radios in the HTML. */
function checkedDates(markup: string): string[] {
  return [...markup.matchAll(/<input[^>]*name="deliveryDate"[^>]*>/gu)]
    .map((match) => match[0])
    .filter((input) => input.includes('checked=""'))
    .map((input) => /value="([^"]+)"/u.exec(input)?.[1] ?? "");
}

/** The chip (its `<label>`) of one date. */
function chipOf(markup: string, date: string): string {
  const start = markup.indexOf(`data-fo-day="${date}"`);
  return start < 0
    ? ""
    : markup.slice(start, markup.indexOf("</label>", start));
}

describe("step 1's HTML with JavaScript off (AC-108, AC-19)", () => {
  it("no date carried: the earliest deliverable date is the one checked radio", async () => {
    const markup = await html(stepOne(chips(MONDAY_AT_CUTOFF), null));
    expect(checkedDates(markup)).toEqual(["2026-11-10"]);
  });

  it("in demo mode too: the demo calendar's earliest date", async () => {
    const markup = await html(
      stepOne(chips(MONDAY_BEFORE_CUTOFF), null, "demo"),
    );
    expect(checkedDates(markup)).toEqual(["2026-11-09"]);
  });

  it("a peak first date: checked, and its chip shows its surcharge", async () => {
    const calendar = chips(MONDAY_AT_CUTOFF, {
      calendarDays: [{ date: "2026-11-10", kind: "peak", orderBy: null }],
    }).map((day) =>
      day.date === "2026-11-10" ? { ...day, surcharge: PEAK_FEE } : day,
    );
    const markup = await html(stepOne(calendar, null));
    expect(checkedDates(markup)).toEqual(["2026-11-10"]);
    expect(chipOf(markup, "2026-11-10")).toContain("<bdi>+€25.00</bdi>");
  });

  it("a carried date stays the checked one", async () => {
    const markup = await html(stepOne(chips(MONDAY_MORNING), "2026-11-12"));
    expect(checkedDates(markup)).toEqual(["2026-11-12"]);
  });

  it("a carried date that is gone: none checked", async () => {
    const markup = await html(stepOne(chips(MONDAY_AT_CUTOFF), "2026-11-09"));
    expect(checkedDates(markup)).toEqual([]);
  });

  it("a refused post's date wins over the preselection", async () => {
    const markup = await html(stepOne(chips(MONDAY_MORNING), null), {
      step: "recipient",
      line: 1,
      attempt: 1,
      values: { deliveryDate: "2026-11-13" },
      errors: {},
    } as unknown as Parameters<typeof CheckoutStepBody>[0]["echo"]);
    expect(checkedDates(markup)).toEqual(["2026-11-13"]);
  });
});
