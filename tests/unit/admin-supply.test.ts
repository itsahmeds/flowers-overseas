/**
 * Spec 030b §14.2 B, §14.4 (AC-45 to AC-50; TASK-443): the supply picture, pure. Saleability
 * reasons in order, the five flags at their exact boundaries, the matrix rows and columns, the
 * flag filter and counts, the CSV bytes, the query's money-flag field error, and the statement
 * count of the matrix read for 10 and 300 products.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { SUPPLY_CONFIG } from "@/config/finance";
import { mappingMarginRow } from "@/modules/admin/finance";
import {
  buildMatrix,
  mappingLines,
  parseSupplyQuery,
  saleReason,
  supplyCsv,
  type SupplyFacts,
  type SupplyFlag,
  supplyMatrix,
} from "@/modules/admin/supply";
import { marginView } from "@/modules/catalog";

const RATES = {
  base: "EUR" as const,
  asOf: "2026-11-27",
  ratePpm: { PLN: 4_000_000 },
};
const OPTIONS = { money: true, priceSpreadBp: SUPPLY_CONFIG.priceSpreadBp };
const OPS = { ...OPTIONS, money: false };

const partner = (
  id: string,
  status: "active" | "paused" | "demo" | "offboarded" = "active",
) => ({
  id,
  code: `fl-${id}`,
  status,
  cityLabel: "Warszawa",
});
const product = (
  n: number,
  status: "draft" | "active" | "retired" = "active",
  tiers = [{ tierKey: "size_s", sort: 1 }],
) => ({
  id: `00000000-0000-4000-8000-00000000000${String(n)}`,
  sku: `P${String(n)}`,
  name: `Product ${String(n)}`,
  status,
  originPartnerId: null,
  originUpdatedAt: null,
  tiers,
});
const mapping = (
  partnerId: string,
  productN: number,
  payoutMinor: number,
  extra: { canFulfil?: boolean; currency?: string; tierKey?: string } = {},
) => ({
  partnerId,
  productId: product(productN).id,
  tierKey: extra.tierKey ?? "size_s",
  canFulfil: extra.canFulfil ?? true,
  payoutMinor,
  currency: extra.currency ?? "PLN",
});
const price = (productN: number, grossMinor = 10_000) => ({
  productId: product(productN).id,
  tierKey: "size_s",
  iso2: "PL",
  grossMinor,
  currency: "PLN",
  vatRateBp: 0,
});
const covers = (partnerId: string) => ({
  partnerId,
  iso2: "PL",
  areas: 1,
  names: ["Warszawa"],
});

/**
 * Seven products in PL. Florists a, b (active), c (paused), d (demo), e (EUR, active), o
 * (offboarded); every one covers PL.
 *  P1: only c maps it (paused), priced            -> no_active_florist
 *  P2: only a, priced                             -> single_florist
 *  P3: a maps it, no PL price                     -> unpriced
 *  P4: a at 6501 bp, b at 6500 bp, priced         -> payout_share_high on a only
 *  P5: a 10 000, b 12 501 PLN                     -> price_spread on b
 *  P6: a 10 000 PLN, e 3 126 EUR (= 12 504 PLN)   -> price_spread on e, through EUR
 *  P7: retired, priced, a maps it                 -> not a row by default
 */
function sevenProducts(): SupplyFacts {
  return {
    products: [
      product(1),
      product(2),
      product(3, "draft"),
      product(4),
      product(5),
      product(6),
      product(7, "retired"),
    ],
    partners: [
      partner("a"),
      partner("b"),
      partner("c", "paused"),
      partner("d", "demo"),
      partner("e"),
      partner("o", "offboarded"),
    ],
    mappings: [
      mapping("c", 1, 5_000),
      mapping("d", 1, 5_000),
      mapping("a", 2, 5_000),
      mapping("a", 3, 5_000),
      mapping("a", 4, 6_501),
      mapping("b", 4, 6_500),
      mapping("a", 5, 10_000),
      mapping("b", 5, 12_501),
      mapping("a", 6, 10_000),
      mapping("e", 6, 3_126, { currency: "EUR" }),
      mapping("a", 7, 5_000),
    ],
    prices: [
      price(1),
      price(2),
      price(4),
      price(5, 100_000),
      price(6, 100_000),
      price(7),
    ],
    coverage: ["a", "b", "c", "d", "e", "o"].map(covers),
    rates: RATES,
  };
}

const ACTIVE_DRAFT = ["active", "draft"] as const;

function matrix(
  facts: SupplyFacts,
  extra: { flag?: SupplyFlag } = {},
  options = OPTIONS,
) {
  return buildMatrix(
    facts,
    { country: "PL", status: [...ACTIVE_DRAFT], includeDemo: false, ...extra },
    options,
  );
}

const flagsOf = (m: ReturnType<typeof matrix>) =>
  Object.fromEntries(m.rows.map((row) => [row.product.sku, row.flags]));

describe("saleReason (AC-45: the first reason in order)", () => {
  const m = mapping("a", 1, 100);
  it("says demo before anything else", () => {
    expect(
      saleReason(
        partner("d", "demo"),
        { ...m, canFulfil: false },
        false,
        false,
      ),
    ).toBe("demo");
  });
  it("says not active for a paused florist", () => {
    expect(saleReason(partner("c", "paused"), m, true, true)).toBe(
      "not_active",
    );
  });
  it("says cannot make, then no coverage, then no price", () => {
    expect(
      saleReason(partner("a"), { ...m, canFulfil: false }, false, false),
    ).toBe("cannot_make");
    expect(saleReason(partner("a"), m, false, false)).toBe("no_coverage");
    expect(saleReason(partner("a"), m, true, false)).toBe("no_price");
    expect(saleReason(partner("a"), m, true, true)).toBeNull();
  });
});

describe("buildMatrix (AC-47)", () => {
  it("rows are the priced or mapped pairs of active and draft products, retired left out", () => {
    expect(matrix(sevenProducts()).rows.map((row) => row.product.sku)).toEqual([
      "P1",
      "P2",
      "P3",
      "P4",
      "P5",
      "P6",
    ]);
  });

  it("columns are the non-demo, not offboarded florists covering the country", () => {
    expect(matrix(sevenProducts()).columns.map((c) => c.code)).toEqual([
      "fl-a",
      "fl-b",
      "fl-c",
      "fl-e",
    ]);
  });

  it("each row carries exactly its flags", () => {
    expect(flagsOf(matrix(sevenProducts()))).toEqual({
      P1: ["no_active_florist"],
      P2: ["single_florist"],
      P3: ["unpriced"],
      P4: ["payout_share_high"],
      P5: ["price_spread"],
      P6: ["price_spread"],
    });
  });

  it("puts payout_share_high on the 6501 bp cell and not on the 6500 bp one", () => {
    const p4 = matrix(sevenProducts()).rows.find((r) => r.product.sku === "P4");
    expect(p4?.cells.map((c) => [c.partner.code, c.flags])).toEqual([
      ["fl-a", ["payout_share_high"]],
      ["fl-b", []],
    ]);
  });

  it("puts price_spread on 12 501 against 10 000 and not on 12 500", () => {
    const facts = sevenProducts();
    const p5 = matrix(facts).rows.find((r) => r.product.sku === "P5");
    expect(p5?.cells.map((c) => [c.partner.code, c.flags])).toEqual([
      ["fl-a", []],
      ["fl-b", ["price_spread"]],
    ]);
    const at12500 = {
      ...facts,
      mappings: facts.mappings.map((m) =>
        m.partnerId === "b" && m.productId === product(5).id
          ? { ...m, payoutMinor: 12_500 }
          : m,
      ),
    };
    expect(flagsOf(matrix(at12500)).P5).toEqual([]);
  });

  it("compares a PLN and a EUR payout in EUR at the newest ECB rate", () => {
    const facts = sevenProducts();
    // 10 000 PLN at 4.000000 is 2 500 EUR cents; 25 % above is 3 125.
    const at3125 = {
      ...facts,
      mappings: facts.mappings.map((m) =>
        m.partnerId === "e" ? { ...m, payoutMinor: 3_125 } : m,
      ),
    };
    expect(flagsOf(matrix(at3125)).P6).toEqual([]);
    const p6 = matrix(facts).rows.find((r) => r.product.sku === "P6");
    expect(p6?.cells.find((c) => c.partner.code === "fl-e")?.flags).toEqual([
      "price_spread",
    ]);
  });

  it("each flag filter lists exactly its rows and the counts equal them", () => {
    const facts = sevenProducts();
    const all = matrix(facts);
    expect(all.counts).toEqual({
      no_active_florist: 1,
      single_florist: 1,
      unpriced: 1,
      payout_share_high: 1,
      price_spread: 2,
    });
    expect(
      matrix(facts, { flag: "price_spread" }).rows.map((r) => r.product.sku),
    ).toEqual(["P5", "P6"]);
    expect(
      matrix(facts, { flag: "unpriced" }).rows.map((r) => r.product.sku),
    ).toEqual(["P3"]);
    expect(matrix(facts, { flag: "unpriced" }).counts).toEqual(all.counts);
  });

  it("for ops computes no figure and no money flag (AC-48)", () => {
    const ops = matrix(sevenProducts(), {}, OPS);
    expect(flagsOf(ops)).toEqual({
      P1: ["no_active_florist"],
      P2: ["single_florist"],
      P3: ["unpriced"],
      P4: [],
      P5: [],
      P6: [],
    });
    expect(
      ops.rows.flatMap((r) => r.cells).every((c) => c.figures === null),
    ).toBe(true);
    expect(ops.counts.payout_share_high).toBe(0);
  });

  it("shows demo columns only with includeDemo", () => {
    const m = buildMatrix(
      sevenProducts(),
      { country: "PL", status: [...ACTIVE_DRAFT], includeDemo: true },
      OPTIONS,
    );
    expect(m.columns.map((c) => c.code)).toContain("fl-d");
  });
});

describe("mappingLines (AC-45, AC-46)", () => {
  it("gives a mapping the figures of mappingMarginRow and its reason per country", () => {
    const lines = mappingLines(
      sevenProducts(),
      OPTIONS,
      (m) => m.productId === product(1).id,
    );
    expect(
      lines.map((l) => [l.partner.code, l.countries[0]?.cell.reason]),
    ).toEqual([
      ["fl-c", "not_active"],
      ["fl-d", "demo"],
    ]);
    const a4 = mappingLines(
      sevenProducts(),
      OPTIONS,
      (m, p) => p.id === "a" && m.productId === product(4).id,
    );
    expect(a4[0]?.countries[0]?.cell.figures).toMatchObject({
      grossMinor: 10_000,
      netMinor: 10_000,
      payoutMinor: 6_501,
      marginMinor: 3_499,
      payoutShareBp: 6_501,
    });
  });
});

describe("supplyCsv (AC-50)", () => {
  function csv(): string {
    const facts = sevenProducts();
    const named = {
      ...facts,
      products: facts.products.map((p) =>
        p.sku === "P2" ? { ...p, name: '=HYPERLINK("x")' } : p,
      ),
    };
    return supplyCsv(
      mappingLines(named, OPTIONS, () => true),
      "PL",
    );
  }

  it("starts with the configured header exactly, CRLF, no BOM", () => {
    const text = csv();
    expect(text.split("\r\n")[0]).toBe(SUPPLY_CONFIG.csvHeader.join(","));
    expect(text.charCodeAt(0)).not.toBe(0xfeff);
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text.replaceAll("\r\n", "").includes("\n")).toBe(false);
  });

  it("writes a formula-looking product name neutralised and quoted", () => {
    expect(csv()).toContain(
      `P2,"'=HYPERLINK(""x"")",active,size_s,fl-a,active,PL,true,true,,PLN,100.00,0.00,100.00,PLN,50.00,50.00,50.00,50.00,single_florist`,
    );
  });

  it("orders by SKU, size sort, florist code and joins flags with ;", () => {
    const rows = csv()
      .split("\r\n")
      .slice(1, -1)
      .map((line) => line.split(",").slice(0, 5).join(","));
    expect(rows[0]).toBe("P1,Product 1,active,size_s,fl-c");
    expect(rows[1]).toBe("P1,Product 1,active,size_s,fl-d");
    expect(rows.at(-1)).toBe("P7,Product 7,retired,size_s,fl-a");
  });

  it("is byte-identical on a second run", () => {
    expect(csv()).toBe(csv());
  });
});

describe("parseSupplyQuery (AC-48)", () => {
  it("refuses a money flag from a viewer without finance.view as a flag field error", () => {
    expect(parseSupplyQuery({ flag: "price_spread" }, false)).toEqual({
      ok: false,
      field: "flag",
    });
    expect(parseSupplyQuery({ flag: "payout_share_high" }, false)).toEqual({
      ok: false,
      field: "flag",
    });
  });
  it("accepts it with finance.view, and defaults to active and draft", () => {
    expect(
      parseSupplyQuery({ flag: "price_spread", country: "PL" }, true),
    ).toEqual({
      ok: true,
      query: {
        flag: "price_spread",
        country: "PL",
        status: ["active", "draft"],
        includeDemo: false,
      },
    });
  });
});

describe("supplyMatrix statement count (AC-49)", () => {
  function counting(products: number) {
    const calls: string[] = [];
    const execute = (query: unknown) => {
      calls.push(String(query));
      const n = calls.length;
      if (n === 1) return Promise.resolve([{ iso2: "PL", status: "live" }]);
      if (n === 2) {
        return Promise.resolve(
          Array.from({ length: products }, (_, i) => ({
            id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
            sku: `P${String(i)}`,
            status: "active",
            name: null,
            origin: null,
            origin_updated_at: null,
            tiers: [{ tierKey: "size_s", sort: 1 }],
          })),
        );
      }
      return Promise.resolve([]);
    };
    return { db: { execute } as never, calls };
  }

  it("issues the same number of statements, at most 6, for 10 and 300 products", async () => {
    const ten = counting(10);
    const many = counting(300);
    const query = {
      status: ["active", "draft"] as ("active" | "draft")[],
      includeDemo: false,
    };
    await supplyMatrix(ten.db, query, true, "2026-11-28");
    await supplyMatrix(many.db, query, true, "2026-11-28");
    expect(ten.calls.length).toBe(6);
    expect(many.calls.length).toBe(ten.calls.length);
  });
});

describe("AC-58: modules/admin/supply is imported only by src/app/admin, src/jobs and itself", () => {
  const ROOT = join(import.meta.dirname, "../..");
  function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  }

  it("has no other importer", () => {
    const importers = walk(join(ROOT, "src"))
      .filter((file) => /\.(ts|tsx)$/u.test(file))
      .filter((file) =>
        /modules\/admin\/supply/u.test(readFileSync(file, "utf8")),
      )
      .map((file) => relative(ROOT, file))
      .filter(
        (file) =>
          !file.startsWith("src/app/admin/") &&
          !file.startsWith("src/jobs/") &&
          !file.startsWith("src/modules/admin/supply/"),
      );
    expect(importers).toEqual([]);
  });
});

describe("mappingMarginRow (AC-25: spec 012b's marginView with one payout)", () => {
  const price = { grossMinor: 22_900, currency: "PLN", vatRateBp: 800 };

  it("gives exactly marginView's gross, VAT, net, payout, margin and share", () => {
    const view = marginView({
      grossMinor: 22_900,
      currency: "PLN",
      vatRateBp: 800,
      payouts: [{ partnerCode: "fl-a", amountMinor: 12_900, currency: "PLN" }],
      rates: RATES,
    });
    expect(
      mappingMarginRow(
        { partnerCode: "fl-a", payoutMinor: 12_900, currency: "PLN" },
        price,
        RATES,
      ),
    ).toEqual({
      currency: "PLN",
      grossMinor: view.grossMinor,
      vatMinor: view.vatMinor,
      netMinor: view.netMinor,
      payoutMinor: view.highestPayoutMinor,
      marginMinor: view.marginMinor,
      payoutShareBp: view.payoutShareBp,
      rate: null,
      shareHigh: false,
    });
  });

  it("converts a EUR payout at the dated rate and names it", () => {
    const row = mappingMarginRow(
      { partnerCode: "fl-e", payoutMinor: 3_000, currency: "EUR" },
      price,
      RATES,
    );
    expect(row?.payoutMinor).toBe(12_000);
    expect(row?.rate).toEqual({
      from: "EUR",
      to: "PLN",
      asOf: "2026-11-27",
      fromPpm: 1_000_000,
      toPpm: 4_000_000,
    });
  });

  it("is high strictly above 6500 bp of net", () => {
    const net = { grossMinor: 10_000, currency: "PLN", vatRateBp: 0 };
    const at = (payoutMinor: number) =>
      mappingMarginRow(
        { partnerCode: "fl-a", payoutMinor, currency: "PLN" },
        net,
        RATES,
      )?.shareHigh;
    expect(at(6_500)).toBe(false);
    expect(at(6_501)).toBe(true);
  });
});
