/**
 * T-90 (spec 004 §14 A-founder-2026-10-24a item 3, AC-84; TASK-392): `closestMatches()`'s pinned
 * order. Same colour family and same band first, then same colour, then same band, then the
 * chosen country's "Our order", then SKU; never the product itself; at most 3; the same list on
 * every run, whatever order the candidates arrive in. Over the committed catalogue: only core
 * products the country sells.
 */
import { describe, expect, it } from "vitest";

import {
  type MatchCandidate,
  type MatchSubject,
  closestMatches,
  isCore,
  productPageExists,
  rankClosestMatches,
} from "../../src/modules/catalog";

const ORIGINAL: MatchSubject = { sku: "O-1", colour: "pink", band: "mid" };

/** One candidate of each closeness, each with an "Our order" that would put it first alone. */
const FIXTURE: readonly MatchCandidate[] = [
  { sku: "N-1", colour: "red", band: "low", ourOrder: 0 }, // neither
  { sku: "B-1", colour: "red", band: "mid", ourOrder: 1 }, // band only
  { sku: "C-1", colour: "pink", band: "high", ourOrder: 2 }, // colour only
  { sku: "CB-2", colour: "pink", band: "mid", ourOrder: 4 }, // colour and band, later
  { sku: "CB-1", colour: "pink", band: "mid", ourOrder: 3 }, // colour and band
  { sku: "O-1", colour: "pink", band: "mid", ourOrder: 0 }, // the product itself
];

describe("rankClosestMatches(): the pinned order (AC-84)", () => {
  it("ranks colour and band, then colour, then band, then Our order, at most 3", () => {
    expect(rankClosestMatches(ORIGINAL, FIXTURE)).toEqual([
      "CB-1",
      "CB-2",
      "C-1",
    ]);
  });

  it("puts the band-only match before one that shares neither", () => {
    expect(rankClosestMatches(ORIGINAL, FIXTURE, 5)).toEqual([
      "CB-1",
      "CB-2",
      "C-1",
      "B-1",
      "N-1",
    ]);
  });

  it("never suggests the product itself", () => {
    expect(rankClosestMatches(ORIGINAL, FIXTURE, 10)).not.toContain("O-1");
  });

  it("breaks an Our order tie by SKU, the same list on every run", () => {
    const tied: MatchCandidate[] = [
      { sku: "Z-9", colour: "white", band: "low", ourOrder: 7 },
      { sku: "A-1", colour: "white", band: "low", ourOrder: 7 },
      { sku: "M-5", colour: "white", band: "low", ourOrder: 7 },
    ];
    const expected = ["A-1", "M-5", "Z-9"];
    expect(rankClosestMatches(ORIGINAL, tied)).toEqual(expected);
    expect(rankClosestMatches(ORIGINAL, [...tied].reverse())).toEqual(expected);
    expect(
      rankClosestMatches(ORIGINAL, [tied[2], tied[0], tied[1]] as never),
    ).toEqual(expected);
  });

  it("with no band for the original, ranks by colour then Our order", () => {
    expect(
      rankClosestMatches({ ...ORIGINAL, band: undefined }, FIXTURE),
    ).toEqual(["C-1", "CB-1", "CB-2"]);
  });

  it("returns fewer when fewer exist", () => {
    expect(rankClosestMatches(ORIGINAL, FIXTURE.slice(0, 2))).toEqual([
      "B-1",
      "N-1",
    ]);
  });
});

describe("closestMatches() over the committed catalogue (AC-84)", () => {
  const NOW = new Date("2026-11-28T12:00:00Z");

  it("suggests 3 distinct core products the country sells, never the product, the same twice", async () => {
    const first = await closestMatches("FO-BQ-003", "DE", {
      locale: "en",
      from: "PL",
      now: NOW,
    });
    expect(first).toHaveLength(3);
    expect(new Set(first).size).toBe(3);
    expect(first).not.toContain("FO-BQ-003");
    for (const sku of first) {
      expect(await isCore(sku), sku).toBe(true);
      expect(
        await productPageExists({ sku, countryIso: "DE", locale: "en" }),
        sku,
      ).toBe(true);
    }
    expect(
      await closestMatches("FO-BQ-003", "DE", {
        locale: "en",
        from: "PL",
        now: NOW,
      }),
    ).toEqual(first);
  });
});
