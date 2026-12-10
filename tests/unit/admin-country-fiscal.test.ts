/**
 * TASK-594 (spec 012b §2.9, AC-24; finding ADM-3): a VAT rate or supply model set at go-live can be
 * corrected in admin, and both country forms take the VAT rate as a percentage.
 *
 *  - `vatPercentToBp` / `bpToPercentInput`: the typed percentage as integer basis points, on the
 *    digits (no float), and back; every rate from 0 to 10 000 basis points survives the round trip.
 *  - `checkFiscalDraft`: only the values given and different from the stored ones; a percentage
 *    that does not read, or an unknown model, refuses that field.
 *  - `correctFiscalFields`: `country.status` and a reason; one `UPDATE public.country` of the
 *    changed columns only (never `order_line`, so placed orders keep their rate); a zero rate is a
 *    value; the same values write and invalidate nothing.
 */
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  bpToPercentInput,
  checkFiscalDraft,
  postedFiscalInput,
  vatPercentToBp,
} from "../../src/app/admin/(signed-in)/countries/[iso2]/fiscal.ts";
import {
  COUNTRY_ACTIONS,
  correctFiscalFields,
} from "../../src/modules/admin/countries.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";

describe("the VAT rate in percent, as basis points", () => {
  it.each([
    ["23", 2300],
    ["8.5", 850],
    ["8,5", 850],
    ["7.75", 775],
    ["0.05", 5],
    ["0", 0],
    ["100", 10_000],
    [" 21 ", 2100],
  ])("%s percent is %i basis points", (typed, bp) => {
    expect(vatPercentToBp(typed)).toBe(bp);
  });

  it.each([
    "",
    "230",
    "100.01",
    "23.456",
    "-1",
    "23%",
    "abc",
    "1e3",
    "8.",
    ".5",
  ])("%j is refused", (typed) => {
    expect(vatPercentToBp(typed)).toBeUndefined();
  });

  it.each([
    [2300, "23"],
    [850, "8.5"],
    [775, "7.75"],
    [5, "0.05"],
    [0, "0"],
    [10_000, "100"],
  ])("%i basis points show as %s", (bp, text) => {
    expect(bpToPercentInput(bp)).toBe(text);
  });

  it("every rate from 0 to 10 000 basis points survives the round trip", () => {
    const lost = Array.from({ length: 10_001 }, (_, bp) => bp).filter(
      (bp) => vatPercentToBp(bpToPercentInput(bp)) !== bp,
    );
    expect(lost).toEqual([]);
  });
});

describe("the draft against the stored values", () => {
  const stored = { vatRateBp: 230, supplyModel: "principal" };

  it("a corrected rate alone", () => {
    expect(
      checkFiscalDraft({ vatPercent: "23", supplyModel: "principal" }, stored),
    ).toEqual({ ok: true, change: { vatRateBp: 2300 } });
  });

  it("a zero rate is a value, not a missing one", () => {
    expect(
      checkFiscalDraft({ vatPercent: "0", supplyModel: undefined }, stored),
    ).toEqual({ ok: true, change: { vatRateBp: 0 } });
  });

  it("the stored values again change nothing; an empty input leaves its value", () => {
    expect(
      checkFiscalDraft({ vatPercent: "2.3", supplyModel: "principal" }, stored),
    ).toEqual({ ok: true, change: {} });
    expect(
      checkFiscalDraft({ vatPercent: "", supplyModel: "agent" }, stored),
    ).toEqual({ ok: true, change: { supplyModel: "agent" } });
  });

  it("an unreadable rate and an unknown model are refused by name", () => {
    expect(
      checkFiscalDraft({ vatPercent: "2300", supplyModel: "seller" }, stored),
    ).toEqual({ ok: false, fields: ["vatRateBp", "supplyModel"] });
  });

  it("a post's basis points are a number only when they spell a whole one", () => {
    const form = new FormData();
    form.set("vatRateBp", "2300");
    form.set("supplyModel", "");
    expect(postedFiscalInput(form)).toEqual({ vatRateBp: 2300 });
    form.set("vatRateBp", "850.5");
    expect(postedFiscalInput(form)).toEqual({ vatRateBp: "850.5" });
  });
});

const ROW = {
  id: "7d4f8a52-1c1e-4c39-9d1e-0a6f3c2b9e11",
  iso2: "PL",
  status: "live",
  vat_rate_bp: 230,
  supply_model: "principal",
  iana_zone: "Europe/Warsaw",
  same_day_cutoff_local: "14:00",
  delivery_days: ["1", "2", "3", "4", "5", "6"],
  sunday_delivery: "none",
  guide_published: true,
  first_live_at: "2026-10-01T08:00:00Z",
  sort_weight: 0,
  real_florists: 1,
  priced_products: 90,
  saleable_products: 6,
};

const dialect = new PgDialect();

function harness(row: Record<string, unknown> = ROW) {
  const statements: { sql: string; params: unknown[] }[] = [];
  const contexts: { action: string; reason?: string }[] = [];
  const invalidated: (readonly string[])[] = [];
  const run = ((context, fn) => {
    contexts.push(context as { action: string; reason?: string });
    return fn({
      execute: (query: SQL) => {
        const { sql, params } = dialect.sqlToQuery(query);
        statements.push({ sql, params });
        return Promise.resolve([row]);
      },
    } as never);
  }) as AdminRunner;
  return {
    statements,
    contexts,
    invalidated,
    deps: {
      run,
      invalidate: (tags: readonly string[]) => {
        invalidated.push(tags);
        return Promise.resolve();
      },
    },
  };
}

const admin = { userId: "u", requestId: "r", roles: ["admin" as const] };

describe("correctFiscalFields (AC-24)", () => {
  it("corrects a rate typed as 2.3 % to 23 %: one UPDATE of vat_rate_bp only, audited, one invalidation", async () => {
    const h = harness();
    const result = await correctFiscalFields(
      admin,
      {
        iso2: "PL",
        vatRateBp: 2300,
        reason: "Typo at go-live; accountant 2026-12-10",
      },
      h.deps,
    );
    expect(result).toEqual({ ok: true, iso2: "PL", changed: true });
    expect(h.contexts).toEqual([
      expect.objectContaining({
        action: COUNTRY_ACTIONS.fiscalCorrect,
        reason: "Typo at go-live; accountant 2026-12-10",
      }),
    ]);
    expect(COUNTRY_ACTIONS.fiscalCorrect).toBe("country.fiscal.corrected");
    expect(h.statements).toHaveLength(2);
    expect(h.statements[1]).toEqual({
      sql: "UPDATE public.country SET vat_rate_bp = $1 WHERE id = $2",
      params: [2300, ROW.id],
    });
    expect(h.invalidated).toEqual([
      ["catalog:PL", "corridor:PL", "country:PL"],
    ]);
  });

  it("placed orders keep their rate: no statement names order_line", async () => {
    const h = harness();
    await correctFiscalFields(
      admin,
      {
        iso2: "PL",
        vatRateBp: 2300,
        supplyModel: "agent",
        reason: "Accountant",
      },
      h.deps,
    );
    expect(h.statements.some((s) => s.sql.includes("order_line"))).toBe(false);
    expect(h.statements[1]).toEqual({
      sql: "UPDATE public.country SET vat_rate_bp = $1, supply_model = $2 WHERE id = $3",
      params: [2300, "agent", ROW.id],
    });
  });

  it("a zero rate is written, not skipped", async () => {
    const h = harness();
    const result = await correctFiscalFields(
      admin,
      { iso2: "PL", vatRateBp: 0, reason: "Zero-rated" },
      h.deps,
    );
    expect(result).toEqual({ ok: true, iso2: "PL", changed: true });
    expect(h.statements[1]?.params).toEqual([0, ROW.id]);
  });

  it("the stored values again: nothing written, nothing invalidated", async () => {
    const h = harness();
    const result = await correctFiscalFields(
      admin,
      { iso2: "PL", vatRateBp: 230, supplyModel: "principal", reason: "Check" },
      h.deps,
    );
    expect(result).toEqual({ ok: true, iso2: "PL", changed: false });
    expect(h.statements).toHaveLength(1);
    expect(h.invalidated).toEqual([]);
  });

  it("only the supply model differs: only it is written", async () => {
    const h = harness();
    await correctFiscalFields(
      admin,
      {
        iso2: "PL",
        vatRateBp: 230,
        supplyModel: "agent",
        reason: "Accountant",
      },
      h.deps,
    );
    expect(h.statements[1]).toEqual({
      sql: "UPDATE public.country SET supply_model = $1 WHERE id = $2",
      params: ["agent", ROW.id],
    });
  });

  it("refuses ops before any transaction", async () => {
    const h = harness();
    const result = await correctFiscalFields(
      { userId: "u", roles: ["ops"] },
      { iso2: "PL", vatRateBp: 2300, reason: "x" },
      h.deps,
    );
    expect(result).toEqual({ ok: false, reason: "forbidden" });
    expect(h.contexts).toEqual([]);
  });

  it.each([
    ["an empty reason", { vatRateBp: 2300, reason: "  " }, ["reason"]],
    ["850.5 basis points", { vatRateBp: 850.5, reason: "x" }, ["vatRateBp"]],
    ["10 001 basis points", { vatRateBp: 10_001, reason: "x" }, ["vatRateBp"]],
    ["-1 basis points", { vatRateBp: -1, reason: "x" }, ["vatRateBp"]],
    [
      "the model seller",
      { supplyModel: "seller", reason: "x" },
      ["supplyModel"],
    ],
  ])("refuses %s and writes nothing", async (_name, input, fields) => {
    const h = harness();
    const result = await correctFiscalFields(
      admin,
      { iso2: "PL", ...input },
      h.deps,
    );
    expect(result).toEqual({ ok: false, reason: "invalid", fields });
    expect(h.contexts).toEqual([]);
    expect(h.invalidated).toEqual([]);
  });

  it("an unknown country: nothing written", async () => {
    const h = harness();
    h.deps.run = ((_context, fn) =>
      fn({ execute: () => Promise.resolve([]) } as never)) as AdminRunner;
    const result = await correctFiscalFields(
      admin,
      { iso2: "ZZ", vatRateBp: 2300, reason: "x" },
      h.deps,
    );
    expect(result).toEqual({ ok: false, reason: "notFound" });
    expect(h.invalidated).toEqual([]);
  });
});
