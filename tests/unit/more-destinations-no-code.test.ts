/**
 * No code names the 21 (spec 051 AC-2, T-02; TASK-658).
 *
 * A repository scan of `src/modules`, `src/app` and `src/lib` for the 21 new destination codes as
 * string literals or object keys, and for their English names (and, beyond AC-2, their slugs), through the scanner spec 004's
 * AC-73 already uses (`tests/support/country-literal-scan.ts`): the data files AC-2 excludes are
 * outside those trees or in its registry-data list, and the reviewed non-destination uses carry
 * their reasons there. The red run is the scanner itself on a component with `"AT"` in it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { countryConfig } from "../../src/config/countries.ts";
import { loadMessages } from "../../src/modules/i18n/messages.ts";
import {
  type CountryVocabulary,
  scanSource,
  scannedFiles,
} from "../support/country-literal-scan.ts";

const ROOT = join(import.meta.dirname, "../..");

const SPEC_051_CODES = [
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "GR",
  "HU",
  "IE",
  "LV",
  "LT",
  "LU",
  "MT",
  "PT",
  "SK",
  "SI",
  "SE",
  "GB",
] as const;

/** The 21 codes, their slugs and their `en` names, read from the registry and the catalogue. */
function vocabulary(): CountryVocabulary {
  const destinations = loadMessages("en", ["destinations"])[
    "destinations"
  ] as Record<string, { name?: string }>;
  return {
    codes: [...SPEC_051_CODES],
    slugs: [
      ...new Set(
        SPEC_051_CODES.flatMap((code) =>
          Object.values(countryConfig(code).slugs),
        ),
      ),
    ],
    names: SPEC_051_CODES.map(
      (code) => destinations[code.toLowerCase()]?.name ?? "",
    ).filter((name) => name !== ""),
  };
}

const SCANNED_TREES = /^src\/(?:modules|app|lib)\//u;

describe("AC-2: no code or English name of the 21 in src/modules, src/app or src/lib", () => {
  it("reads all 21 English names from the catalogue", () => {
    expect(vocabulary().names).toHaveLength(21);
    expect(vocabulary().names).toContain("United Kingdom");
  });

  it("finds none", () => {
    const words = vocabulary();
    const files = scannedFiles().filter((path) => SCANNED_TREES.test(path));
    expect(files.length).toBeGreaterThan(500);
    const hits = files.flatMap((path) =>
      scanSource(path, readFileSync(join(ROOT, path), "utf8"), words).map(
        (hit) =>
          `${hit.path}:${String(hit.line)} ${hit.kind} ${hit.literal}: ${hit.text}`,
      ),
    );
    expect(hits).toStrictEqual([]);
  });

  it('is red for a component with `"AT"` in it, naming file and line', () => {
    const hits = scanSource(
      "src/modules/ui/home/Example.tsx",
      [
        "export function Example() {",
        '  return country === "AT" ? <p /> : null;',
        "}",
      ].join("\n"),
      vocabulary(),
    );
    expect(
      hits.map((hit) => `${hit.path}:${String(hit.line)} ${hit.literal}`),
    ).toStrictEqual(["src/modules/ui/home/Example.tsx:2 AT"]);
  });

  it("is red for an English name of the 21 in code", () => {
    const hits = scanSource(
      "src/app/x.ts",
      'const label = "Portugal";',
      vocabulary(),
    );
    expect(hits.map((hit) => hit.literal)).toStrictEqual(["Portugal"]);
  });
});
