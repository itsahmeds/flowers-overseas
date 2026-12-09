/**
 * Spec 020a T-23 (AC-22, the data half; TASK-359): `suggestedRefunds` on AC-22's fixture, the
 * omission rule, and half-to-even rounding on the boundaries.
 */
import { describe, expect, it } from "vitest";

import {
  percentHalfEven,
  suggestedRefunds,
} from "../../src/modules/admin/order-actions/suggested.ts";

/**
 * AC-22: one product line of 4 500, one add-on line of 2 × 650, total 5 800 EUR minor units. Since
 * TASK-580 a line is what the buyer paid for it (`linePaidAmounts`); with no code that is its price.
 */
const FIXTURE = {
  lines: [
    { id: "line-product", kind: "product", paidMinor: 4500n },
    { id: "line-vase", kind: "addon", paidMinor: 1300n },
  ],
  buyerTotalMinor: 5800n,
};

describe("T-23 suggestedRefunds (spec 020a AC-22)", () => {
  it("returns the three exact values on the fixture", () => {
    expect(suggestedRefunds({ ...FIXTURE, remainingMinor: 5800n })).toEqual([
      { reason: "addon_missing", amountMinor: 1300n, lineId: "line-vase" },
      { reason: "substitution_complaint", amountMinor: 1350n },
      { reason: "late_delivery", amountMinor: 1160n },
    ]);
  });

  it("omits the 1 300 and 1 350 suggestions with remaining 1 000", () => {
    expect(suggestedRefunds({ ...FIXTURE, remainingMinor: 1000n })).toEqual([]);
    expect(suggestedRefunds({ ...FIXTURE, remainingMinor: 1300n })).toEqual([
      { reason: "late_delivery", amountMinor: 1160n },
    ]);
  });

  it("omits a suggestion equal to the remaining balance, keeps one a unit below", () => {
    expect(
      suggestedRefunds({ ...FIXTURE, remainingMinor: 1350n }).map(
        (s) => s.reason,
      ),
    ).toEqual(["addon_missing", "late_delivery"]);
    expect(
      suggestedRefunds({ ...FIXTURE, remainingMinor: 1351n }).map(
        (s) => s.reason,
      ),
    ).toEqual(["addon_missing", "substitution_complaint", "late_delivery"]);
  });

  it("offers one add-on suggestion per add-on line, none for a surcharge, none at zero; the bouquet base keeps its date fee", () => {
    const order = {
      lines: [
        { id: "p", kind: "product", paidMinor: 2000n },
        { id: "a1", kind: "addon", paidMinor: 300n },
        { id: "a2", kind: "addon", paidMinor: 375n },
        { id: "free", kind: "addon", paidMinor: 0n },
        { id: "s", kind: "surcharge", paidMinor: 500n },
      ],
      buyerTotalMinor: 3175n,
      remainingMinor: 3175n,
    };
    expect(suggestedRefunds(order)).toEqual([
      { reason: "addon_missing", amountMinor: 300n, lineId: "a1" },
      { reason: "addon_missing", amountMinor: 375n, lineId: "a2" },
      // 30 % of the bouquet, 2 × 1 000 plus its 500 date fee (TASK-542)
      { reason: "substitution_complaint", amountMinor: 750n },
      // 20 % of 3 175 = 635 exactly
      { reason: "late_delivery", amountMinor: 635n },
    ]);
  });
});

/**
 * TASK-542: since TASK-540 a peak order's bouquet is two order lines, the bouquet and its date
 * fee. The suggestions read the two as the one bouquet amount the buyer paid, so a peak order
 * gets the same suggestions as before the cut.
 */
describe("suggestedRefunds on a peak order (TASK-542)", () => {
  const peak = {
    lines: [
      { id: "bouquet", kind: "product", paidMinor: 4090n },
      { id: "fee", kind: "surcharge", paidMinor: 500n },
    ],
    buyerTotalMinor: 4590n,
    remainingMinor: 4590n,
  };

  it("30 % and 20 % of the 4 590 the buyer paid, fee included", () => {
    expect(suggestedRefunds(peak)).toEqual([
      { reason: "substitution_complaint", amountMinor: 1377n },
      { reason: "late_delivery", amountMinor: 918n },
    ]);
  });

  it("equals the suggestions for the same order written as one bouquet line", () => {
    const whole = {
      ...peak,
      lines: [{ id: "bouquet", kind: "product", paidMinor: 4590n }],
    };
    expect(suggestedRefunds(peak)).toEqual(suggestedRefunds(whole));
  });

  it("rounds the bouquet with its fee: 30 % of 1 004 + 1 = 301.5 → 302, not 301", () => {
    expect(
      suggestedRefunds({
        lines: [
          { id: "bouquet", kind: "product", paidMinor: 1004n },
          { id: "fee", kind: "surcharge", paidMinor: 1n },
        ],
        buyerTotalMinor: 1005n,
        remainingMinor: 1005n,
      })[0],
    ).toEqual({ reason: "substitution_complaint", amountMinor: 302n });
  });
});

describe("percentHalfEven (spec 020a §5.2)", () => {
  it.each([
    // value, percent, expected: 20 % of 2 = 0.4 → 0; of 3 = 0.6 → 1
    [2n, 20n, 0n],
    [3n, 20n, 1n],
    // exact halves go to the even neighbour
    [5n, 30n, 2n], // 1.5 → 2
    [15n, 30n, 4n], // 4.5 → 4
    [25n, 30n, 8n], // 7.5 → 8
    [35n, 30n, 10n], // 10.5 → 10
    [5n, 50n, 2n], // 2.5 → 2
    [7n, 50n, 4n], // 3.5 → 4
    [4499n, 30n, 1350n], // 1349.7 → 1350
    [5800n, 20n, 1160n],
    [0n, 30n, 0n],
  ])("%s × %s %% → %s", (value, percent, expected) => {
    expect(percentHalfEven(value, percent)).toBe(expected);
  });
});

/**
 * TASK-580 (sweep finding MONEY-3; spec 020a AC-22 read with spec 047 §5.2 `linePaidAmounts`):
 * on an order with a code or store credit, a suggestion is what the buyer paid for the item,
 * never its list price. Chocolates at 25.00 PLN on an order with a 50 % code were paid 12.50.
 */
describe("suggestedRefunds on a discounted order (TASK-580)", () => {
  /** Bouquet 199.00 and chocolates 25.00 under a 50 % code: paid 99.50 and 12.50, total 112.00. */
  const halfOff = {
    lines: [
      { id: "bouquet", kind: "product", paidMinor: 9950n },
      { id: "chocolates", kind: "addon", paidMinor: 1250n },
    ],
    buyerTotalMinor: 11200n,
    remainingMinor: 11200n,
  };

  it("offers the add-on at its paid 12.50, and 30 % of the paid bouquet (29.85)", () => {
    expect(suggestedRefunds(halfOff)).toEqual([
      { reason: "addon_missing", amountMinor: 1250n, lineId: "chocolates" },
      { reason: "substitution_complaint", amountMinor: 2985n },
      { reason: "late_delivery", amountMinor: 2240n },
    ]);
  });

  it("a code on the bouquet only leaves the add-on at its price; the fee's share comes off the base", () => {
    expect(
      suggestedRefunds({
        lines: [
          // 40.90 bouquet and 5.00 fee under a 10 % bouquet code: shares 409 and 50.
          { id: "bouquet", kind: "product", paidMinor: 4090n - 409n },
          { id: "fee", kind: "surcharge", paidMinor: 500n - 50n },
          { id: "vase", kind: "addon", paidMinor: 1300n },
        ],
        buyerTotalMinor: 5431n,
        remainingMinor: 5431n,
      }),
    ).toEqual([
      { reason: "addon_missing", amountMinor: 1300n, lineId: "vase" },
      // 30 % of 4 131 = 1 239.3 → 1 239
      { reason: "substitution_complaint", amountMinor: 1239n },
      // 20 % of 5 431 = 1 086.2 → 1 086
      { reason: "late_delivery", amountMinor: 1086n },
    ]);
  });

  it("an add-on fully paid by credit offers nothing for it", () => {
    expect(
      suggestedRefunds({
        ...halfOff,
        lines: [
          { id: "bouquet", kind: "product", paidMinor: 9950n },
          { id: "chocolates", kind: "addon", paidMinor: 0n },
        ],
        buyerTotalMinor: 9950n,
        remainingMinor: 9950n,
      }).map((suggestion) => suggestion.reason),
    ).toEqual(["substitution_complaint", "late_delivery"]);
  });
});
