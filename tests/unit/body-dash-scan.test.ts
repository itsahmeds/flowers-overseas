/**
 * No dash in body copy (spec 004 §14 A-orchestrator-2026-11-01a, AC-117 / T-123; TASK-430), and
 * the occasion copy batch (spec 008 §14 A-founder-2026-10-21c item 5, AC-77 / T-77; TASK-318).
 *
 * `pnpm i18n:check` holds the four catalogues to the rule (check 15, `tests/unit/i18n-check.test.ts`)
 * and `pnpm seed:check` the seed descriptions (`copy/dash-in-body`, `tests/unit/seed-check.test.ts`).
 * This file reads the same `bodyDashesIn` over everything else a buyer can read that is not a
 * catalogue: every string field of seed copy, every file under `content/corridors/`,
 * `content/pages/` and `content/legal/`, and the strings of `error-copy.data.ts`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { bodyPunctuationProblems } from "../../scripts/i18n-check.ts";
import { copySourceHash } from "../../seed/copy.ts";
import { ERROR_COPY } from "../../src/modules/i18n/error-copy.data.ts";
import {
  PENDING_DASH_KEYS,
  bodyDashesIn,
  describeHeadDashes,
} from "../../src/modules/i18n/head-punctuation.ts";

const repoRoot = resolve(__dirname, "../..");

/** The `content/` folders a buyer reads (clause 1); `content/imagery` and `content/i18n` are tooling. */
const CONTENT_DIRS = ["content/corridors", "content/pages", "content/legal"];

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

/** One problem line per markdown line that carries a dash: `file:line: marks`. */
function textProblems(file: string, text: string): string[] {
  return text.split("\n").flatMap((line, index) => {
    const found = bodyDashesIn(line);
    return found.length === 0
      ? []
      : [`${file}:${String(index + 1)}: ${describeHeadDashes(found)}`];
  });
}

/** Every string leaf of a JSON value with its dot path. */
function stringLeaves(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) =>
    stringLeaves(child, path === "" ? key : `${path}.${key}`),
  );
}

/** One problem line per string field that carries a dash: `file [field]: marks`. */
function jsonProblems(file: string, value: unknown): string[] {
  return stringLeaves(value).flatMap(([field, text]) => {
    const found = bodyDashesIn(text);
    return found.length === 0
      ? []
      : [`${file} [${field}]: ${describeHeadDashes(found)}`];
  });
}

const contentFiles = CONTENT_DIRS.flatMap((dir) =>
  filesUnder(resolve(repoRoot, dir)),
);
const seedCopyFiles = filesUnder(resolve(repoRoot, "seed/data/copy"));
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(path, "utf8"));
const rel = (path: string): string => relative(repoRoot, path);

describe("bodyDashesIn (spec 004 AC-117 clause 1)", () => {
  it.each([
    [
      "The shops we like there — a kwiaciarnia — build loose",
      "an em dash (U+2014)",
    ],
    ["Every one of these — all in", "an em dash (U+2014)"],
    ["Open 9 – 17", "a spaced en dash (U+2013)"],
    ["A bouquet - tied by hand", "a spaced hyphen"],
    ["intro: >-\n  Tulips — in spring", "an em dash (U+2014)"],
  ])("refuses %j as %s", (value, marks) => {
    expect(describeHeadDashes(bodyDashesIn(value))).toBe(marks);
  });

  it.each([
    "- a list item at the start of a line",
    "  - q: an indented front-matter list item",
    "hand-tied, all-in",
    "Open 9-17, and 10–12 in winter",
    "---",
    "| a | b |\n|---|:--:|",
    "intro: >-",
    "taboos: |-",
  ])("passes %j", (value) => {
    expect(bodyDashesIn(value)).toEqual([]);
  });
});

describe("the committed tree carries no dash a buyer can read (T-123 a)", () => {
  it("scans every corridor guide, info page and legal page", () => {
    for (const dir of CONTENT_DIRS) {
      expect(
        contentFiles.filter((file) => rel(file).startsWith(`${dir}/`)).length,
        dir,
      ).toBeGreaterThan(0);
    }
    expect(
      contentFiles.flatMap((file) =>
        textProblems(rel(file), readFileSync(file, "utf8")),
      ),
    ).toEqual([]);
  });

  it("scans every string field of seed copy in every locale", () => {
    expect(seedCopyFiles.map(rel).sort()).toEqual(
      ["de", "en", "en-gb", "pl"]
        .flatMap((locale) =>
          ["categories", "occasions", "products"].map(
            (entity) => `seed/data/copy/${locale}/${entity}.json`,
          ),
        )
        .sort(),
    );
    expect(
      seedCopyFiles.flatMap((file) => jsonProblems(rel(file), readJson(file))),
    ).toEqual([]);
  });

  it("scans the 500 boundary's static copy", () => {
    expect(Object.keys(ERROR_COPY).sort()).toEqual(["de", "en", "en-gb", "pl"]);
    expect(
      jsonProblems("src/modules/i18n/error-copy.data.ts", ERROR_COPY),
    ).toEqual([]);
  });
});

describe("a dash is named with its file and its field or line (T-123 b)", () => {
  it("names a seed `descriptionMd` with an em dash", () => {
    expect(
      jsonProblems("seed/data/copy/en/occasions.json", {
        rows: [
          {
            key: "easter",
            descriptionMd: "Spring flowers are the point — tulips.",
          },
        ],
      }),
    ).toEqual([
      "seed/data/copy/en/occasions.json [rows.0.descriptionMd]: an em dash (U+2014)",
    ]);
  });

  it("names a guide body line and a guide front-matter line", () => {
    const guide = [
      "---",
      'seoTitle: "Sending flowers to Poland"',
      "taboos: >-",
      "  Chrysanthemums – cemetery flowers.",
      "---",
      "",
      "- a list item - with a spaced hyphen",
      "The shops we like there — build loose bunches.",
    ].join("\n");
    expect(textProblems("content/corridors/en/pl-guide.md", guide)).toEqual([
      "content/corridors/en/pl-guide.md:4: a spaced en dash (U+2013)",
      "content/corridors/en/pl-guide.md:7: a spaced hyphen",
      "content/corridors/en/pl-guide.md:8: an em dash (U+2014)",
    ]);
  });
});

describe("`PENDING_DASH_KEYS` only shrinks (T-123 c)", () => {
  const locale = (values: Record<string, string>) => ({
    code: "en",
    cataloguePath: "messages/en.json",
    flat: new Map(Object.entries(values)),
  });

  it("lists only TASK-251's four consent keys, each a key `en` carries", () => {
    const en = JSON.parse(
      readFileSync(resolve(repoRoot, "messages/en.json"), "utf8"),
    ) as unknown;
    const keys = new Set(stringLeaves(en).map(([key]) => key));
    for (const entry of PENDING_DASH_KEYS) {
      expect(keys.has(entry.key), entry.key).toBe(true);
    }
    expect(PENDING_DASH_KEYS).toEqual([
      { key: "consent.essentialLocked", task: "TASK-251" },
      { key: "consent.cookies.session.purpose", task: "TASK-251" },
      { key: "consent.cookies.csrf.purpose", task: "TASK-251" },
      { key: "consent.cookies.stripeMid.purpose", task: "TASK-251" },
    ]);
  });

  it("skips a listed key while it holds a dash, and names it once it does not", () => {
    const pending = [{ key: "consent.essentialLocked", task: "TASK-251" }];
    expect(
      bodyPunctuationProblems(
        [locale({ "consent.essentialLocked": "These keep — the site" })],
        pending,
      ),
    ).toEqual([]);
    expect(
      bodyPunctuationProblems(
        [locale({ "consent.essentialLocked": "These keep the site working." })],
        pending,
      ),
    ).toEqual([
      {
        file: "src/modules/i18n/head-punctuation.ts",
        key: "consent.essentialLocked",
        reason:
          "is in `PENDING_DASH_KEYS` for TASK-251 but holds no dash in any locale: delete the entry (spec 004 §14 A-orchestrator-2026-11-01a clause 5)",
      },
    ]);
  });

  it("names an unlisted key with a dash, with its locale", () => {
    expect(
      bodyPunctuationProblems(
        [locale({ "corridor.facts.soonest.none": "— no date" })],
        [],
      ),
    ).toEqual([
      {
        file: "messages/en.json",
        key: "corridor.facts.soonest.none",
        reason:
          "in locale `en` carries an em dash (U+2014): use a colon or a full stop for one dash, commas or brackets for a pair (spec 004 §14 A-orchestrator-2026-11-01a)",
      },
    ]);
  });
});

/** Spec 008 §14 A-founder-2026-10-21c item 5: the six replacement sentences, verbatim. */
const AC77_SENTENCES: readonly [string, string, string][] = [
  [
    "en",
    "apology",
    "and the card matters more than the flowers. Write it yourself and we will print it on our card.",
  ],
  [
    "en-gb",
    "apology",
    "and the card matters more than the flowers. Write it yourself and we will print it on our card.",
  ],
  [
    "en",
    "retirement",
    "One card can carry many names: send us the text and we print it on our card.",
  ],
  [
    "en",
    "grandparents_day",
    "Long-lasting flowers matter here, because the visit that follows may be a week later: carnations, chrysanthemums, an azalea or an orchid.",
  ],
  [
    "en",
    "easter",
    "Spring flowers are the point: mixed and yellow tulips, narcissi, a garden crate.",
  ],
  [
    "en",
    "name_day",
    "Carnations, a mixed bunch or a modest bouquet is the register. This is a small, frequent gift, not a grand one.",
  ],
];

interface CopyRow {
  readonly key: string;
  readonly name: string;
  readonly descriptionMd?: string;
  readonly reviewed: boolean;
  readonly reviewedBy?: string;
  readonly reviewedAt?: string;
  readonly sourceHash: string;
}

const occasionRows = (locale: string): Map<string, CopyRow> =>
  new Map(
    (
      readJson(
        resolve(repoRoot, `seed/data/copy/${locale}/occasions.json`),
      ) as { rows: CopyRow[] }
    ).rows.map((row) => [row.key, row]),
  );

describe("spec 008 AC-77: the six occasion sentences (T-77)", () => {
  const en = occasionRows("en");

  it.each(AC77_SENTENCES)(
    "%s %s holds its replacement sentence, hashed over the English, with no agent's attestation",
    (locale, key, sentence) => {
      const row = occasionRows(locale).get(key);
      expect(row?.descriptionMd?.split(sentence)).toHaveLength(2);
      // Unreviewed and unattributed until record-approval-428.py records it, then attributed to it.
      if (row?.reviewed === true) {
        expect(row.reviewedBy).toMatch(/record-approval-428\.py/u);
      } else {
        expect(row?.reviewedBy).toBeUndefined();
        expect(row?.reviewedAt).toBeUndefined();
      }
      const source = en.get(key);
      expect(row?.sourceHash).toBe(
        source === undefined ? "" : copySourceHash(source),
      );
    },
  );
});
