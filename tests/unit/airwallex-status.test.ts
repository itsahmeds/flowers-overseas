/**
 * The Airwallex status tables (spec 014 §5.2 "Status mapping", AC-8, T-08; TASK-500).
 */
import { describe, expect, it } from "vitest";

import {
  AIRWALLEX_DISPUTE_STATUSES,
  AIRWALLEX_INTENT_STATUSES,
  AIRWALLEX_REFUND_STATUSES,
  UnknownProviderStatus,
  disputeStatusOf,
  intentStatusOf,
  refundStatusOf,
} from "../../src/modules/payments/airwallex/status.ts";

describe("intent statuses", () => {
  it("map each of the six to exactly the spec's value", () => {
    expect(AIRWALLEX_INTENT_STATUSES).toEqual({
      REQUIRES_PAYMENT_METHOD: "requires_payment_method",
      REQUIRES_CUSTOMER_ACTION: "requires_action",
      PENDING: "processing",
      REQUIRES_CAPTURE: "requires_capture",
      SUCCEEDED: "succeeded",
      CANCELLED: "canceled",
    });
    for (const [status, mapped] of Object.entries(AIRWALLEX_INTENT_STATUSES)) {
      expect(intentStatusOf(status)).toBe(mapped);
    }
  });
});

describe("refund statuses", () => {
  it("map RECEIVED and ACCEPTED to pending, SETTLED to succeeded, FAILED to failed, and nothing else", () => {
    expect(AIRWALLEX_REFUND_STATUSES).toEqual({
      RECEIVED: "pending",
      ACCEPTED: "pending",
      SETTLED: "succeeded",
      FAILED: "failed",
    });
    expect(refundStatusOf("SETTLED")).toBe("succeeded");
    // An older version's word is not in the pinned table.
    expect(() => refundStatusOf("SUCCEEDED")).toThrow(UnknownProviderStatus);
  });
});

describe("dispute statuses", () => {
  it("map the pinned version's nine onto open, won, lost and closed", () => {
    expect(Object.keys(AIRWALLEX_DISPUTE_STATUSES).sort()).toEqual([
      "ACCEPTED",
      "CHALLENGED",
      "EXPIRED",
      "LOST",
      "PENDING_CLOSURE",
      "PENDING_DECISION",
      "REQUIRES_RESPONSE",
      "REVERSED",
      "WON",
    ]);
    expect(disputeStatusOf("REQUIRES_RESPONSE")).toBe("open");
    expect(disputeStatusOf("WON")).toBe("won");
    expect(disputeStatusOf("ACCEPTED")).toBe("lost");
    expect(disputeStatusOf("EXPIRED")).toBe("closed");
  });
});

describe("an unlisted status throws, never a silent default", () => {
  it.each([
    "",
    "succeeded",
    "Succeeded",
    "REQUIRES_CONFIRMATION",
    "toString",
    "__proto__",
    "constructor",
  ])("%j", (status) => {
    expect(() => intentStatusOf(status)).toThrow(UnknownProviderStatus);
    expect(() => refundStatusOf(status)).toThrow(UnknownProviderStatus);
    expect(() => disputeStatusOf(status)).toThrow(UnknownProviderStatus);
  });
});
