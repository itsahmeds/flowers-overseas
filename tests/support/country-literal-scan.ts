/**
 * The "no country in code" source scan (spec 004 §14 A-founder-2026-10-24a item 13, AC-73, T-79;
 * TASK-398).
 *
 * Over every `.ts`/`.tsx` file under `src/`, outside the registry data the spec names and the
 * reviewed non-destination uses below, it finds:
 *
 *  - a **destination code** literal: a registry code quoted (`"PL"`) or as an object key (`PL:`);
 *  - a **country slug** literal: a registry slug quoted or between slashes (`"poland"`, `/polen/`);
 *  - a **country name** literal: a registry country's name in any catalogue (`Poland`, `Polska`).
 *
 * Its vocabulary is the registry itself (codes and slugs from `COUNTRIES`, names from each
 * country's `nameKey` in every `messages/*.json`), so a new destination is scanned for the moment
 * it is data. Comments are blanked before matching (line numbers kept), because a comment naming
 * a country documents data and is not code that routes on it.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { COUNTRIES } from "../../src/config/countries.ts";

import { REGISTRY_DATA } from "./registry-data.ts";

const ROOT = join(import.meta.dirname, "../..");

/** One literal the scan found: where, what kind, and the source line. */
export interface CountryLiteral {
  readonly path: string;
  readonly line: number;
  readonly kind: "code" | "slug" | "name";
  readonly literal: string;
  readonly text: string;
}

export { REGISTRY_DATA };

/**
 * Reviewed uses that are not a destination in code, each with the reason. A file here may name a
 * country only for that reason; none of them decides what a buyer sees by destination, and each
 * falls back to a country-agnostic rule for a country it does not list.
 */
export const NON_DESTINATION_USES: readonly {
  readonly path: RegExp;
  readonly reason: string;
}[] = [
  {
    path: /^src\/app\/\(dev\)\//u,
    reason:
      "the component gallery's fixtures: served only where ENABLE_DEV_UI=true, which the env schema refuses in production (spec 004 AC-28)",
  },
  {
    path: /^src\/config\/risk\.ts$/u,
    reason:
      "EEA_COUNTRIES: the legal list of EEA states a card may be issued in (Geo-blocking Regulation Art. 5), not a destination",
  },
  {
    path: /^src\/config\/payment-methods\.ts$/u,
    reason:
      "a payment method's buyer markets (BLIK, iDEAL): the payer's country, not the destination",
  },
  {
    path: /^src\/modules\/payments\/methods\.ts$/u,
    reason:
      "a payment method's buyer countries: the payer's country, not the destination",
  },
  {
    path: /^src\/modules\/payments\/provider\.ts$/u,
    reason:
      "the provider contract suite's fixture intent (`contractInput`): metadata a provider never routes on",
  },
  {
    path: /^src\/config\/address-formats\.ts$/u,
    reason:
      "postal-format reference rows keyed by country; a country with no row takes the generic format",
  },
  {
    path: /^src\/config\/checkout-samples\.ts$/u,
    reason:
      "the demo checkout's sample details keyed by country (data rows), with the buyer's residence",
  },
  {
    path: /^src\/config\/payouts\.ts$/u,
    reason:
      "statement-language rows keyed by a florist's country; a country not listed falls back to `en`",
  },
  {
    path: /^src\/config\/occasions\.ts$/u,
    reason:
      "dated-occasion rows: each row's own country (data), read through `occasionDates()` for every country alike",
  },
  {
    // Spec 051 made GR and GB destinations; this file names them as the business's legal facts.
    path: /^src\/config\/company\.ts$/u,
    reason:
      "the company's own legal facts: Greece's VAT prefix `EL` and the UK GDPR Art. 27 representative's country, never a destination",
  },
  {
    path: /^src\/config\/locales\.data\.ts$/u,
    reason:
      "a locale's language name (`English (United Kingdom)`): a language variant the reader chose, not a destination",
  },
  {
    path: /^src\/modules\/checkout\/mode\.ts$/u,
    reason:
      "`legalRegimeFor()`: the buyer's country of residence picks UK or EU consumer law (spec 041 §2), the payer's country, not the destination",
  },
  {
    path: /^src\/config\/florists\.ts$/u,
    reason:
      "the founder's authored payout example row (§13 Q7: product, size, country, amount); its schema takes any registry code",
  },
];

/** Blank block and line comments, keeping every newline so line numbers stay true. */
export function blankComments(source: string): string {
  return source
    .replaceAll(/\/\*[\s\S]*?\*\//gu, (comment) =>
      comment.replaceAll(/[^\n]/gu, ""),
    )
    .replaceAll(/(^|[^:\\])\/\/[^\n]*/gu, "$1");
}

function escape(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

function messageAt(catalogue: unknown, key: string): string | undefined {
  const value = key
    .split(".")
    .reduce<unknown>(
      (node, part) =>
        typeof node === "object" && node !== null
          ? (node as Record<string, unknown>)[part]
          : undefined,
      catalogue,
    );
  return typeof value === "string" ? value : undefined;
}

/** The scan's vocabulary, read from the registry and the catalogues. */
export interface CountryVocabulary {
  readonly codes: readonly string[];
  readonly slugs: readonly string[];
  readonly names: readonly string[];
}

export function countryVocabulary(): CountryVocabulary {
  const catalogues = readdirSync(join(ROOT, "messages"))
    .filter((name) => /^[a-z-]+\.json$/u.test(name))
    .map(
      (name) =>
        JSON.parse(
          readFileSync(join(ROOT, "messages", name), "utf8"),
        ) as unknown,
    );
  const names = COUNTRIES.flatMap((country) =>
    catalogues.map((catalogue) => messageAt(catalogue, country.nameKey)),
  ).filter((name): name is string => name !== undefined);
  return {
    codes: COUNTRIES.map((country) => country.iso2),
    slugs: [
      ...new Set(COUNTRIES.flatMap((country) => Object.values(country.slugs))),
    ],
    names: [...new Set(names)],
  };
}

/** Every literal in one file's source, comments blanked. */
export function scanSource(
  path: string,
  source: string,
  vocabulary: CountryVocabulary,
): CountryLiteral[] {
  const codes = vocabulary.codes.map(escape).join("|");
  const slugs = vocabulary.slugs.map(escape).join("|");
  const names = vocabulary.names.map(escape).join("|");
  const patterns: readonly {
    kind: CountryLiteral["kind"];
    pattern: RegExp;
  }[] = [
    { kind: "code", pattern: new RegExp(`["'\`](${codes})["'\`]`, "u") },
    { kind: "code", pattern: new RegExp(`^\\s*(${codes})\\s*:`, "u") },
    { kind: "slug", pattern: new RegExp(`["'\`/](${slugs})["'\`/]`, "u") },
    {
      kind: "name",
      pattern: new RegExp(
        `(?<![\\p{L}\\p{N}_])(${names})(?![\\p{L}\\p{N}_])`,
        "u",
      ),
    },
  ];
  const found: CountryLiteral[] = [];
  blankComments(source)
    .split("\n")
    .forEach((text, index) => {
      for (const { kind, pattern } of patterns) {
        const match = pattern.exec(text);
        if (match?.[1] !== undefined) {
          found.push({
            path,
            line: index + 1,
            kind,
            literal: match[1],
            text: text.trim(),
          });
        }
      }
    });
  return found;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/u.test(name) ? [path] : [];
  });
}

/** The files under `src/` the scan reads, relative to the repository root. */
export function scannedFiles(): string[] {
  return sourceFiles(join(ROOT, "src"))
    .map((path) => relative(ROOT, path))
    .filter(
      (path) =>
        !REGISTRY_DATA.some((rule) => rule.test(path)) &&
        !NON_DESTINATION_USES.some((use) => use.path.test(path)),
    );
}

/** The scan over `src/`: every destination code, slug or name literal outside the exclusions. */
export function countryLiteralsInSrc(
  vocabulary: CountryVocabulary = countryVocabulary(),
): CountryLiteral[] {
  return scannedFiles().flatMap((path) =>
    scanSource(path, readFileSync(join(ROOT, path), "utf8"), vocabulary),
  );
}

/** Every file under `src/` that holds `needle` anywhere, comments included. */
export function srcFilesContaining(needle: string): string[] {
  return sourceFiles(join(ROOT, "src"))
    .filter((path) => readFileSync(path, "utf8").includes(needle))
    .map((path) => relative(ROOT, path));
}
