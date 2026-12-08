/**
 * Spec 030b §14.2 B (AC-47, AC-48; TASK-443): `/admin/supply` rendered for `admin` and `ops`
 * over the real `supplyMatrix`, with the six statements answered by canned rows. Ops see the same
 * rows and the non-money flags and none of the money strings or money flag texts; a money flag in
 * the URL from ops is a field error and runs no supply query.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderServerMarkup } from "./support/render-server.ts";

const data = vi.hoisted(() => ({
  roles: ["admin"] as string[],
  reads: 0,
  /** The first statement answered: 0 for the matrix (countries first), 1 for one product. */
  from: 0,
}));

vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined }),
}));

vi.mock("@/modules/admin", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/admin")>();
  return {
    ...actual,
    requireAdminPage: () =>
      Promise.resolve({
        userId: "11111111-1111-4111-8111-111111111111",
        displayName: "Founder Test",
        roles: data.roles,
        timeZone: "Europe/Warsaw",
      }),
    adminRequestId: () => Promise.resolve("request-1"),
  };
});

const P1 = "00000000-0000-4000-8000-000000000001";
const P2 = "00000000-0000-4000-8000-000000000002";
const A = "00000000-0000-4000-8000-0000000000aa";
const B = "00000000-0000-4000-8000-0000000000bb";

const partner = (id: string, code: string) => ({
  partner_id: id,
  code,
  partner_status: "active",
  city_label: "Warszawa",
});

/** Countries, products, mappings, coverage, prices, rates: the six statements in order. */
const ROWS: readonly (readonly Record<string, unknown>[])[] = [
  [{ iso2: "PL", status: "live" }],
  [P1, P2].map((id, index) => ({
    id,
    sku: `FO-BQ-00${String(index + 1)}`,
    status: "active",
    name: index === 0 ? "Peony Hour" : "Rose Hour",
    origin: null,
    origin_updated_at: null,
    tiers: [{ tierKey: "size_s", sort: 1 }],
  })),
  [
    { ...partner(A, "pl-waw-01"), product_id: P1, payout_minor: 12345 },
    { ...partner(B, "pl-krk-02"), product_id: P1, payout_minor: 15500 },
    { ...partner(A, "pl-waw-01"), product_id: P2, payout_minor: 6600 },
  ].map((row) => ({
    ...row,
    tier_key: "size_s",
    can_fulfil: true,
    currency: "PLN",
  })),
  [partner(A, "pl-waw-01"), partner(B, "pl-krk-02")].map((row) => ({
    ...row,
    iso2: "PL",
    areas: 1,
    names: ["Warszawa"],
  })),
  [
    { product_id: P1, gross_minor: 20000, vat_rate_bp: 800 },
    { product_id: P2, gross_minor: 10000, vat_rate_bp: 0 },
  ].map((row) => ({ ...row, tier_key: "size_s", iso2: "PL", currency: "PLN" })),
  [{ quote: "PLN", ppm: 4250000, as_of: "2026-11-27" }],
];

vi.mock("@/modules/admin/supply", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/modules/admin/supply")>();
  return {
    ...actual,
    readSupply: (
      _actor: unknown,
      _action: string,
      read: (db: { execute: () => Promise<unknown> }) => Promise<unknown>,
    ) => {
      data.reads += 1;
      let call = data.from;
      return read({
        execute: () => Promise.resolve(ROWS[call++] ?? []),
      });
    },
  };
});

async function render(search: Record<string, string> = {}): Promise<string> {
  const { default: Page } =
    await import("../../src/app/admin/(signed-in)/supply/page.tsx");
  return renderServerMarkup(
    await Page({ searchParams: Promise.resolve(search) }),
  );
}

/** The money strings of the fixture as the page formats them. */
const MONEY = ["123.45", "155.00", "66.00", "200.00", "100.00"];

beforeEach(() => {
  data.reads = 0;
  data.from = 0;
});

describe("/admin/supply (AC-47, AC-48)", () => {
  it("shows admin the florist prices and both money flags", async () => {
    data.roles = ["admin"];
    const html = await render();
    for (const text of ["123.45 PLN", "155.00 PLN", "66.00 PLN"]) {
      expect(html).toContain(text);
    }
    expect(html).toContain("Price spread");
    expect(html).toContain("Share above 65");
    expect(html).toContain("Only one florist");
    expect(html).toContain("/admin/supply/export?country=PL");
  });

  it("shows ops the same rows and non-money flags, and no money string or money flag", async () => {
    data.roles = ["ops"];
    const html = await render();
    expect(html).toContain("Peony Hour");
    expect(html).toContain("Rose Hour");
    expect(html).toContain("Only one florist");
    expect(html).toContain("Makes");
    for (const text of MONEY) expect(html).not.toContain(text);
    expect(html).not.toContain("Price spread");
    expect(html).not.toContain("Share above");
    expect(html).not.toContain("/admin/supply/export");
  });

  it("answers a money flag from ops with a field error and runs no supply query", async () => {
    data.roles = ["ops"];
    const html = await render({ flag: "price_spread" });
    expect(html).toContain("This flag needs finance access.");
    expect(data.reads).toBe(0);
    expect(html).not.toContain("Peony Hour");
  });
});

describe("the Made by tab (AC-45)", () => {
  async function madeBy(roles: string[]): Promise<string> {
    data.roles = roles;
    data.from = 1;
    const { MadeByTab } =
      await import("../../src/app/admin/(signed-in)/catalogue/products/made-by.tsx");
    return renderServerMarkup(
      await MadeByTab({
        productId: P1,
        sku: "FO-BQ-001",
        session: {
          userId: "11111111-1111-4111-8111-111111111111",
          displayName: "Founder Test",
          roles: roles as never,
          timeZone: "Europe/Warsaw",
        },
        includeDemo: false,
      }),
    );
  }

  it("shows admin each florist's price, the shown price and the margin", async () => {
    const html = await madeBy(["admin"]);
    expect(html).toContain("pl-waw-01");
    expect(html).toContain("pl-krk-02");
    expect(html).toContain("123.45 PLN");
    expect(html).toContain("200.00 PLN");
    expect(html).toContain("None (our own design)");
  });

  it("shows content the same rows and none of the money strings", async () => {
    const html = await madeBy(["content"]);
    expect(html).toContain("pl-waw-01");
    expect(html).toContain("pl-krk-02");
    for (const text of MONEY) expect(html).not.toContain(text);
    expect(html).not.toContain("<form action");
  });
});
