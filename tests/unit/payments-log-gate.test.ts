/**
 * Spec 013 AC-32 (T-32; TASK-265): the log gate's rules, each watched red on a fixture line.
 * The gate itself runs inside every spec 013 integration suite
 * (`tests/integration/support/payments-log-gate.ts`).
 */
import { describe, expect, it } from "vitest";

import { createLogger } from "../../src/lib/logger.ts";
import { logProblems } from "../integration/support/payments-log-gate.ts";

const ORDER = "6c92c64a-2c2c-4e68-ba8e-5b4b263a7833";
// Shaped like a Stripe client secret so the gate and the redaction must catch it, and low in
// entropy so the secret scan (`pnpm audit:secrets`) does not read it as one (TASK-565).
const CLIENT_SECRET = "pi_fake_secret_fake";

function line(fields: Record<string, unknown>, msg: string): string {
  return JSON.stringify({ ...fields, level: "info", time: "t", msg });
}

describe("logProblems (spec 013 AC-32)", () => {
  it("passes a reconcile line with §11's fields", () => {
    expect(
      logProblems([
        line(
          {
            order_id: ORDER,
            purchase_id: ORDER,
            outcome: "captured",
            intent_status: "succeeded",
          },
          "payments.reconcile",
        ),
      ]),
    ).toEqual([]);
  });

  it("fails a key outside the allow-list on a spec 013 line", () => {
    expect(
      logProblems([
        line({ order_id: ORDER, buyer_country: "GB" }, "payments.started"),
      ]),
    ).toEqual(["payments.started: key buyer_country"]);
  });

  it("leaves another spec's keys to that spec", () => {
    expect(
      logProblems([line({ draft_id: ORDER }, "checkout.step_saved")]),
    ).toEqual([]);
  });

  it.each([
    ["client secret", CLIENT_SECRET],
    [
      "Stripe-Signature value",
      "t=1760601600,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e7",
    ],
    ["webhook signing secret", "whsec_abc123"],
    ["raw webhook body", '{"id":"evt_1","object":"event"}'],
    ["billing details", "billing_details"],
    ["email address", "jane.buyer@example.com"],
  ])("fails a %s anywhere in a line", (name, leak) => {
    expect(
      logProblems([line({ reason: leak }, "payments.webhook_rejected")]),
    ).toEqual([`payments.webhook_rejected: ${name}`]);
  });

  it("the logger's own redaction keeps a client secret and a signature out of a line", () => {
    const lines: string[] = [];
    const log = createLogger({
      write: (text) => lines.push(text),
      pretty: false,
    });
    log.warn(
      {
        client_secret: CLIENT_SECRET,
        "stripe-signature":
          "t=1760601600,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e7",
        reason: `see /return?payment_intent_client_secret=${CLIENT_SECRET}`,
      },
      "probe.redaction",
    );
    expect(logProblems(lines)).toEqual([]);
  });
});
