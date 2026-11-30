/**
 * Spec 049 AC-8 / T-08 (TASK-482): a subscription draft's mode and `planReadiness()`.
 */
import { describe, expect, it, vi } from "vitest";

import {
  type PlanReadinessSources,
  planCheckoutMode,
  planReadiness,
} from "@/modules/subscriptions";
import { planOpen } from "@/lib/plan-open";

const READY: PlanReadinessSources = {
  coversSubscription: () => true,
  planLegalKeysReviewed: () => true,
  flagOn: () => Promise.resolve(true),
};

describe("planCheckoutMode (AC-8)", () => {
  it("turns demo into closed", () => {
    expect(planCheckoutMode("demo", true)).toBe("closed");
  });

  it("keeps live only with planReadiness", () => {
    expect(planCheckoutMode("live", true)).toBe("live");
    expect(planCheckoutMode("live", false)).toBe("closed");
  });

  it("leaves test and closed as they are", () => {
    expect(planCheckoutMode("test", false)).toBe("test");
    expect(planCheckoutMode("closed", true)).toBe("closed");
  });
});

describe("planReadiness (AC-8)", () => {
  it("holds with every term true", async () => {
    await expect(planReadiness("en-gb", "GB", "PL", READY)).resolves.toBe(true);
  });

  it.each([
    [
      "terms covers lacks subscription",
      {
        coversSubscription: (kind: string) => kind !== "terms",
      },
    ],
    [
      "cancellation covers lacks subscription",
      {
        coversSubscription: (kind: string) => kind !== "cancellation",
      },
    ],
    [
      "checkout.legal.plan.* unreviewed",
      { planLegalKeysReviewed: () => false },
    ],
    ["flag off", { flagOn: () => Promise.resolve(false) }],
  ])("fails when %s, so the mode is closed", async (_, broken) => {
    const ready = await planReadiness("de", "DE", "PL", {
      ...READY,
      ...broken,
    });
    expect(ready).toBe(false);
    expect(planCheckoutMode("live", ready)).toBe("closed");
  });

  it("asks the buyer's regime for each document", async () => {
    const asked: string[] = [];
    await planReadiness("en-gb", "GB", "PL", {
      ...READY,
      coversSubscription: (kind, regime) => {
        asked.push(`${kind}:${regime}`);
        return true;
      },
    });
    expect(asked).toEqual(["terms:uk", "cancellation:uk"]);
  });
});

describe("planOpen", () => {
  it("reads the destination's subscriptions.open", async () => {
    const read = vi.fn(() => Promise.resolve(true));
    await expect(planOpen("PL", read)).resolves.toBe(true);
    expect(read).toHaveBeenCalledWith("subscriptions.open", {
      kind: "country",
      ref: "PL",
    });
  });

  it("counts an unreadable flag as off", async () => {
    await expect(
      planOpen("PL", () => Promise.reject(new Error("no database"))),
    ).resolves.toBe(false);
  });
});
