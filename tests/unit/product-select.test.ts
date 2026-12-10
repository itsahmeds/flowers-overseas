/**
 * `POST /api/product/select`, the product page's no-JavaScript "Use this date" (spec 009 §14
 * A-orchestrator-2026-12-10d clause 2, AC-39's update-control clause; T-46 unit half; TASK-627).
 *
 * The buy form now holds the card message, so the update posts here and the route answers 303 to
 * the product URL whose only parameters are `tier` and `date`. The message, and every other field
 * of the body, never reaches the `Location`.
 */
import { describe, expect, it } from "vitest";

import { PRODUCT_SELECT_PATH } from "../../src/config/product-select.ts";
import {
  productAlternatePaths,
  productSelectResponse,
} from "../../src/modules/catalog";

const MESSAGE = "Alles Gute, Oma ł 👨‍👩‍👧";

function post(fields: Record<string, string>, method = "POST"): Request {
  return new Request(`http://flowersoverseas.test${PRODUCT_SELECT_PATH}`, {
    method,
    headers: { "content-type": "application/x-www-form-urlencoded" },
    ...(method === "POST"
      ? { body: new URLSearchParams(fields).toString() }
      : {}),
  });
}

/** The product page's form as a no-JavaScript browser posts it, message typed. */
const FORM = {
  locale: "pl",
  countryIso: "PL",
  sku: "FO-BQ-001",
  expectedCurrency: "PLN",
  "expect-stems_15": "23900",
  tier: "stems_21",
  date: "2027-03-08",
  cardMessage: MESSAGE,
};

describe("the select route (spec 009 AC-39: the update control)", () => {
  it("answers 303 to the product URL with `tier` and `date` as its only parameters", async () => {
    const path = (
      await productAlternatePaths({ sku: "FO-BQ-001", countryIso: "PL" })
    )["pl"];
    expect(path).toBeDefined();
    const response = await productSelectResponse(post(FORM));
    expect(response.status).toBe(303);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const location = response.headers.get("location") ?? "";
    expect(location).toBe(`${path}?tier=stems_21&date=2027-03-08`);
    const url = new URL(location, "http://flowersoverseas.test");
    expect([...url.searchParams.keys()]).toEqual(["tier", "date"]);
    // The message is dropped: in no form, under no name.
    expect(location).not.toContain("cardMessage");
    expect(decodeURIComponent(location)).not.toContain("Oma");
    expect(response.body).toBeNull();
  });

  it("drops a malformed tier or date and keeps the other", async () => {
    const path = (
      await productAlternatePaths({ sku: "FO-BQ-001", countryIso: "PL" })
    )["pl"];
    const badDate = await productSelectResponse(
      post({ ...FORM, date: "8 March" }),
    );
    expect(badDate.headers.get("location")).toBe(`${path}?tier=stems_21`);
    const badTier = await productSelectResponse(
      post({ ...FORM, tier: "Stems 21!" }),
    );
    expect(badTier.headers.get("location")).toBe(`${path}?date=2027-03-08`);
    const neither = await productSelectResponse(
      post({ ...FORM, tier: "", date: "" }),
    );
    expect(neither.headers.get("location")).toBe(path);
  });

  it("goes to the locale's home for a product page that does not exist, and to / with no locale", async () => {
    const unknown = await productSelectResponse(
      post({ ...FORM, sku: "FO-NOPE-999" }),
    );
    expect(unknown.status).toBe(303);
    expect(unknown.headers.get("location")).toBe("/pl");
    const none = await productSelectResponse(post({ cardMessage: MESSAGE }));
    expect(none.headers.get("location")).toBe("/");
    // An absolute or protocol-relative "locale" is not a locale: never an open redirect.
    const foreign = await productSelectResponse(
      post({ ...FORM, locale: "//evil.example" }),
    );
    expect(foreign.headers.get("location")).toBe("/");
  });

  it("answers 405 to a GET, so no form can reach it by URL", async () => {
    const response = await productSelectResponse(post({}, "GET"));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(response.headers.get("location")).toBeNull();
  });
});
