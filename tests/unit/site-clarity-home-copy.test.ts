/**
 * Spec 043's home and hub copy (§5.3 G, §7, AC-10, AC-19's home and hub half; T-10, T-19;
 * TASK-291). The two changed `en` values are exactly §7's, the basis key is in no catalogue, and
 * its sentence is in no shipped source. The rendered heading is `home-round2.test.tsx`'s heading
 * table; the hub's rendered intro is `destinations-hub-count.test.tsx`'s.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../..");

type Tree = Record<string, unknown>;

const catalogue = (locale: string): Tree =>
  JSON.parse(
    readFileSync(join(ROOT, "messages", `${locale}.json`), "utf8"),
  ) as Tree;

const valueAt = (tree: Tree, key: string): unknown =>
  key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Tree)[part]
          : undefined,
      tree,
    );

/** Every file under a directory, recursively. */
const filesUnder = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));

describe("spec 043 §7: the home row heading and the hub intro", () => {
  it("heads the home row with §7's value (AC-10)", () => {
    expect(valueAt(catalogue("en"), "home.trending.heading")).toBe(
      "Our <em>selection</em>",
    );
  });

  it("ends the hub intro before its old last sentence (AC-19)", () => {
    expect(valueAt(catalogue("en"), "destinationsHub.intro")).toBe(
      "{count, plural, one {# country, and we have written a guide to it} other {# countries, and we have written a guide to every one of them}}: what is given, what is never given, how an address is written, and which dates matter in a year there. We write the guide first and open ordering after it.",
    );
  });

  it("holds `home.trending.basis` in no catalogue (AC-10)", () => {
    for (const locale of ["en", "en-gb", "de", "pl"]) {
      expect(valueAt(catalogue(locale), "home.trending.basis"), locale).toBe(
        undefined,
      );
    }
  });

  it('ships "Our picks until real orders start" in no message, page or component (AC-10)', () => {
    for (const file of [
      ...filesUnder("messages"),
      ...filesUnder("content"),
      ...filesUnder("src"),
    ]) {
      expect(readFileSync(file, "utf8"), file).not.toContain(
        "Our picks until real orders start",
      );
    }
  });
});
