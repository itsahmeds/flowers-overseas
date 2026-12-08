/**
 * The chooser and a product the chosen country does not sell (spec 004 §14 A-founder-2026-10-24a
 * item 3, AC-78; TASK-385). Every product is sold in every demo shop country today, so the product
 * page's existence rule is replaced here: Amber Hour is not sold in Romania.
 *
 * A choice of that country (by the form or by the path form) answers `303` with the cookie to the
 * chooser page with the country in `to`, which renders the not-available state (status 200, no
 * cookie). TASK-392 (AC-83, T-89's unit half): the carried `from` survives the 303, and the state's
 * view holds the line's product and country, the 3 closest core products as Romania's cards at
 * their exact prices, and the back link to the product in the country the visitor came from.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/modules/catalog/product", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../../src/modules/catalog/product")>();
  return {
    ...original,
    productPageExists: (input: { sku: string; countryIso: string }) =>
      input.sku === "FO-BQ-001" && input.countryIso === "RO"
        ? Promise.resolve(false)
        : original.productPageExists(input as never),
  };
});

const {
  chooserChoiceResponse,
  chooserPageState,
  chooserPageView,
  closestMatches,
  decideChooser,
  isCore,
  productChooserHref,
} = await import("../../src/modules/catalog");

describe("a product not sold in the chosen country (AC-78)", () => {
  it("answers the form's choice with a 303 to the chooser's not-available state and the cookie", async () => {
    const response = await chooserChoiceResponse({
      locale: "en",
      segments: ["product", "amber-hour"],
      to: ["ro"],
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "/en/choose-country/product/amber-hour?to=ro",
    );
    expect(response.headers.getSetCookie()).toEqual([
      "fo_dest=ro; Max-Age=15552000; Path=/; SameSite=Lax; Secure",
    ]);
  });

  it("answers the path form the same way, never a 303 to itself", async () => {
    const response = await chooserChoiceResponse({
      locale: "en",
      segments: ["ro", "product", "amber-hour"],
      to: [],
    });
    expect(response.headers.get("location")).toBe(
      "/en/choose-country/product/amber-hour?to=ro",
    );
  });

  it("shows the not-available state on the page that 303 lands on", async () => {
    expect(
      chooserPageState(
        await decideChooser("en", ["product", "amber-hour"], ["ro"]),
      ),
    ).toEqual({ kind: "unavailable", iso2: "RO", sku: "FO-BQ-001" });
  });

  it("still lands on the product page where it is sold", async () => {
    const response = await chooserChoiceResponse({
      locale: "en",
      segments: ["pl", "product", "amber-hour"],
      to: [],
    });
    expect(response.headers.get("location")).toBe(
      "/en/poland/product/amber-hour",
    );
  });
});

describe("the not-available page (AC-83)", () => {
  const NOW = new Date("2026-11-28T12:00:00Z");

  it("links the product page's change destination to the chooser with its country as from", () => {
    expect(productChooserHref("en", "FO-BQ-001", "PL")).toBe(
      "/en/choose-country/product/amber-hour?from=pl",
    );
  });

  it("carries from through the choice's 303 to the not-available state", async () => {
    const response = await chooserChoiceResponse({
      locale: "en",
      segments: ["product", "amber-hour"],
      to: ["ro"],
      from: "PL",
    });
    expect(response.headers.get("location")).toBe(
      "/en/choose-country/product/amber-hour?to=ro&from=pl",
    );
  });

  it("views the line, the closest core products at Romania's prices and the back link", async () => {
    const state = chooserPageState(
      await decideChooser("en", ["product", "amber-hour"], ["ro"]),
    );
    const view = await chooserPageView(
      "en",
      { locale: "en", kind: "product", sku: "FO-BQ-001" },
      state,
      { remembered: undefined, chips: 6, from: "PL", now: NOW },
    );
    const unavailable = view.unavailable;
    if (unavailable === undefined) throw new Error("no not-available view");
    expect(unavailable.product).toBe("Amber Hour");
    expect(unavailable.country).toBe("Romania");
    const expected = await closestMatches("FO-BQ-001", "RO", {
      locale: "en",
      from: "PL",
      now: NOW,
    });
    expect(expected).toHaveLength(3);
    expect(unavailable.matches.map((card) => card.productId)).toEqual(expected);
    for (const card of unavailable.matches) {
      expect(await isCore(card.productId), card.productId).toBe(true);
      expect(card.price.currency).toBe("RON");
      expect(card.href).toMatch(/^\/en\/romania\/product\//u);
    }
    expect(unavailable.back).toEqual({
      href: "/en/poland/product/amber-hour",
      country: "Poland",
    });
  });

  it("has no back link without a from, and none to the chosen country itself", async () => {
    const state = {
      kind: "unavailable",
      iso2: "RO",
      sku: "FO-BQ-001",
    } as const;
    const next = { locale: "en", kind: "product", sku: "FO-BQ-001" } as const;
    for (const from of [undefined, "RO"] as const) {
      const view = await chooserPageView("en", next, state, {
        remembered: undefined,
        chips: 6,
        from,
        now: NOW,
      });
      expect(view.unavailable?.back, String(from)).toBeUndefined();
    }
  });
});
