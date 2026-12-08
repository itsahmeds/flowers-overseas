/**
 * No country in code (spec 004 §14 A-founder-2026-10-24a item 13, **AC-73**, T-79's unit half;
 * TASK-398). The founder's rule (2026-10-24): countries are data, and adding one never needs a
 * code change.
 *
 * The scan is `tests/support/country-literal-scan.ts`: every file under `src/` outside the spec's
 * registry data and the reviewed non-destination uses names no destination code, slug or country
 * name. T-79's red run: a `"PL"` restored in the home's dated-occasions file
 * (`src/modules/ui/home/HomeComingUp.tsx`, where `OccasionDates.tsx`'s Poland constant lived) turns
 * the first case red, naming the file and line. The build half (a new shop country from data with
 * no `src/` diff) is `tests/build/new-country-fixture.ts`.
 */
import { describe, expect, it } from "vitest";

import { COUNTRIES } from "../../src/config/countries.ts";
import { CORRIDOR_LINKS, corridorLinkId } from "../../src/config/site-links.ts";
import {
  NON_DESTINATION_USES,
  countryLiteralsInSrc,
  countryVocabulary,
  scanSource,
  scannedFiles,
  srcFilesContaining,
} from "../support/country-literal-scan.ts";

describe("AC-73: the source scan finds no destination literal under src/", () => {
  it("finds no destination code, slug or country name outside the registry data", () => {
    const found = countryLiteralsInSrc().map(
      (hit) =>
        `${hit.path}:${String(hit.line)} ${hit.kind} ${hit.literal}: ${hit.text}`,
    );
    expect(found).toEqual([]);
  });

  it("keeps neither DEMO_DESTINATION_ISO2 nor DATED_DESTINATION anywhere under src/", () => {
    expect(srcFilesContaining("DEMO_DESTINATION_ISO2")).toEqual([]);
    expect(srcFilesContaining("DATED_DESTINATION")).toEqual([]);
  });

  it("reads its vocabulary from the registry, so every destination is scanned", () => {
    const vocabulary = countryVocabulary();
    expect(vocabulary.codes).toEqual(COUNTRIES.map((country) => country.iso2));
    for (const country of COUNTRIES) {
      expect(vocabulary.slugs, country.iso2).toContain(country.slugs.en);
    }
    // Every destination has a name in each launch catalogue: three names apiece at least.
    expect(vocabulary.names.length).toBeGreaterThanOrEqual(
      COUNTRIES.length * 2,
    );
  });

  it("scans the application: the home, the catalogue and the chooser are in its file set", () => {
    const files = scannedFiles();
    expect(files).toContain("src/modules/ui/home/HomeComingUp.tsx");
    expect(files).toContain("src/modules/catalog/shop.ts");
    expect(files).toContain("src/config/site-links.ts");
    expect(files.length).toBeGreaterThan(500);
  });

  it("names each reviewed non-destination use with its reason", () => {
    for (const use of NON_DESTINATION_USES) {
      expect(use.reason.length, String(use.path)).toBeGreaterThan(30);
    }
  });
});

describe("the scanner flags each literal form, and not a comment", () => {
  const vocabulary = { codes: ["PL"], slugs: ["poland"], names: ["Poland"] };
  const hits = (source: string): string[] =>
    scanSource("x.ts", source, vocabulary).map(
      (hit) => `${String(hit.line)} ${hit.kind} ${hit.literal}`,
    );

  it("a quoted code, a code key, a slug and a name, each on its line", () => {
    expect(
      hits(
        [
          'const DATED = "PL";',
          "const rows = {",
          "  PL: 1,",
          "};",
          'const href = "/en/poland/";',
          "const heading = <h2>Coming up in Poland</h2>;",
        ].join("\n"),
      ),
    ).toEqual(["1 code PL", "3 code PL", "5 slug poland", "6 name Poland"]);
  });

  it("a comment naming the country is documentation, not code", () => {
    expect(
      hits(
        [
          "/** Poland's dates, `PL`, at /en/poland/. */",
          '// "PL" is the first country',
          "const url = 'https://example.test/path';",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("a word that merely contains a name or a code is not a hit", () => {
    expect(hits('const PLN = "PLN"; const Polandish = "PLX";')).toEqual([]);
  });
});

describe("AC-73: corridor links are derived from the registry, one per destination", () => {
  it("draws one corridor row per registry country, in its order, labelled by its name key", () => {
    expect(CORRIDOR_LINKS.map((link) => link.id)).toEqual(
      COUNTRIES.map((country) => `corridor-${country.iso2.toLowerCase()}`),
    );
    expect(CORRIDOR_LINKS.map((link) => link.labelKey)).toEqual(
      COUNTRIES.map((country) => country.nameKey),
    );
    for (const country of COUNTRIES) {
      expect(corridorLinkId(country.iso2)).toBe(
        `corridor-${country.iso2.toLowerCase()}`,
      );
    }
  });
});
