/**
 * Coverage and go-live without a database (spec 004 §14 A-founder-2026-10-24a item 12, AC-113,
 * AC-86's admin clause; T-119 and T-92's admin part, unit halves; TASK-396).
 *
 *  - the cell warning: under `CORE_MIN_FLORISTS` on a core cell, "hidden" at 0 in a shop country;
 *  - the matrix: core rows by rank then the rest by name, shop countries then florist countries,
 *    each cell the count it was given, the waitlist counts per country;
 *  - the four views of the "Show" filter;
 *  - the preflight's "Core range in {country}" verdict and the override's audit clause;
 *  - the core list's size rule and the form's number field;
 *  - `/admin/coverage` rendered: 403 without `catalogue.read`, the warnings and counts with it.
 *    The page's nav entry shows for exactly the roles that hold the permission.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  type CoverageFacts,
  type CoverageMatrix,
  cellKey,
  cellWarning,
  coreFloristsIn,
  coreProductsOf,
  coverageMatrix,
  coverageViewOf,
} from "../../src/modules/admin/coverage.ts";
import {
  coreSizeAfter,
  orderNumberOf,
} from "../../src/modules/admin/commerce-order.ts";
import { adminNavFor } from "../../src/modules/admin/nav.ts";
import {
  coreRangeOverride,
  coreRangeVerdict,
  evaluatePreflight,
} from "../../src/modules/geo/go-live.ts";
import { renderServerMarkup } from "./support/render-server.ts";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

type Role = "admin" | "ops" | "finance" | "content";

const data = vi.hoisted(() => ({
  roles: ["admin"] as Role[],
  matrix: undefined as unknown,
  reads: 0,
  commands: 0,
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  const session = () =>
    Promise.resolve({
      userId: "11111111-1111-4111-8111-111111111111",
      displayName: "Founder Test",
      roles: data.roles,
      timeZone: "Europe/Tallinn",
    });
  return {
    ...actual,
    requireAdminPage: (
      permission?: Parameters<typeof actual.requireAdminPage>[0],
    ) => actual.requireAdminPage(permission, { session }),
    requirePermission: (
      permission: Parameters<typeof actual.requirePermission>[0],
    ) => actual.requirePermission(permission, { session }),
    setCoreRank: () => {
      data.commands += 1;
      return Promise.resolve({ ok: false, reason: "invalid" });
    },
    setCountrySortWeight: () => {
      data.commands += 1;
      return Promise.resolve({ ok: false, reason: "invalid" });
    },
    defaultCommerceOrderDeps: () => Promise.resolve({}),
    adminRequestId: () => Promise.resolve("request-1"),
    catalogueBackupWarning: () => Promise.resolve(undefined),
    coverageView: () => {
      data.reads += 1;
      return Promise.resolve(data.matrix);
    },
  };
});

const { default: CoveragePage } =
  await import("../../src/app/admin/(signed-in)/coverage/page.tsx");
const actions =
  await import("../../src/app/admin/(signed-in)/coverage/actions.ts");

/** Two shop countries (PL, DE), one florist country outside the shop set (CZ), three products. */
const FACTS: CoverageFacts = {
  products: [
    { sku: "FO-BQ-010", name: "Zinnia", coreRank: null },
    { sku: "FO-BQ-002", name: "Second", coreRank: 2 },
    { sku: "FO-BQ-001", name: "First", coreRank: 1 },
    { sku: "FO-BQ-011", name: "Aster", coreRank: null },
  ],
  shopCountries: ["PL", "DE"],
  floristsByCountry: new Map([
    ["PL", 3],
    ["CZ", 1],
  ]),
  cellFlorists: new Map([
    [cellKey("FO-BQ-001", "PL"), 2],
    [cellKey("FO-BQ-001", "DE"), 1],
    [cellKey("FO-BQ-002", "PL"), 1],
    [cellKey("FO-BQ-010", "CZ"), 1],
  ]),
  shownBeforeChoice: new Set(["FO-BQ-001"]),
  waitlist: new Map([
    ["DE", 4],
    ["FR", 2],
  ]),
};

describe("the cell warning (AC-113)", () => {
  it("warns a core cell with one florist, in a shop country or not", () => {
    expect(cellWarning(1, true, true)).toBe("underMin");
    expect(cellWarning(1, true, false)).toBe("underMin");
  });

  it("says a core product at 0 in a shop country is hidden, and only there", () => {
    expect(cellWarning(0, true, true)).toBe("hidden");
    expect(cellWarning(0, true, false)).toBe("underMin");
  });

  it("does not warn at CORE_MIN_FLORISTS, nor on a product outside the core range", () => {
    expect(cellWarning(2, true, true)).toBe("none");
    expect(cellWarning(0, false, true)).toBe("none");
  });
});

describe("the matrix (AC-113, AC-86's admin clause)", () => {
  const matrix = coverageMatrix(FACTS);

  it("lists the core range in rank order, then every other product by name", () => {
    expect(matrix.rows.map((row) => row.sku)).toEqual([
      "FO-BQ-001",
      "FO-BQ-002",
      "FO-BQ-011",
      "FO-BQ-010",
    ]);
  });

  it("puts the shop countries first in the shop's order, then the other florist countries", () => {
    expect(matrix.columns.map((column) => column.iso2)).toEqual([
      "PL",
      "DE",
      "CZ",
    ]);
    expect(matrix.columns.map((column) => column.florists)).toEqual([3, 0, 1]);
  });

  it("fills each cell with its count and its warning", () => {
    const second = matrix.rows.find((row) => row.sku === "FO-BQ-002");
    expect(second?.cells).toEqual([
      { iso2: "PL", florists: 1, warning: "underMin" },
      { iso2: "DE", florists: 0, warning: "hidden" },
      { iso2: "CZ", florists: 0, warning: "underMin" },
    ]);
    expect(second?.countriesWithout).toBe(2);
  });

  it("marks which core products the country-less pages show, from coreRange()", () => {
    expect(
      matrix.rows.map((row) => [row.sku, row.shownBeforeChoice] as const),
    ).toEqual([
      ["FO-BQ-001", true],
      ["FO-BQ-002", false],
      ["FO-BQ-011", false],
      ["FO-BQ-010", false],
    ]);
  });

  it("carries the confirmed waitlist counts per column, and the rest beside it", () => {
    expect(matrix.columns.map((column) => column.waitlist)).toEqual([0, 4, 0]);
    expect(matrix.waitlistElsewhere).toEqual([{ iso2: "FR", count: 2 }]);
  });
});

describe("the Show filter", () => {
  const matrix = coverageMatrix(FACTS);

  it("core only", () => {
    expect(coverageViewOf(matrix, "core").rows.map((row) => row.sku)).toEqual([
      "FO-BQ-001",
      "FO-BQ-002",
    ]);
  });

  it("core except one country: the core rows missing in exactly one column", () => {
    expect(
      coverageViewOf(matrix, "coreMissingOne").rows.map((row) => row.sku),
    ).toEqual(["FO-BQ-001"]);
  });

  it("countries with fewer than 2 florists: those columns and their cells only", () => {
    const thin = coverageViewOf(matrix, "thinCountries");
    expect(thin.columns.map((column) => column.iso2)).toEqual(["DE", "CZ"]);
    expect(thin.rows[0]?.cells.map((cell) => cell.iso2)).toEqual(["DE", "CZ"]);
  });
});

describe("Core range in {country} (AC-113)", () => {
  const core = coreProductsOf(FACTS.products);

  it("reads the core products in rank order with their count in the country, 0 where none", () => {
    expect(coreFloristsIn(core, FACTS.cellFlorists, "DE")).toEqual([
      { sku: "FO-BQ-001", name: "First", florists: 1 },
      { sku: "FO-BQ-002", name: "Second", florists: 0 },
    ]);
  });

  const entry = (florists: number) => ({
    sku: "FO-BQ-001",
    name: "",
    florists,
  });

  it("fails with any 0, warns with any 1, passes otherwise", () => {
    expect(coreRangeVerdict([entry(0), entry(5)])).toBe("fail");
    expect(coreRangeVerdict([entry(1), entry(5)])).toBe("warn");
    expect(coreRangeVerdict([entry(2), entry(5)])).toBe("pass");
  });

  it("is an item of the preflight, not a reason: a failing core range leaves the reasons empty", () => {
    const result = evaluatePreflight({
      iso2: "PL",
      operationsComplete: true,
      vatRateBp: 800,
      supplyModel: "principal",
      realFlorists: 1,
      saleableProducts: 6,
      productFloor: 6,
      corridorReviewed: true,
      sanctioned: false,
      coreFlorists: [entry(0)],
    });
    expect(result.reasons).toEqual([]);
    expect(result.coreRange.verdict).toBe("fail");
  });

  it("writes the override clause for the audit reason only on a failure, naming the SKUs at 0", () => {
    const products = [
      { sku: "FO-BQ-001", name: "First", florists: 0 },
      { sku: "FO-BQ-002", name: "Second", florists: 1 },
    ];
    expect(coreRangeOverride({ verdict: "fail", products })).toBe(
      "core range override: no florist for FO-BQ-001",
    );
    expect(
      coreRangeOverride({ verdict: "warn", products: [products[1]!] }),
    ).toBeUndefined();
  });
});

describe("the core list's size and the number field", () => {
  const ranked = [
    { sku: "FO-BQ-001", coreRank: 1 },
    { sku: "FO-BQ-002", coreRank: 2 },
    { sku: "FO-BQ-003", coreRank: null },
  ];

  it("counts the list after the save: adding, moving and removing", () => {
    expect(coreSizeAfter(ranked, "FO-BQ-003", 3)).toBe(3);
    expect(coreSizeAfter(ranked, "FO-BQ-001", 5)).toBe(2);
    expect(coreSizeAfter(ranked, "FO-BQ-001", null)).toBe(1);
  });

  it("reads empty as null, a whole number as that number, anything else as text", () => {
    expect(orderNumberOf("")).toBeNull();
    expect(orderNumberOf(" 7 ")).toBe(7);
    expect(orderNumberOf("-3")).toBe(-3);
    expect(orderNumberOf("2.5")).toBe("2.5");
  });
});

describe("the nav entry follows catalogue.read", () => {
  it.each([
    ["admin", true],
    ["ops", true],
    ["content", true],
    ["finance", false],
  ] as const)("%s sees Coverage: %s", (role, shown) => {
    expect(adminNavFor([role]).some((item) => item.key === "coverage")).toBe(
      shown,
    );
  });
});

describe("/admin/coverage rendered", () => {
  beforeEach(() => {
    data.roles = ["admin"];
    data.reads = 0;
    data.matrix = coverageMatrix(FACTS);
  });

  async function render(show?: string): Promise<string> {
    return renderServerMarkup(
      await CoveragePage({
        searchParams: Promise.resolve(show === undefined ? {} : { show }),
      }),
    );
  }

  it("answers 403 to a role without catalogue.read, before any read", async () => {
    data.roles = ["finance"];
    await expect(render()).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;403",
    });
    expect(data.reads).toBe(0);
  });

  it("shows the warning text on a one-florist core cell and the hidden note at 0 in a shop country", async () => {
    const html = await render();
    expect(html).toContain("under 2");
    expect(html).toContain("hidden before a choice");
    expect(html).toContain("2 countries without");
  });

  it("shows the confirmed waitlist counts and no address", async () => {
    const html = await render();
    expect(html).toContain("Waitlist, confirmed");
    expect(html).toContain("France: 2");
    expect(html).not.toMatch(/@/u);
  });

  it("marks the current view in the Show filter", async () => {
    const html = await render("core");
    expect(html).toMatch(/aria-current="page"[^>]*>Core only/u);
  });

  it("says so when no product is active", async () => {
    data.matrix = {
      columns: [],
      rows: [],
      waitlistElsewhere: [],
    } satisfies CoverageMatrix;
    expect(await render()).toContain("No active product to show.");
  });
});

describe("the two order actions need catalogue.edit before any command", () => {
  it.each([
    ["setCoreRankAction", "ops"],
    ["setCoreRankAction", "finance"],
    ["setSortWeightAction", "ops"],
    ["setSortWeightAction", "finance"],
  ] as const)("%s answers 403 to %s", async (name, role) => {
    data.roles = [role];
    data.commands = 0;
    const form = new FormData();
    form.set("sku", "FO-BQ-001");
    form.set("iso2", "PL");
    await expect(actions[name](form)).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;403",
    });
    expect(data.commands).toBe(0);
  });

  it("runs the command for content, which holds catalogue.edit", async () => {
    data.roles = ["content"];
    data.commands = 0;
    const form = new FormData();
    form.set("sku", "FO-BQ-001");
    form.set("coreRank", "3");
    await expect(actions.setCoreRankAction(form)).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT") as unknown,
    });
    expect(data.commands).toBe(1);
  });
});
