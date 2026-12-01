/**
 * T-47's source scan (spec 012b AC-45, advisor F2; TASK-320): the bulk upload's code, its pure
 * half in `src/modules/catalog/import` and its Apply in `src/modules/admin/catalogue-import.ts`,
 * names no country status command and no flag command, so an Apply cannot change a country's
 * status, its `first_live_at` or any feature flag. A fixture import of either fails the scan.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const FORBIDDEN = [
  "setCountryStatus",
  "toggleFlag",
  "systemTurnFlagOff",
  "./flags",
  "./countries",
] as const;

/** The forbidden names a source text mentions. */
function forbiddenIn(text: string): string[] {
  return FORBIDDEN.filter((name) => text.includes(name));
}

const IMPORT_DIR = "src/modules/catalog/import";
const FILES = [
  ...readdirSync(IMPORT_DIR).map((name) => join(IMPORT_DIR, name)),
  "src/modules/admin/catalogue-import.ts",
];

describe("the bulk upload calls no country status or flag command (T-47)", () => {
  it.each(FILES)("%s names none", (file) => {
    expect(forbiddenIn(readFileSync(file, "utf8"))).toEqual([]);
  });

  it("a fixture import of either fails the scan", () => {
    expect(
      forbiddenIn('import { setCountryStatus } from "@/modules/admin";'),
    ).toEqual(["setCountryStatus"]);
    expect(forbiddenIn('import { toggleFlag } from "./flags";')).toEqual([
      "toggleFlag",
      "./flags",
    ]);
  });
});
