/**
 * T-24: the country editor's commands (spec 012b §2.9, AC-24; TASK-305). Operations are saved
 * only when they pass the seed's own `CountryOperationsSchema`, and a refusal carries that
 * schema's message; a guide switch that breaks spec 007's corridor refinement is refused with the
 * refinement's message; `ops` may edit, `content` may not; a valid save writes one row and calls
 * `invalidate()` once with the country facts set.
 */
import { describe, expect, it } from "vitest";

import { CountryOperationsSchema } from "../../src/config/countries.ts";
import {
  setCorridorFlags,
  updateCountryOperations,
} from "../../src/modules/admin/country-edit.ts";
import type { AdminRunner } from "../../src/modules/admin/users.ts";

const ROW = {
  id: "7d4f8a52-1c1e-4c39-9d1e-0a6f3c2b9e11",
  status: "demo",
  iana_zone: "Europe/Warsaw",
  same_day_cutoff_local: "13:00",
  delivery_days: ["1", "2", "3", "4", "5", "6"],
  sunday_delivery: "none",
  guide_published: true,
};

function harness(row: Record<string, unknown> = ROW) {
  const statements: string[] = [];
  const invalidated: (readonly string[])[] = [];
  const run = ((_context, fn) =>
    fn({
      execute: (query: { queryChunks?: unknown[] }) => {
        statements.push(JSON.stringify(query.queryChunks ?? query));
        return Promise.resolve([row]);
      },
    } as never)) as AdminRunner;
  return {
    statements,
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

const ops = { userId: "u", requestId: "r", roles: ["ops"] as const };
const operations = {
  ianaZone: "Europe/Warsaw",
  sameDayCutoffLocal: "14:00",
  deliveryDays: [1, 2, 3, 4, 5],
  sundayDelivery: "none",
};

function schemaMessage(value: unknown): string {
  const parsed = CountryOperationsSchema.safeParse(value);
  if (parsed.success) throw new Error("fixture parses");
  return parsed.error.issues[0]?.message ?? "";
}

describe("AC-24: country operations through the seed's schema", () => {
  it.each([
    [
      "an unknown IANA zone",
      { ...operations, ianaZone: "Europe/Atlantis" },
      "operations.ianaZone",
    ],
    [
      "a cutoff of 25:00",
      { ...operations, sameDayCutoffLocal: "25:00" },
      "operations.sameDayCutoffLocal",
    ],
    [
      "an empty delivery-day list",
      { ...operations, deliveryDays: [] },
      "operations.deliveryDays",
    ],
    [
      "a delivery day 8",
      { ...operations, deliveryDays: [1, 8] },
      "operations.deliveryDays.1",
    ],
  ])(
    "refuses %s with the schema's message and writes nothing",
    async (_name, value, path) => {
      const h = harness();
      const result = await updateCountryOperations(
        { ...ops, roles: [...ops.roles] },
        { iso2: "PL", operations: value, reason: "new florist hours" },
        h.deps,
      );
      expect(result).toEqual({
        ok: false,
        reason: "invalid",
        issues: [{ path, message: schemaMessage(value) }],
      });
      expect(h.statements).toEqual([]);
      expect(h.invalidated).toEqual([]);
    },
  );

  it("refuses a role without country.edit", async () => {
    const h = harness();
    const result = await updateCountryOperations(
      { userId: "u", roles: ["content"] },
      { iso2: "PL", operations, reason: "x" },
      h.deps,
    );
    expect(result).toEqual({ ok: false, reason: "forbidden" });
    expect(h.statements).toEqual([]);
  });

  it("saves valid operations and invalidates the country facts once", async () => {
    const h = harness();
    const result = await updateCountryOperations(
      { ...ops, roles: [...ops.roles] },
      { iso2: "PL", operations, reason: "new florist hours" },
      h.deps,
    );
    expect(result).toEqual({ ok: true, iso2: "PL", changed: true });
    expect(h.statements).toHaveLength(2);
    expect(h.statements[1]).toContain("UPDATE public.country");
    expect(h.invalidated).toEqual([
      ["catalog:PL", "corridor:PL", "country:PL"],
    ]);
  });
});

describe("AC-24: the guide switch under spec 007's refinement", () => {
  it("refuses unpublishing the guide of a demo country whose corridor page is published", async () => {
    const h = harness({ ...ROW, status: "demo", guide_published: true });
    const result = await setCorridorFlags(
      { ...ops, roles: [...ops.roles] },
      { iso2: "PL", guidePublished: false, reason: "guide withdrawn" },
      h.deps,
    );
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      reason: "invalid",
      issues: [{ path: "corridorPagePublished" }],
    });
    if (!result.ok && result.reason === "invalid") {
      expect(result.issues[0]?.message).toContain(
        "neither `live` nor `guidePublished`",
      );
    }
    expect(h.statements).toHaveLength(1);
    expect(h.invalidated).toEqual([]);
  });

  it("allows it for a live country, writing one row and one invalidation", async () => {
    const h = harness({ ...ROW, status: "live", guide_published: true });
    const result = await setCorridorFlags(
      { ...ops, roles: [...ops.roles] },
      { iso2: "PL", guidePublished: false, reason: "guide withdrawn" },
      h.deps,
    );
    expect(result).toEqual({ ok: true, iso2: "PL", changed: true });
    expect(h.statements[1]).toContain("guide_published");
    expect(h.invalidated).toEqual([
      ["catalog:PL", "corridor:PL", "country:PL"],
    ]);
  });
});
