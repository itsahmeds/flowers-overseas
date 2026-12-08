/**
 * The saved-recipients LIA gate (spec 018 §14 A-founder-2026-10-22 C.7.3, C.16, §13 Q21;
 * TASK-346, the carry-forward of `/plan-tasks` (b)): `docs/compliance/lia-saved-recipients.md`
 * exists and states whether the founder has signed it, and nothing the repository ships turns
 * `account.recipients` on while it is unsigned: every migration that writes the flag writes it
 * off, and the registry tells whoever toggles it in admin which document must be signed first.
 * The toggle itself is a data flip (CLAUDE.md), so this is the gate the code can hold.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { FEATURE_FLAGS } from "@/config/feature-flags";

const ROOT = resolve(import.meta.dirname, "../..");
const LIA = "docs/compliance/lia-saved-recipients.md";
const MIGRATIONS = resolve(ROOT, "db/migrations");

/** Every `('account.recipients', …, <bool>)` row a forward migration writes, as its last value. */
function seededValues(sql: string): string[] {
  return [
    ...sql.matchAll(/\(\s*'account\.recipients'[^;]*?,\s*(true|false)\s*\)/gu),
  ].map((match) => match[1] ?? "");
}

describe("account.recipients waits for the signed LIA", () => {
  const lia = readFileSync(resolve(ROOT, LIA), "utf8");
  const signed = !/\*\*Status: DRAFT, not signed\.\*\*/u.test(lia);

  it("the LIA exists, names the flag and states its status", () => {
    expect(lia).toMatch(/^# Legitimate interest assessment: saved recipients/u);
    expect(lia).toContain("`account.recipients`");
    expect(lia).toMatch(/\*\*Status: [^*]+\*\*/u);
  });

  it("no forward migration seeds or turns the flag on while the LIA is unsigned", () => {
    const values = readdirSync(MIGRATIONS)
      .filter((name) => name.endsWith(".sql") && !name.endsWith(".down.sql"))
      .flatMap((name) =>
        seededValues(readFileSync(resolve(MIGRATIONS, name), "utf8")),
      );
    const turnsOn = readdirSync(MIGRATIONS)
      .filter((name) => name.endsWith(".sql") && !name.endsWith(".down.sql"))
      .filter((name) =>
        /flag_key\s*=\s*'account\.recipients'[\s\S]*?enabled\s*=\s*true|enabled_default\s*=\s*true[^;]*'account\.recipients'/u.test(
          readFileSync(resolve(MIGRATIONS, name), "utf8"),
        ),
      );
    expect(values).toEqual(["false"]);
    if (!signed) expect(turnsOn).toEqual([]);
  });

  it("the registry points whoever toggles it at the LIA", () => {
    const flag = FEATURE_FLAGS.find(
      (entry) => entry.key === "account.recipients",
    );
    expect(flag?.description).toContain(LIA);
  });
});
