/**
 * Spec 045's margin signal, the pure half (§2.5, §5.2; AC-17, AC-18 and AC-20's flag half; T-17,
 * T-18, T-20; TASK-405, TASK-406):
 *
 *  - `marginBand` at every boundary AC-17 names, and `marginShareBp` rounding down, at zero and
 *    for a payout above the net;
 *  - `rankSignalsOf` on the margin fixture (PLN prices, VAT 8 %, florists A and B active and
 *    covering Poland, C `demo`, D paused, B paid in EUR): exactly the fixture's `N`, `P`, `S`, `B`;
 *    `P` the highest saleable payout converted as `marginView` converts it (`mappingMarginRow`);
 *    a product mapped only by C and D has band 0; a payout above the net has band 0;
 *  - `rankSignalChanges`: unchanged inputs write nothing; a moved band counts once; a dropped
 *    product is deleted;
 *  - the runner: one `invalidate(['catalog:PL'])` when a band moved, none otherwise; the third
 *    consecutive failure of a country raises `search.rank_signals_failed` once; a success resets;
 *  - `ranking.margin_preference`: registered global and on; a toggle dirties every country's
 *    `catalog` tag exactly once; `rankBandsFor` reads 0 everywhere with no provider or the flag
 *    off, and the stored band otherwise.
 */
import { describe, expect, it, vi } from "vitest";

import { activeCountries } from "../../src/config/countries";
import { FEATURE_FLAGS } from "../../src/config/feature-flags";
import { SEARCH_CONFIG } from "../../src/config/search";
import type { RankSignalsDeps } from "../../src/jobs/rank-signals";
import {
  RANK_SIGNALS_FAILED_ALERT,
  rankSignalChanges,
  rankSignalsRunner,
} from "../../src/jobs/rank-signals";
import { dirtiedTags } from "../../src/lib/flags";
import { mappingMarginRow } from "../../src/modules/admin/finance";
import { type RankSignal, rankSignalsOf } from "../../src/modules/admin/supply";
import type { SupplyFacts } from "../../src/modules/admin/supply";
import {
  listProducts,
  marginBand,
  marginShareBp,
  marginView,
  rankBandsFor,
} from "../../src/modules/catalog";
import { ALERT_REGISTRY } from "../../src/modules/ops";

const T = SEARCH_CONFIG.marginBandThresholdsBp;
const RATES = {
  base: "EUR" as const,
  asOf: "2026-11-27",
  ratePpm: { PLN: 4_250_000 },
};

describe("marginBand and marginShareBp (AC-17)", () => {
  it.each([
    [2_999, 0],
    [3_000, 1],
    [3_499, 1],
    [3_500, 2],
    [4_000, 3],
    [4_500, 4],
    [9_000, 4],
    [-1, 0],
    [-5_000, 0],
  ])("a share of %i bp is band %i", (share, band) => {
    expect(marginBand(share, T)).toBe(band);
  });

  it("is band 0 without a share", () => {
    expect(marginBand(null, T)).toBe(0);
  });

  it("rounds the share down, in integers", () => {
    // M = 8 525 of N = 20 000: 4 262.5 bp, floored.
    expect(marginShareBp(20_000, 11_475)).toBe(4_262);
    expect(marginShareBp(10_000, 0)).toBe(10_000);
    expect(marginShareBp(10_000, 11_000)).toBe(-1_000);
    expect(marginShareBp(0, 100)).toBeNull();
    expect(() => marginShareBp(10_000.5, 1)).toThrow(RangeError);
  });
});

/** The margin fixture, as the supply read hands it over. */
const ID = {
  a: "00000000-0000-4000-8000-00000000000a",
  b: "00000000-0000-4000-8000-00000000000b",
  c: "00000000-0000-4000-8000-00000000000c",
  d: "00000000-0000-4000-8000-00000000000d",
};
const partners = [
  { id: ID.a, code: "fl-a", status: "active", cityLabel: "Warszawa" },
  { id: ID.b, code: "fl-b", status: "active", cityLabel: "Kraków" },
  { id: ID.c, code: "fl-c", status: "demo", cityLabel: "Warszawa" },
  { id: ID.d, code: "fl-d", status: "paused", cityLabel: "Warszawa" },
] as const;
const product = (n: number) => ({
  id: `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`,
  sku: `FO-BQ-90${String(n)}`,
  name: `P${String(n)}`,
  status: "active" as const,
  originPartnerId: null,
  originUpdatedAt: null,
  tiers: [
    { tierKey: "size_s", sort: 0, isDefault: true },
    { tierKey: "size_m", sort: 1, isDefault: false },
  ],
});
const price = (n: number, grossMinor: number) => ({
  productId: product(n).id,
  tierKey: "size_s",
  iso2: "PL",
  grossMinor,
  currency: "PLN",
  vatRateBp: 800,
});
const mapping = (
  partnerId: string,
  n: number,
  payoutMinor: number,
  currency = "PLN",
) => ({
  partnerId,
  productId: product(n).id,
  tierKey: "size_s",
  canFulfil: true,
  payoutMinor,
  currency,
});

function fixture(overrides: Partial<SupplyFacts> = {}): SupplyFacts {
  return {
    products: [1, 2, 3, 4, 5, 6].map(product),
    partners: [...partners],
    mappings: [
      // P1: A 110.00 PLN, B 27.00 EUR (= 114.75 PLN at 4.25): the highest is B's.
      mapping(ID.a, 1, 11_000),
      mapping(ID.b, 1, 2_700, "EUR"),
      // a larger size never counts: the default size is the product's price.
      { ...mapping(ID.a, 1, 99_000), tierKey: "size_m" },
      // P2: A only, 70.00 of a 100.00 net: exactly 30 %.
      mapping(ID.a, 2, 7_000),
      // P3: only C (demo) and D (paused): no saleable florist.
      mapping(ID.c, 3, 1_000),
      mapping(ID.d, 3, 1_000),
      // P4: A pays more than the net: a negative margin.
      mapping(ID.a, 4, 11_000),
      // P5: A at zero.
      mapping(ID.a, 5, 0),
      // P6: priced in no size here: no row.
      mapping(ID.a, 6, 5_000),
    ],
    prices: [
      price(1, 21_600),
      price(2, 10_800),
      price(3, 10_800),
      price(4, 10_800),
      price(5, 10_800),
    ],
    coverage: [ID.a, ID.b, ID.c, ID.d].map((partnerId) => ({
      partnerId,
      iso2: "PL",
      areas: 1,
      names: ["Warszawa"],
    })),
    rates: RATES,
    ...overrides,
  };
}

const figures = (signals: readonly RankSignal[]) =>
  signals.map(({ sku, netMinor, payoutMinor, shareBp, band }) => ({
    sku,
    netMinor,
    payoutMinor,
    shareBp,
    band,
  }));

describe("rankSignalsOf on the margin fixture (AC-17)", () => {
  const signals = rankSignalsOf(fixture(), "PL");

  it("gives exactly the fixture's N, P, S and B, one row per priced product", () => {
    expect(figures(signals)).toEqual([
      {
        sku: "FO-BQ-901",
        netMinor: 20_000,
        payoutMinor: 11_475,
        shareBp: 4_262,
        band: 3,
      },
      {
        sku: "FO-BQ-902",
        netMinor: 10_000,
        payoutMinor: 7_000,
        shareBp: 3_000,
        band: 1,
      },
      {
        sku: "FO-BQ-903",
        netMinor: 10_000,
        payoutMinor: null,
        shareBp: null,
        band: 0,
      },
      {
        sku: "FO-BQ-904",
        netMinor: 10_000,
        payoutMinor: 11_000,
        shareBp: -1_000,
        band: 0,
      },
      {
        sku: "FO-BQ-905",
        netMinor: 10_000,
        payoutMinor: 0,
        shareBp: 10_000,
        band: 4,
      },
    ]);
  });

  it("takes the highest saleable payout as marginView does, B's converted by mappingMarginRow", () => {
    const view = marginView({
      grossMinor: 21_600,
      currency: "PLN",
      vatRateBp: 800,
      payouts: [
        { partnerCode: "fl-a", amountMinor: 11_000, currency: "PLN" },
        { partnerCode: "fl-b", amountMinor: 2_700, currency: "EUR" },
      ],
      rates: RATES,
    });
    expect(signals[0]?.netMinor).toBe(view.netMinor);
    expect(signals[0]?.payoutMinor).toBe(view.highestPayoutMinor);
    expect(
      mappingMarginRow(
        { partnerCode: "fl-b", payoutMinor: 2_700, currency: "EUR" },
        { grossMinor: 21_600, currency: "PLN", vatRateBp: 800 },
        RATES,
      )?.payoutMinor,
    ).toBe(11_475);
  });

  it("ignores demo and paused florists: C and D alone give band 0, and never lift P1", () => {
    const cheapDemo = fixture({
      mappings: [
        ...fixture().mappings,
        mapping(ID.c, 1, 99_000),
        mapping(ID.d, 1, 99_000),
      ],
    });
    expect(figures(rankSignalsOf(cheapDemo, "PL"))[0]).toEqual(
      figures(signals)[0],
    );
  });

  it("reads band 0 when a saleable payout has no rate (the highest cannot be known)", () => {
    const noRate = rankSignalsOf(
      fixture({ rates: { ...RATES, ratePpm: {} } }),
      "PL",
    );
    expect(noRate[0]?.payoutMinor).toBeNull();
    expect(noRate[0]?.band).toBe(0);
  });

  it("hashes the inputs: same facts, same hash; a moved price, a new hash", () => {
    const again = rankSignalsOf(fixture(), "PL");
    expect(again.map((s) => s.inputsHash)).toEqual(
      signals.map((s) => s.inputsHash),
    );
    expect(signals[0]?.inputsHash).toMatch(/^[0-9a-f]{64}$/u);
    const moved = rankSignalsOf(
      fixture({ prices: [price(1, 21_700), ...fixture().prices.slice(1)] }),
      "PL",
    );
    expect(moved[0]?.inputsHash).not.toBe(signals[0]?.inputsHash);
    expect(moved[1]?.inputsHash).toBe(signals[1]?.inputsHash);
  });

  it("writes no money and no florist into a signal beyond the integers above", () => {
    expect(Object.keys(signals[0] ?? {}).sort()).toEqual([
      "band",
      "inputsHash",
      "iso2",
      "netMinor",
      "payoutMinor",
      "productId",
      "shareBp",
      "sku",
    ]);
  });
});

const signal = (
  id: string,
  band: 0 | 1 | 2 | 3 | 4,
  hash: string,
): RankSignal => ({
  productId: id,
  sku: id,
  iso2: "PL",
  netMinor: 1,
  payoutMinor: 1,
  shareBp: 0,
  band,
  inputsHash: hash,
});

describe("rankSignalChanges (AC-18)", () => {
  const stored = new Map([
    ["p1", { band: 3, hash: "h1" }],
    ["p2", { band: 0, hash: "h2" }],
  ]);

  it("writes nothing and moves nothing on unchanged inputs", () => {
    expect(
      rankSignalChanges([signal("p1", 3, "h1"), signal("p2", 0, "h2")], stored),
    ).toEqual({ upserts: [], deletes: [], bandsChanged: 0 });
  });

  it("writes a row whose hash moved and counts it only when its band moved", () => {
    const changes = rankSignalChanges(
      [signal("p1", 3, "h1b"), signal("p2", 2, "h2b")],
      stored,
    );
    expect(changes.upserts.map((s) => s.productId)).toEqual(["p1", "p2"]);
    expect(changes.bandsChanged).toBe(1);
  });

  it("counts a new row at band 0 as no move (an absent row reads 0), and a deleted band 3 as one", () => {
    const changes = rankSignalChanges(
      [signal("p2", 0, "h2"), signal("p3", 0, "h3")],
      stored,
    );
    expect(changes.upserts.map((s) => s.productId)).toEqual(["p3"]);
    expect(changes.deletes).toEqual(["p1"]);
    expect(changes.bandsChanged).toBe(1);
  });
});

describe("the runner: one invalidate per changed country, the failure alert (AC-18, §11)", () => {
  function deps(overrides: Partial<RankSignalsDeps> = {}) {
    const invalidate = vi.fn(async () => undefined);
    const raise = vi.fn(async () => undefined);
    const log = { info: vi.fn(), error: vi.fn() };
    const all: RankSignalsDeps = {
      transaction: async () => {
        throw new Error("no database");
      },
      invalidate,
      raise,
      log: log as never,
      now: () => new Date("2026-12-02T10:00:00Z"),
      ...overrides,
    };
    return { all, invalidate, raise, log };
  }

  it("raises search.rank_signals_failed on the third consecutive failure of a country, once", async () => {
    const { all, raise, invalidate, log } = deps();
    const runner = rankSignalsRunner(all);
    for (let i = 0; i < 5; i += 1) {
      await expect(runner.run(["PL"])).rejects.toThrow(
        "1 country run(s) failed",
      );
    }
    expect(raise).toHaveBeenCalledTimes(1);
    expect(raise).toHaveBeenCalledWith(RANK_SIGNALS_FAILED_ALERT, {
      subKey: "pl",
      context: { country: "PL", failed: 3 },
    });
    expect(invalidate).not.toHaveBeenCalled();
    expect(JSON.stringify(log.error.mock.calls)).not.toMatch(
      /Minor|share|band/u,
    );
    expect(ALERT_REGISTRY[RANK_SIGNALS_FAILED_ALERT].runbook).toContain(
      "search.md#search-rank-signals-failed",
    );
  });

  it("counts per country and resets on success", async () => {
    let fail = true;
    const { all, raise } = deps({
      transaction: (async () => {
        if (fail) throw new Error("down");
        return { iso2: "PL", products: 0, rowsWritten: 0, bandsChanged: 0 };
      }) as RankSignalsDeps["transaction"],
    });
    const runner = rankSignalsRunner(all);
    await expect(runner.run(["PL"])).rejects.toThrow();
    await expect(runner.run(["PL"])).rejects.toThrow();
    fail = false;
    await runner.run(["PL"]);
    fail = true;
    await expect(runner.run(["PL"])).rejects.toThrow();
    await expect(runner.run(["PL"])).rejects.toThrow();
    expect(raise).not.toHaveBeenCalled();
  });

  it("invalidates catalog:{iso2} exactly once when a band moved, never when none did, and logs counts only", async () => {
    const results = [
      { iso2: "PL", products: 5, rowsWritten: 2, bandsChanged: 2 },
      { iso2: "DE", products: 5, rowsWritten: 1, bandsChanged: 0 },
    ];
    const { all, invalidate, log } = deps({
      transaction: (async () =>
        results.shift()) as RankSignalsDeps["transaction"],
    });
    await rankSignalsRunner(all).run(["PL", "DE"]);
    expect(invalidate.mock.calls).toEqual([[["catalog:PL"]]]);
    expect(log.info.mock.calls.map((call) => call[0])).toEqual([
      expect.objectContaining({
        event: "search.rank_signals",
        country: "PL",
        bands_changed: 2,
      }),
      expect.objectContaining({
        event: "search.rank_signals",
        country: "DE",
        bands_changed: 0,
      }),
    ]);
  });
});

describe("ranking.margin_preference (AC-20 flag half, §5.2)", () => {
  it("is registered global, standard risk, dirtying every destination's catalogue", () => {
    expect(
      FEATURE_FLAGS.find((flag) => flag.key === "ranking.margin_preference"),
    ).toEqual(
      expect.objectContaining({
        scopeKinds: ["global"],
        dirties: ["catalog_all"],
      }),
    );
  });

  it("a toggle invalidates every catalog:{iso2} exactly once", () => {
    const tags = dirtiedTags("ranking.margin_preference");
    const expected = activeCountries().map(
      (country) => `catalog:${country.iso2}`,
    );
    expect(tags).toEqual(expected);
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags.length).toBeGreaterThan(1);
  });

  it("rankBandsFor: every band 0 with no provider (the repository's catalogue), today's order", async () => {
    const products = await listProducts({ countryIso: "PL" });
    const bands = await rankBandsFor("PL", undefined);
    expect([...bands.values()].every((band) => band === 0)).toBe(true);
    expect([...bands.keys()]).toEqual(products.map((p) => p.sku));
  });

  it("rankBandsFor: the stored band of the destination, 0 where none is stored", async () => {
    const products = await listProducts({ countryIso: "PL" });
    const [first, second] = products;
    const provider = {
      preferenceOn: async () => true,
      rankBands: async () => [
        { sku: first?.sku ?? "", countryIso2: "PL", band: 4 as const },
        { sku: second?.sku ?? "", countryIso2: "DE", band: 3 as const },
      ],
    };
    const bands = await rankBandsFor("PL", provider);
    expect(bands.get(first?.sku ?? "")).toBe(4);
    expect(bands.get(second?.sku ?? "")).toBe(0);
  });
});
