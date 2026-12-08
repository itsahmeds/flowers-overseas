/**
 * The public client boundaries' hand-written guards (ruling
 * `docs/decisions/2026-12-08-zod-public-client.md`; spec 001 AC-53, spec 004 AC-25; TASK-545).
 *
 * Three browser reads on public routes cannot carry zod (AC-25 keeps it out of every public
 * bundle), so each checks its input with a small type guard instead, and the AC-53 scan
 * (`tests/unit/zod-boundaries.test.ts`, `PUBLIC_CLIENT`) exempts exactly those files. Each guard
 * is fed the shape it accepts and then bad input, one fault at a time, so no single check can be
 * removed with this file still green.
 */
import { describe, expect, it } from "vitest";

import {
  isAllowedQueryKey,
  sanitisePageLocation,
} from "../../src/modules/analytics/location.ts";
import { isSuggestItem } from "../../src/modules/ui/search/SearchSuggest.tsx";
import {
  type PricesDocumentBody,
  isPricesDocument,
} from "../../src/modules/ui/shop/remembered-country.ts";

describe("isSuggestItem: one suggestion row before it renders", () => {
  const ITEM = { kind: "product", label: "Red roses", href: "/en/product/a" };

  it("accepts every kind the route answers with", () => {
    for (const kind of [
      "product",
      "occasion",
      "category",
      "destination",
      "page",
    ]) {
      expect(isSuggestItem({ ...ITEM, kind }), kind).toBe(true);
    }
  });

  it.each([
    ["null", null],
    ["a string", "/en/product/a"],
    ["an array", [ITEM]],
    ["an unknown kind", { ...ITEM, kind: "price" }],
    ["a missing kind", { label: ITEM.label, href: ITEM.href }],
    ["an empty label", { ...ITEM, label: "" }],
    ["a number label", { ...ITEM, label: 7 }],
    ["an absolute href", { ...ITEM, href: "https://evil.test/" }],
    ["a protocol-relative href", { ...ITEM, href: "//evil.test/a" }],
    ["a javascript: href", { ...ITEM, href: "javascript:alert(1)" }],
    ["an href with a query", { ...ITEM, href: "/en/search?q=roses" }],
    ["a missing href", { kind: ITEM.kind, label: ITEM.label }],
  ])("rejects %s", (_, value) => {
    expect(isSuggestItem(value)).toBe(false);
  });
});

describe("isPricesDocument: the remembered country's prices document", () => {
  const BODY: PricesDocumentBody = {
    iso2: "pl",
    chooser: "/en/choose-country",
    line: "Sending to Poland",
    sendingTo: "Sending to Poland",
    change: "change destination",
    cards: {
      "SKU-A": {
        price: "from PLN 149.00",
        inclusive: "Includes VAT and delivery",
        equivalents: null,
      },
      "SKU-B": {
        price: "from PLN 199.00",
        inclusive: "Includes VAT and delivery",
        equivalents: "about €46.00",
      },
    },
    links: { "": "/en/poland/flowers" },
  };

  it("accepts the document the route serves, and an empty card and link map", () => {
    expect(isPricesDocument(BODY)).toBe(true);
    expect(isPricesDocument({ ...BODY, cards: {}, links: {} })).toBe(true);
  });

  it("accepts what GET /api/prices/en/pl serves today", async () => {
    const { GET } =
      await import("../../src/app/api/prices/[locale]/[iso2]/route.ts");
    const served = await GET(new Request("https://example.test/"), {
      params: Promise.resolve({ locale: "en", iso2: "pl" }),
    });
    expect(isPricesDocument(await served.json())).toBe(true);
  });

  const card = BODY.cards["SKU-A"];
  it.each([
    ["null", null],
    ["an array", [BODY]],
    ["an uppercase country", { ...BODY, iso2: "PL" }],
    ["a country code with a path", { ...BODY, iso2: "pl/x" }],
    ["a missing chooser", { ...BODY, chooser: undefined }],
    ["a number line", { ...BODY, line: 1 }],
    ["a missing selector summary", { ...BODY, sendingTo: undefined }],
    ["a null change label", { ...BODY, change: null }],
    ["cards as an array", { ...BODY, cards: [card] }],
    ["a card that is a string", { ...BODY, cards: { "SKU-A": "149" } }],
    [
      "a card with a number price",
      { ...BODY, cards: { "SKU-A": { ...card, price: 149 } } },
    ],
    [
      "a card with no inclusive wording",
      { ...BODY, cards: { "SKU-A": { ...card, inclusive: undefined } } },
    ],
    [
      "a card with missing equivalents",
      { ...BODY, cards: { "SKU-A": { ...card, equivalents: undefined } } },
    ],
    ["links missing", { ...BODY, links: undefined }],
    ["a link that is not a string", { ...BODY, links: { "": 1 } }],
  ])("rejects %s", (_, value) => {
    expect(isPricesDocument(value)).toBe(false);
  });
});

describe("isAllowedQueryKey: the only query keys a page_location keeps", () => {
  it("accepts step and the five utm keys", () => {
    for (const key of [
      "step",
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
    ]) {
      expect(isAllowedQueryKey(key), key).toBe(true);
    }
  });

  it.each([
    ["email", "email"],
    ["the search words", "q"],
    ["an uppercase utm key", "UTM_SOURCE"],
    ["a padded key", "step "],
    ["an empty key", ""],
    ["a prototype name", "__proto__"],
    ["an inherited method name", "toString"],
    ["a number", 7],
    ["undefined", undefined],
  ])("rejects %s", (_, key) => {
    expect(isAllowedQueryKey(key)).toBe(false);
  });

  it("so a sanitised location drops every other key", () => {
    expect(
      sanitisePageLocation(
        "https://example.test/en/search?q=roses&email=a%40b.test&step=2&toString=1",
      ),
    ).toBe("https://example.test/en/search?step=2");
  });
});
