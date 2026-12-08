/**
 * Airwallex webhook verification and normalisation (spec 014 §5.2, AC-12 verify half, T-12
 * verify cases; TASK-500). The route's 200/400/413/500 half is TASK-501's.
 */
import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  AIRWALLEX_SIGNATURE_TOLERANCE_SECONDS,
  SUBSCRIBED_AIRWALLEX_EVENT_NAMES,
  verifyAirwallexWebhook,
} from "../../src/modules/payments/airwallex/webhook.ts";

const SECRET = "placeholder-airwallex-webhook-secret";
const NOW = new Date("2026-10-20T09:30:00.250Z");

function body(
  name = "payment_intent.succeeded",
  object: Record<string, unknown> = { id: "int_abc" },
): string {
  return JSON.stringify({
    id: "evt_1",
    name,
    account_id: "acct_placeholder0001",
    data: { object },
    created_at: "2026-10-20T09:29:59+0000",
    version: "2026-08-21",
  });
}

function sign(raw: string, at: Date, secret = SECRET) {
  const timestamp = String(at.getTime());
  return {
    "x-timestamp": timestamp,
    "x-signature": createHmac("sha256", secret)
      .update(`${timestamp}${raw}`)
      .digest("hex"),
  };
}

const verify = (
  raw: string,
  headers: Record<string, string>,
  livemode = false,
) => verifyAirwallexWebhook(raw, headers, SECRET, NOW, livemode);

describe("a signed, current event", () => {
  it("verifies and normalises to spec 013's event", () => {
    const raw = body();
    expect(verify(raw, sign(raw, NOW))).toEqual({
      id: "evt_1",
      type: "payment_intent.succeeded",
      livemode: false,
      createdAt: new Date("2026-10-20T09:29:59Z"),
      objectRef: "int_abc",
      objectType: "payment_intent",
    });
  });

  it("takes livemode from the environment, never from the body", () => {
    const raw = body();
    expect(verify(raw, sign(raw, NOW), true)).toMatchObject({ livemode: true });
  });

  it("reads header names case-insensitively", () => {
    const raw = body();
    const headers = sign(raw, NOW);
    expect(
      verify(raw, {
        "X-Timestamp": headers["x-timestamp"],
        "X-Signature": headers["x-signature"].toUpperCase(),
      }),
    ).toMatchObject({ id: "evt_1" });
  });

  it("names a payment attempt's intent as its object, a refund and a dispute as themselves", () => {
    const attempt = body("payment_attempt.failed", {
      id: "att_1",
      payment_intent_id: "int_9",
    });
    expect(verify(attempt, sign(attempt, NOW))).toMatchObject({
      objectRef: "int_9",
      objectType: "payment_intent",
    });
    const refund = body("refund.settled", {
      id: "rfd_1",
      payment_intent_id: "int_9",
    });
    expect(verify(refund, sign(refund, NOW))).toMatchObject({
      objectRef: "rfd_1",
      objectType: "refund",
    });
    const dispute = body("payment_dispute.won", {
      id: "dsp_1",
      payment_intent_id: "int_9",
    });
    expect(verify(dispute, sign(dispute, NOW))).toMatchObject({
      objectRef: "dsp_1",
      objectType: "payment_dispute",
    });
  });

  it("is accepted at exactly 300 s either side", () => {
    const raw = body();
    for (const offset of [-300_000, 300_000]) {
      expect(
        verify(raw, sign(raw, new Date(NOW.getTime() + offset))),
      ).toMatchObject({ id: "evt_1" });
    }
  });
});

describe("refusals: answered 400, stored nowhere", () => {
  const raw = body();
  const good = sign(raw, NOW);

  it("a missing x-timestamp or x-signature, or neither", () => {
    expect(verify(raw, { "x-signature": good["x-signature"] })).toEqual({
      kind: "signature_invalid",
      reason: "missing_header",
    });
    expect(verify(raw, { "x-timestamp": good["x-timestamp"] })).toEqual({
      kind: "signature_invalid",
      reason: "missing_header",
    });
    expect(verify(raw, {})).toEqual({
      kind: "signature_invalid",
      reason: "missing_header",
    });
    expect(verify(raw, { "x-timestamp": " ", "x-signature": " " })).toEqual({
      kind: "signature_invalid",
      reason: "missing_header",
    });
  });

  it("a signature of the right length but the wrong value", () => {
    const flipped = `${good["x-signature"].slice(0, -1)}${good["x-signature"].endsWith("0") ? "1" : "0"}`;
    expect(verify(raw, { ...good, "x-signature": flipped })).toEqual({
      kind: "signature_invalid",
      reason: "bad_signature",
    });
  });

  it("a signature of a different length, or not hex", () => {
    for (const signature of [
      good["x-signature"].slice(0, 62),
      `${good["x-signature"]}00`,
      "z".repeat(64),
    ]) {
      expect(verify(raw, { ...good, "x-signature": signature })).toMatchObject({
        kind: "signature_invalid",
      });
    }
  });

  it("a signature under another secret, or over a tampered body", () => {
    expect(
      verify(raw, sign(raw, NOW, "placeholder-other-secret")),
    ).toMatchObject({ reason: "bad_signature" });
    expect(verify(raw.replace("int_abc", "int_abd"), good)).toMatchObject({
      reason: "bad_signature",
    });
  });

  it("a timestamp in seconds instead of milliseconds is a bad signature or stale, never accepted", () => {
    const seconds = String(Math.floor(NOW.getTime() / 1000));
    const signature = createHmac("sha256", SECRET)
      .update(`${seconds}${raw}`)
      .digest("hex");
    expect(
      verify(raw, { "x-timestamp": seconds, "x-signature": signature }),
    ).toMatchObject({ reason: "stale_timestamp" });
  });

  it("a replay 301 s later, or a delivery dated 301 s ahead", () => {
    for (const offset of [-301_000, 301_000]) {
      expect(verify(raw, sign(raw, new Date(NOW.getTime() + offset)))).toEqual({
        kind: "signature_invalid",
        reason: "stale_timestamp",
      });
    }
    expect(AIRWALLEX_SIGNATURE_TOLERANCE_SECONDS).toBe(300);
  });

  it("a malformed timestamp", () => {
    expect(verify(raw, { ...good, "x-timestamp": "1e12" })).toMatchObject({
      reason: "malformed_header",
    });
    expect(verify(raw, { ...good, "x-timestamp": "-1" })).toMatchObject({
      reason: "malformed_header",
    });
  });

  it("a signed body that is not an Airwallex event", () => {
    for (const other of [
      "not json",
      "{}",
      JSON.stringify({ id: "evt_1", name: "x" }),
    ]) {
      expect(verify(other, sign(other, NOW))).toEqual({
        kind: "signature_invalid",
        reason: "unparseable_body",
      });
    }
  });
});

describe("the subscribed events", () => {
  it("cover intents, the failed attempt, the four refund states and disputes, and nothing twice", () => {
    expect(new Set(SUBSCRIBED_AIRWALLEX_EVENT_NAMES).size).toBe(
      SUBSCRIBED_AIRWALLEX_EVENT_NAMES.length,
    );
    expect(SUBSCRIBED_AIRWALLEX_EVENT_NAMES).toEqual(
      expect.arrayContaining([
        "payment_intent.succeeded",
        "payment_intent.cancelled",
        "payment_intent.requires_customer_action",
        "payment_intent.requires_capture",
        "payment_attempt.failed",
        "refund.received",
        "refund.accepted",
        "refund.settled",
        "refund.failed",
      ]),
    );
  });
});
