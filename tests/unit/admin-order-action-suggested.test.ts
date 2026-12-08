/**
 * Spec 020a T-23 (AC-22, the data half; TASK-359): `suggestedRefunds` on AC-22's fixture, the
 * omission rule, and half-to-even rounding on the boundaries.
 */
import { describe, expect, it } from "vitest";

import {
  percentHalfEven,
  suggestedRefunds,
} from "../../src/modules/admin/order-actions/suggested.ts";

/** AC-22: one product line of 4 500, one add-on line of 2 × 650, total 5 800 EUR minor units. */
const FIXTURE = {
  lines: [
    { id: "line-product", kind: "product", qty: 1, unitRetailMinor: 4500n },
    { id: "line-vase", kind: "addon", qty: 2, unitRetailMinor: 650n },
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
        { id: "p", kind: "product", qty: 2, unitRetailMinor: 1000n },
        { id: "a1", kind: "addon", qty: 1, unitRetailMinor: 300n },
        { id: "a2", kind: "addon", qty: 3, unitRetailMinor: 125n },
        { id: "free", kind: "addon", qty: 1, unitRetailMinor: 0n },
        { id: "s", kind: "surcharge", qty: 1, unitRetailMinor: 500n },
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
      { id: "bouquet", kind: "product", qty: 1, unitRetailMinor: 4090n },
      { id: "fee", kind: "surcharge", qty: 1, unitRetailMinor: 500n },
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
      lines: [
        { id: "bouquet", kind: "product", qty: 1, unitRetailMinor: 4590n },
      ],
    };
    expect(suggestedRefunds(peak)).toEqual(suggestedRefunds(whole));
  });

  it("rounds the bouquet with its fee: 30 % of 1 004 + 1 = 301.5 → 302, not 301", () => {
    expect(
      suggestedRefunds({
        lines: [
          { id: "bouquet", kind: "product", qty: 1, unitRetailMinor: 1004n },
          { id: "fee", kind: "surcharge", qty: 1, unitRetailMinor: 1n },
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
