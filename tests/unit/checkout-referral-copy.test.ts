/**
 * The checkout's friend-discount notes carry no relay language (TASK-531; founder rule: buyers
 * never see partner, relay or florist-acceptance words, `src/config/honesty.ts`). "Offer" beside
 * "order" reads as a florist being offered the order, so `checkout.referral.firstOrderOnly` and
 * `checkout.referral.oneOffer` say "discount" instead, in every locale that ships them.
 */
import { describe, expect, it } from "vitest";

import { relayMatches } from "../../src/config/honesty.ts";
import { loadMessages } from "../../src/modules/i18n";
import { MESSAGE_NAMESPACES } from "../../src/modules/i18n/messages.ts";

const KEYS = ["firstOrderOnly", "oneOffer"] as const;

describe("checkout.referral notes (TASK-531)", () => {
  it.each(["en", "en-gb", "de", "pl"] as const)(
    "%s: no relay pattern matches either note",
    (locale) => {
      const messages = loadMessages(locale, MESSAGE_NAMESPACES) as {
        checkout: { referral: Record<(typeof KEYS)[number], string> };
      };
      for (const key of KEYS) {
        const text = messages.checkout.referral[key];
        expect(relayMatches(text, locale), `${locale} ${key}`).toEqual([]);
      }
    },
  );

  it("en keeps the meaning: one reduction per order, the friend's discount for a first order", () => {
    const { checkout } = loadMessages("en", MESSAGE_NAMESPACES) as {
      checkout: { referral: Record<(typeof KEYS)[number], string> };
    };
    expect(checkout.referral.firstOrderOnly).toBe(
      "Your friend's welcome discount is for a first order, so your total stays as shown.",
    );
    expect(checkout.referral.oneOffer).toBe(
      "One discount per order. We have used the one that saves you most.",
    );
  });
});
