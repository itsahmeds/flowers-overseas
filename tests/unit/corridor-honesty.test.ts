/**
 * T-20, the unit half (spec 007 AC-19; TASK-095): the served sweep's corridor patterns
 * (`tests/support/listing-honesty.ts`, read by `tests/e2e/chrome-honesty.spec.ts`) over the
 * authored corpus and the corridor catalogue, and their own controls.
 *
 * `corridor:check`'s `guide-claims` rule is the source grep over the files; this proves the
 * **served** patterns spare every honest line the page prints, so a red e2e run means a claim and
 * never a pattern that cannot tell "Order by: None yet." from a cutoff.
 */
import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import {
  FORBIDDEN_CORRIDOR_TEXT,
  FORBIDDEN_GUIDE_STATE_TEXT,
  corridorHonestyOffences,
} from "../support/listing-honesty.ts";

import { listCorridorContent } from "@/modules/geo";

/** Every string under a catalogue node, flattened. */
function stringsOf(node: unknown): readonly string[] {
  if (typeof node === "string") return [node];
  if (node === null || typeof node !== "object") return [];
  return Object.values(node).flatMap(stringsOf);
}

describe("AC-19: the authored corpus passes the served sweep's patterns", () => {
  const corpus = listCorridorContent();

  it("reads a corpus to sweep", () => {
    expect(corpus.length).toBeGreaterThan(0);
  });

  for (const view of corpus) {
    it(`${view.locale}/${view.iso2}-${view.state}`, () => {
      const text = [
        view.seoTitle,
        view.seoDescription,
        view.h1,
        view.intro,
        view.body,
        view.localFlowers,
        view.taboos,
        ...view.faq.flatMap(({ q, a }) => [q, a]),
      ].join(" ");
      expect(corridorHonestyOffences(text, view.state)).toEqual([]);
    });
  }
});

describe("AC-19: the guide state's own catalogue lines pass", () => {
  const { facts, steps, calendar, coverage, flowers, faq, related } =
    en.corridor;
  const guideLines = [
    facts.eyebrow,
    facts.headingGuide,
    facts.delivering.label,
    facts.delivering.none,
    facts.orderBy.label,
    facts.orderBy.none,
    facts.deliveryDays.label,
    facts.deliveryDays.none,
    facts.soonest.label,
    facts.soonest.none,
    facts.cities.label,
    facts.cities.none,
    facts.prices.label,
    facts.prices.none,
    ...stringsOf(steps.guide),
    steps.eyebrowGuide,
    steps.headingGuide,
    ...stringsOf(calendar),
    ...stringsOf(coverage),
    ...stringsOf(flowers),
    ...stringsOf(faq),
    ...stringsOf(related),
  ];

  for (const line of guideLines) {
    it(line, () => {
      expect(corridorHonestyOffences(line, "guide")).toEqual([]);
    });
  }
});

describe("the patterns catch the claim and spare its honest neighbour", () => {
  const cases: readonly {
    readonly text: string;
    readonly guide: readonly string[];
    readonly live: readonly string[];
  }[] = [
    { text: "From €39, delivery and VAT in", guide: ["price"], live: [] },
    { text: "From 129 zł", guide: ["price"], live: [] },
    {
      text: "Order by 14:00 in Warsaw",
      guide: ["clock time", "order-by cutoff promise"],
      live: [],
    },
    { text: "Order by: None yet.", guide: [], live: [] },
    {
      text: "Pick a delivery date at checkout",
      guide: ["delivery date"],
      live: [],
    },
    {
      text: "Same-day delivery across Poland",
      guide: ["delivery-timing claim"],
      live: [],
    },
    {
      text: "Rated 4.8 out of 5 from 120 reviews",
      guide: ["out-of-five score", "rating", "review", "review count"],
      live: ["out-of-five score", "rating", "review", "review count"],
    },
    { text: "Start again from the home page", guide: [], live: [] },
    {
      text: "Our 40 florists in Poland",
      guide: ["florist count"],
      live: ["florist count"],
    },
    {
      text: "As trusted by Interflora",
      guide: ["partner name"],
      live: ["partner name"],
    },
    {
      text: "See our delivery photos",
      guide: ["delivery-photo claim"],
      live: ["delivery-photo claim"],
    },
    { text: "Mother's Day: 26 May 2027", guide: [], live: [] },
  ];

  for (const { text, guide, live } of cases) {
    it(text, () => {
      expect(corridorHonestyOffences(text, "guide").toSorted()).toEqual(
        [...guide].toSorted(),
      );
      expect(corridorHonestyOffences(text, "live").toSorted()).toEqual(
        [...live].toSorted(),
      );
    });
  }

  it("the live state reads only the always-forbidden list", () => {
    const names = (list: readonly { readonly name: string }[]) =>
      list.map(({ name }) => name);
    expect(names(FORBIDDEN_GUIDE_STATE_TEXT)).toEqual([
      "delivery-timing claim",
      "order-by cutoff promise",
      "price",
      "clock time",
      "delivery date",
    ]);
    expect(names(FORBIDDEN_CORRIDOR_TEXT)).toContain("delivery-photo claim");
  });
});
