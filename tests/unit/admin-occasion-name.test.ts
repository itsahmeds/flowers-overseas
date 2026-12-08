/**
 * The country calendar's occasion names (TASK-530, QA-27): read from the public `catalog`
 * messages, not from the admin catalogue, where `adminT` returned the raw key. One lookup serves
 * every admin page (TASK-539): no other admin file reads an occasion's `labelKey` itself.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { OCCASIONS } from "@/config/catalogue/occasions.data";
import { adminOccasionName } from "@/modules/admin";

describe("adminOccasionName (QA-27)", () => {
  it("names Mother's Day and Birthday in English", () => {
    expect(adminOccasionName("mothers_day")).toBe("Mother's Day");
    expect(adminOccasionName("birthday")).toBe("Birthday");
  });

  it("returns a name, never the key, for every occasion", () => {
    const raw = OCCASIONS.filter(
      (occasion) => adminOccasionName(occasion.key) === occasion.labelKey,
    );
    expect(raw).toEqual([]);
  });

  it("names nothing for an unknown key or none", () => {
    expect(adminOccasionName("notAnOccasion")).toBeUndefined();
    expect(adminOccasionName(null)).toBeUndefined();
  });
});

describe("one occasion-name lookup in admin (TASK-539)", () => {
  const ROOT = join(import.meta.dirname, "../..");
  const files = (dir: string): string[] =>
    readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
      .filter((name) => /\.tsx?$/u.test(name))
      .map((name) => join(dir, name));

  it("only `occasion-name.ts` turns an occasion's `labelKey` into a name", () => {
    const readers = [...files("src/app/admin"), ...files("src/modules/admin")]
      .filter((file) =>
        /\.labelKey\b/u.test(readFileSync(join(ROOT, file), "utf8")),
      )
      .map((file) => relative(ROOT, join(ROOT, file)));
    expect(readers).toEqual(["src/modules/admin/occasion-name.ts"]);
  });
});
