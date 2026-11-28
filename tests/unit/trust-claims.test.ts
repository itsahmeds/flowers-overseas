/**
 * T-117 and T-122's unit half (spec 004 §14 A-founder-2026-10-24a item 11, AC-111, AC-116 (b) and
 * (c); TASK-394): `TRUST_CLAIMS`, `deliveryPhotoRequired()` over the order transition table, the
 * live-payments predicate in its four configurations, and the `payments.stripe` toggle's purge of
 * every page carrying the points.
 */
import { describe, expect, it, vi } from "vitest";

import { TRANSITIONS, type TransitionRow } from "@/config/order-machine";
import {
  TRUST_CACHE_TAG,
  TRUST_CLAIMS,
  deliveryPhotoRequired,
  trueTrustClaims,
} from "@/config/trust";
import { dirtiedTags } from "@/lib/flags";
import { livePayments, stripeLiveMode } from "@/lib/trust-facts";

const LIVE_KEY = ["sk", "live", "x".repeat(24)].join("_");
const TEST_KEY = ["sk", "test", "x".repeat(24)].join("_");

/** A table with one closing arrow out of `delivered` that skips the photo (AC-116 (b)'s fixture). */
const PHOTO_LESS: readonly TransitionRow[] = [
  ...TRANSITIONS,
  {
    from: "delivered",
    event: "order.closed",
    to: "closed",
    allowedActors: ["system"],
  },
];

describe("deliveryPhotoRequired() (AC-116 (b))", () => {
  it("is true over the committed transition table", () => {
    expect(deliveryPhotoRequired(TRANSITIONS)).toBe(true);
  });

  it("is false with a closing arrow out of delivered that skips the photo", () => {
    expect(deliveryPhotoRequired(PHOTO_LESS)).toBe(false);
  });

  it("is false when the table has no photo step out of delivered", () => {
    expect(
      deliveryPhotoRequired(
        TRANSITIONS.filter((row) => row.event !== "order.photo_uploaded"),
      ),
    ).toBe(false);
  });
});

describe("TRUST_CLAIMS (AC-111, AC-116)", () => {
  const ids = (transitions: readonly TransitionRow[], live: boolean) =>
    trueTrustClaims({ transitions, livePayments: live }).map(
      (claim) => claim.id,
    );

  it("lists item 11's three claims in order, with their keys", () => {
    expect(
      TRUST_CLAIMS.map((claim) => [
        claim.id,
        claim.nameKey,
        claim.sentenceKey,
        claim.shortKey,
      ]),
    ).toEqual([
      [
        "promise",
        "nav.utility.guarantee",
        "trust.promise.line",
        "nav.utility.guarantee",
      ],
      [
        "photo",
        "home.proof.photo.title",
        "home.proof.photo.body",
        "trust.photo.short",
      ],
      [
        "payment",
        "trust.payment.name",
        "footer.payment.processor",
        "trust.payment.name",
      ],
    ]);
  });

  it("shows the promise and the photo today, and no payment point", () => {
    expect(ids(TRANSITIONS, false)).toEqual(["promise", "photo"]);
  });

  it("closes up with no gap when the photo predicate is false", () => {
    expect(ids(PHOTO_LESS, true)).toEqual(["promise", "payment"]);
  });

  it("shows all three with live payments", () => {
    expect(ids(TRANSITIONS, true)).toEqual(["promise", "photo", "payment"]);
  });
});

describe("live payments (AC-116 (c))", () => {
  const production = {
    APP_ENV: "production",
    NEXT_PUBLIC_APP_ENV: "production",
  };
  const flag = (on: boolean) => vi.fn(() => Promise.resolve(on));

  it("is false with the flag off, even in live mode", async () => {
    expect(
      await livePayments(
        { ...production, STRIPE_SECRET_KEY: LIVE_KEY },
        flag(false),
      ),
    ).toBe(false);
  });

  it("is false with the flag on in test mode, and never asks the flag", async () => {
    const on = flag(true);
    expect(
      await livePayments({ ...production, STRIPE_SECRET_KEY: TEST_KEY }, on),
    ).toBe(false);
    expect(on).not.toHaveBeenCalled();
  });

  it("is false with only the backup processor configured (no Stripe key)", async () => {
    expect(
      await livePayments(
        { ...production, MOLLIE_API_KEY: "live_backup" },
        flag(true),
      ),
    ).toBe(false);
  });

  it("is true with the flag on and a live key in production", async () => {
    expect(
      await livePayments(
        { ...production, STRIPE_SECRET_KEY: LIVE_KEY },
        flag(true),
      ),
    ).toBe(true);
  });

  it("is false with a live key outside production", () => {
    expect(
      stripeLiveMode({
        APP_ENV: "staging",
        NEXT_PUBLIC_APP_ENV: "staging",
        STRIPE_SECRET_KEY: LIVE_KEY,
      }),
    ).toBe(false);
  });

  it("fails closed when the flag cannot be read", async () => {
    expect(
      await livePayments({ ...production, STRIPE_SECRET_KEY: LIVE_KEY }, () =>
        Promise.reject(new Error("no database")),
      ),
    ).toBe(false);
  });
});

describe("the payments flag purges every page with the points (AC-116 (c))", () => {
  it("dirties the trust tag", () => {
    expect(dirtiedTags("payments.stripe")).toEqual([TRUST_CACHE_TAG]);
  });

  it("resolves the trust tag to every home and every product page", async () => {
    const { pathsForTag } = await import("@/lib/cache");
    const paths = await pathsForTag(TRUST_CACHE_TAG);
    for (const home of ["/en", "/en-gb", "/de", "/pl"]) {
      expect(paths).toContain(home);
    }
    expect(paths).toContain("/en/poland/product/amber-hour");
    expect(paths.some((path) => path.includes("/choose-country"))).toBe(false);
  });
});
