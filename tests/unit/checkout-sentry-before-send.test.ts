/**
 * Spec 013 AC-32, the browser half (T-32; TASK-265): step 3's Sentry `beforeSend` fixture.
 *
 * A browser event as Sentry would build it on step 3 and on the return from a 3DS or bank
 * redirect: the request with a form body and Stripe's three return parameters (one of them the
 * client secret), a navigation and a fetch breadcrumb whose URLs carry the same query, a form
 * value in a breadcrumb's `data`, and the buyer's email in the exception text. After
 * `checkoutBeforeSend` no body, no query string and no form value is left anywhere in the event.
 * The server's `beforeSend` alone keeps a query in `request.url` (by design, for the other
 * routes): the last case shows that is why step 3 needs its own.
 */
import { describe, expect, it } from "vitest";

import {
  REDACTED_CLIENT_SECRET,
  isRedactedLogKey,
  scrubText,
} from "../../src/lib/logger.ts";
import {
  beforeSend,
  checkoutBeforeSend,
  type ScrubbableEvent,
} from "../../src/lib/sentry.ts";

// Shaped like a Stripe client secret so the redaction must catch it, and low in entropy so the
// secret scan (`pnpm audit:secrets`) does not read it as one (TASK-565).
const CLIENT_SECRET = "pi_fake_secret_fake";
const EMAIL = "jane.buyer@example.com";
const FORM_VALUE = "Flat 4, 12 Rose Street";
const RETURN_QUERY = `payment_intent=pi_3QfixtureAbc&payment_intent_client_secret=${CLIENT_SECRET}&redirect_status=failed`;

function stepThreeEvent(): ScrubbableEvent {
  return {
    request: {
      url: `https://flowersoverseas.com/en-gb/checkout/return?${RETURN_QUERY}`,
      method: "POST",
      data: { email: EMAIL, billing_line1: FORM_VALUE },
      query_string: RETURN_QUERY,
      cookies: { fo_checkout: "draft-token" },
    },
    transaction: `/en-gb/checkout/return?${RETURN_QUERY}`,
    breadcrumbs: [
      {
        category: "navigation",
        data: {
          from: "/en-gb/checkout",
          to: `/en-gb/checkout/return?${RETURN_QUERY}#frame`,
        },
      },
      {
        category: "fetch",
        data: {
          url: `https://flowersoverseas.com/en-gb/checkout?step=3&secret=${CLIENT_SECRET}`,
          method: "POST",
          status_code: 200,
          body: FORM_VALUE,
        },
      },
      {
        category: "ui.input",
        message: "input#billing-line1",
        data: { value: FORM_VALUE },
      },
    ],
    exception: {
      values: [{ type: "Error", value: `confirm failed for ${EMAIL}` }],
    },
    extra: { returnUrl: `/en-gb/checkout/return?${RETURN_QUERY}` },
  };
}

describe("step 3's browser beforeSend (spec 013 AC-32, T-32)", () => {
  const scrubbed = checkoutBeforeSend(stepThreeEvent());
  const text = JSON.stringify(scrubbed);

  it("drops the request body, the query string field and the cookies", () => {
    expect(scrubbed.request?.data).toBeUndefined();
    expect(scrubbed.request?.query_string).toBeUndefined();
    expect(scrubbed.request?.cookies).toBeUndefined();
  });

  it("keeps each URL without its query or fragment", () => {
    expect(scrubbed.request?.url).toBe(
      "https://flowersoverseas.com/en-gb/checkout/return",
    );
    expect(scrubbed["transaction"]).toBe("/en-gb/checkout/return");
    expect(scrubbed.breadcrumbs).toEqual([
      {
        category: "navigation",
        data: { from: "/en-gb/checkout", to: "/en-gb/checkout/return" },
      },
      {
        category: "fetch",
        data: {
          url: "https://flowersoverseas.com/en-gb/checkout",
          method: "POST",
          status_code: 200,
        },
      },
      { category: "ui.input", message: "[REDACTED]", data: {} },
    ]);
    expect(scrubbed.extra).toEqual({ returnUrl: "/en-gb/checkout/return" });
  });

  it("leaves no client secret, email, form value or Stripe parameter anywhere", () => {
    for (const leak of [
      CLIENT_SECRET,
      "_secret_",
      EMAIL,
      FORM_VALUE,
      "payment_intent=",
      "redirect_status",
    ]) {
      expect(text, leak).not.toContain(leak);
    }
  });

  it("the server's beforeSend alone keeps the return query in request.url", () => {
    const server = beforeSend(stepThreeEvent());
    expect(server.request?.url).toContain("redirect_status=failed");
  });
});

describe("the logger's Stripe credentials (spec 013 §8 'Logs and PII', AC-32)", () => {
  it.each([
    "client_secret",
    "clientSecret",
    "payment_intent_client_secret",
    "stripe-signature",
    "Stripe-Signature",
    "stripe_signature",
  ])("%s is a redacted key", (key) => {
    expect(isRedactedLogKey(key)).toBe(true);
  });

  it("a client secret inside any text becomes its marker", () => {
    expect(
      scrubText(`/return?payment_intent_client_secret=${CLIENT_SECRET}`),
    ).toBe(`/return?payment_intent_client_secret=${REDACTED_CLIENT_SECRET}`);
  });

  it("an intent id alone stays readable", () => {
    expect(scrubText("pi_3QfixtureAbc")).toBe("pi_3QfixtureAbc");
  });
});
