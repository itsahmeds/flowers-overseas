/**
 * Spec 049 AC-2 / T-02 and AC-4 / T-04 (TASK-482): the plan page's model.
 *
 * `planPageModel()` over hand-written inputs: today Tuesday 3 November 2026 in the destination,
 * so the earliest first date is Thursday 5 November; the 8th is a Sunday the window closes, the
 * 6th a surcharge day. Every price is a `PlanPrice` built by `planPriceFrom()`, so the page's
 * figures are compared with the one function that prices a plan.
 */
import { describe, expect, it } from "vitest";

import type { PlanLength } from "@/config/plans";
import {
  PriceProjectionSchema,
  planPriceFrom,
  type PlanPrice,
} from "@/modules/catalog";
import {
  PLAN_FIRST_DATE_REASONS,
  type PlanTierPrices,
  planPageModel,
  priceCell,
  scheduleCell,
} from "@/modules/subscriptions/page";

function prices(amountMinor: number): Record<PlanLength, PlanPrice> {
  const projection = PriceProjectionSchema.parse({
    displayPrice: { amountMinor, currency: "GBP" },
    displayLocale: "en-gb",
    destinationCountry: "PL",
    destinationCurrencyPrice: { amountMinor: 21_900, currency: "PLN" },
    vatRateBp: 800,
    vatRateText: "8%",
    vatLabelKey: "catalog.price.inclusive",
    deliveryIncluded: true,
    surcharges: [],
    ratePpm: 186_000,
    fxAsOf: "2026-11-02",
    priceVersion: "pl-fixture-1",
    priceValidUntil: null,
    availability: {
      schemaAvailability: "InStock",
      reasonKey: "catalog.availability.inStock",
      saleable: true,
    },
  });
  return {
    3: planPriceFrom(projection, 3),
    6: planPriceFrom(projection, 6),
    12: planPriceFrom(projection, 12),
  };
}

const TIERS: readonly PlanTierPrices[] = [
  {
    tierKey: "size_s",
    labelKey: "catalog.tier.s",
    isDefault: false,
    prices: prices(4_090),
  },
  {
    tierKey: "size_m",
    labelKey: "catalog.tier.m",
    isDefault: true,
    prices: prices(4_690),
  },
];

const WINDOW = [
  { date: "2026-11-03", selectable: true },
  { date: "2026-11-04", selectable: true },
  { date: "2026-11-05", selectable: true },
  { date: "2026-11-06", selectable: true },
  { date: "2026-11-07", selectable: true },
  {
    date: "2026-11-08",
    selectable: false,
    reasonKey: "delivery.reason.sundayClosed",
  },
  { date: "2026-11-09", selectable: true },
];

function monthly(firstDate: string, deliveries: PlanLength): string[] {
  const day = firstDate.slice(8);
  return Array.from({ length: deliveries }, (_, k) => {
    const month = 11 + k;
    const year = 2026 + Math.floor((month - 1) / 12);
    const mm = String(((month - 1) % 12) + 1).padStart(2, "0");
    return `${String(year)}-${mm}-${day}`;
  });
}

function model(coveredLengths: readonly PlanLength[] = [3, 6, 12]) {
  return planPageModel({
    today: "2026-11-03",
    window: WINDOW,
    isStandard: (date) => date !== "2026-11-06",
    schedule: (firstDate, deliveries) =>
      coveredLengths.includes(deliveries)
        ? { ok: true, dates: monthly(firstDate, deliveries) }
        : { ok: false, reason: "coverage" },
    tiers: TIERS,
  });
}

describe("the first-date grid (AC-4)", () => {
  it("offers exactly the standard dates from today + 2", () => {
    expect(
      model()
        .firstDates.filter((date) => date.selectable)
        .map((date) => date.date),
    ).toEqual(["2026-11-05", "2026-11-07", "2026-11-09"]);
  });

  it("names why each other date is closed", () => {
    const reasons = Object.fromEntries(
      model()
        .firstDates.filter((date) => !date.selectable)
        .map((date) => [date.date, date.reasonKey]),
    );
    expect(reasons).toEqual({
      "2026-11-03": PLAN_FIRST_DATE_REASONS.tooSoon,
      "2026-11-04": PLAN_FIRST_DATE_REASONS.tooSoon,
      "2026-11-06": PLAN_FIRST_DATE_REASONS.surcharge,
      "2026-11-08": "delivery.reason.sundayClosed",
    });
  });
});

describe("lengths and the selection", () => {
  it("leaves out a length the holiday data does not cover (AC-5's page half)", () => {
    expect(model([3, 6]).lengths).toEqual([3, 6]);
    expect(model([3, 6]).prices.some((cell) => cell.deliveries === 12)).toBe(
      false,
    );
  });

  it("preselects the default tier, 6 deliveries and the first selectable date", () => {
    expect(model().selection).toEqual({
      tierKey: "size_m",
      deliveries: 6,
      firstDate: "2026-11-05",
    });
  });

  it("holds the schedule of every selectable first date and length", () => {
    expect(scheduleCell(model(), "2026-11-07", 3)?.dates).toEqual([
      "2026-11-07",
      "2026-12-07",
      "2027-01-07",
    ]);
  });
});

describe("prices (AC-2)", () => {
  it("are planPriceProjection's values for each tier and length", () => {
    expect(priceCell(model(), "size_m", 6)).toEqual({
      tierKey: "size_m",
      deliveries: 6,
      perDeliveryMinor: 4_690,
      totalMinor: 28_140,
    });
    expect(priceCell(model(), "size_s", 12)?.totalMinor).toBe(49_080);
    expect(priceCell(model(), "size_m", 3)?.totalMinor).toBe(14_070);
  });

  it("quote the page's one currency", () => {
    expect(model().currency).toBe("GBP");
  });
});
