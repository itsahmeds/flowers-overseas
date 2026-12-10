/**
 * No English left on the German and Polish site (TASK-625, DEC-1; spec 003 §14 A15 AC-33,
 * extended by the founder's ruling of 2026-12-10: "have an auto translator -- no need to write
 * everything by hand").
 *
 * Machine translation is the policy for every buyer-facing line in `de` and `pl`: the message
 * catalogues, the seed catalogue copy and the trust pages under `content/pages/`. This walks all
 * three and finds no value equal to its English source, and no English sentence carried into a
 * German or Polish page, except an allow-list where each entry has a reason:
 *
 *  - a message under `identical.{locale}` in `content/i18n/draft-policy.json` with the reason
 *    `name` (a brand or proper name), `same-word` (a true cognate: "Blog", "PDF", "Premium") or
 *    `icu-only` (placeholders and punctuation, nothing to translate). `held` is not a reason here:
 *    a held key is English waiting for a translation;
 *  - a message the policy excludes with the reason `legal`: legal copy stays lawyer-held;
 *  - a seed product's `name`, a brand name never translated (spec 003 AC-35), and the occasion
 *    names in `SAME_NAME` below.
 *
 * Each case breaks one thing on a copy of the committed tree and watches the walk go red, so the
 * test cannot pass with its subject removed (CLAUDE.md DoD §4).
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  type DraftPolicy,
  DraftPolicySchema,
  policyMatches,
} from "../../scripts/i18n-check-drafts.ts";
import { stripFloristSentence } from "../../seed/copy.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const LOCALES = ["de", "pl"] as const;
type Locale = (typeof LOCALES)[number];
type Tree = Record<string, unknown>;

/** The reasons a message may stay byte-identical to English (see the header). */
const ALLOWED_IDENTICAL_REASONS: ReadonlySet<string> = new Set([
  "name",
  "same-word",
  "icu-only",
]);

/** Seed rows whose `name` is a proper name in every language, with the reason. */
const SAME_NAME: Readonly<Record<string, string>> = {
  "occasions:sant_jordi":
    "Sant Jordi is the Catalan feast's own name; German and Polish use it as it is",
};

function read(path: string): string {
  return readFileSync(resolve(repoRoot, path), "utf8");
}

function readJson<T>(path: string): T {
  return JSON.parse(read(path)) as T;
}

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") flat.set(path, value);
    else if (typeof value === "object" && value !== null) {
      for (const [k, v] of flatten(value as Tree, path)) flat.set(k, v);
    }
  }
  return flat;
}

const policy: DraftPolicy = DraftPolicySchema.parse(
  readJson("content/i18n/draft-policy.json"),
);
const en = flatten(readJson<Tree>("messages/en.json"));

/** Why a message may equal its English source in a locale, or `undefined` when it may not. */
function identicalReason(locale: Locale, key: string): string | undefined {
  if (
    policy.excluded.some(
      (entry) => entry.reason === "legal" && policyMatches(entry.key, key),
    )
  ) {
    return "legal copy, lawyer-held";
  }
  const entry = (policy.identical[locale] ?? []).find(
    (candidate) => candidate.key === key,
  );
  return entry !== undefined && ALLOWED_IDENTICAL_REASONS.has(entry.reason)
    ? entry.reason
    : undefined;
}

/** Every `en` key whose `locale` value (the English when the key is absent) is still English. */
function englishMessages(locale: Locale, tree: Tree): readonly string[] {
  const values = flatten(tree);
  return [...en]
    .filter(([key, enValue]) => (values.get(key) ?? enValue) === enValue)
    .filter(([key]) => identicalReason(locale, key) === undefined)
    .map(([key]) => `${locale}:${key}`);
}

interface CopyRow {
  readonly key: string;
  readonly name: string;
  readonly descriptionMd: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
}

const ENTITIES = ["products", "categories", "occasions"] as const;
type Entity = (typeof ENTITIES)[number];

function copyRows(locale: string, entity: Entity): readonly CopyRow[] {
  return readJson<{ rows: CopyRow[] }>(
    `seed/data/copy/${locale}/${entity}.json`,
  ).rows;
}

/** The closing sentences every description ends with, per locale (spec 006 §7). */
function closingSentences(locale: string): readonly string[] {
  const flat = flatten(readJson<Tree>(`messages/${locale}.json`));
  return ["catalog.floristSentence", "catalog.hubFloristSentence"].map(
    (key) => flat.get(key) ?? en.get(key) ?? "",
  );
}

function body(description: string, sentences: readonly string[]): string {
  return sentences.reduce(
    (text, sentence) => stripFloristSentence(text, sentence),
    description,
  );
}

/** Every seed copy field of `locale` still equal to its English row (the closing sentence aside). */
function englishCopy(
  locale: Locale,
  entity: Entity,
  rows: readonly CopyRow[],
): readonly string[] {
  const source = new Map(copyRows("en", entity).map((row) => [row.key, row]));
  const enClosing = closingSentences("en");
  const closing = closingSentences(locale);
  const faults: string[] = [];
  for (const row of rows) {
    const enRow = source.get(row.key);
    if (enRow === undefined) continue;
    const id = `${locale}:${entity}:${row.key}`;
    if (
      entity !== "products" &&
      SAME_NAME[`${entity}:${row.key}`] === undefined &&
      row.name === enRow.name
    ) {
      faults.push(`${id}.name`);
    }
    if (
      body(row.descriptionMd, closing) === body(enRow.descriptionMd, enClosing)
    ) {
      faults.push(`${id}.descriptionMd`);
    }
    if (row.seoTitle === enRow.seoTitle) faults.push(`${id}.seoTitle`);
    if (row.seoDescription === enRow.seoDescription) {
      faults.push(`${id}.seoDescription`);
    }
  }
  return faults;
}

/** The sentences of a page's English file: every quoted value, split at sentence ends. */
function englishSentences(text: string): readonly string[] {
  return [...text.matchAll(/"((?:[^"\\]|\\.)*)"/gu)]
    .flatMap((match) => (match[1] ?? "").split(/(?<=[.!?])\s+/u))
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.split(/\s+/u).length >= 4);
}

const PAGES_DIR = "content/pages";

function pageIds(locale: Locale): readonly string[] {
  return readdirSync(resolve(repoRoot, PAGES_DIR, locale)).filter((file) =>
    file.endsWith(".md"),
  );
}

/** Every English sentence of the `en` page that a `de`/`pl` page still carries word for word. */
function englishInPage(
  locale: Locale,
  file: string,
  text: string,
): readonly string[] {
  return englishSentences(read(`${PAGES_DIR}/en/${file}`))
    .filter((sentence) => text.includes(sentence))
    .map((sentence) => `${locale}:${file}: ${sentence}`);
}

describe("TASK-625: no English left in the German and Polish catalogues", () => {
  for (const locale of LOCALES) {
    it(`${locale}: every message differs from English unless the allow-list gives a reason`, () => {
      expect(
        englishMessages(locale, readJson(`messages/${locale}.json`)),
      ).toEqual([]);
    });
  }

  it("goes red when one translated value is restored to English", () => {
    const tree = readJson<Tree>("messages/de.json");
    const consent = structuredClone(tree["consent"]) as Tree;
    consent["headline"] = en.get("consent.headline");
    expect(englishMessages("de", { ...tree, consent })).toEqual([
      "de:consent.headline",
    ]);
  });

  it("goes red when a key is missing and English fills it in", () => {
    const tree = readJson<Tree>("messages/pl.json");
    const trust = structuredClone(tree["trust"]) as Tree;
    const price = trust["price"] as Tree;
    delete price["name"];
    expect(englishMessages("pl", { ...tree, trust })).toEqual([
      "pl:trust.price.name",
    ]);
  });

  it("allows only true cognates, names, placeholder-only values and lawyer-held legal copy", () => {
    for (const locale of LOCALES) {
      for (const [key, enValue] of en) {
        const value = flatten(readJson(`messages/${locale}.json`)).get(key);
        if (value !== enValue) continue;
        expect(
          ["name", "same-word", "icu-only", "legal copy, lawyer-held"],
          `${locale}:${key}`,
        ).toContain(identicalReason(locale, key));
      }
    }
    expect(identicalReason("de", "consent.headline")).toBeUndefined();
    expect(
      identicalReason("de", "home.howItWorks.choose.body"),
    ).toBeUndefined();
  });
});

describe("TASK-625: no English left in the German and Polish seed copy", () => {
  for (const locale of LOCALES) {
    for (const entity of ENTITIES) {
      it(`${locale}: every ${entity} row is translated`, () => {
        expect(englishCopy(locale, entity, copyRows(locale, entity))).toEqual(
          [],
        );
      });
    }
  }

  it("goes red when a sympathy product's body and titles are restored to English", () => {
    const enRow = copyRows("en", "products").find(
      (row) => row.key === "FO-FN-001",
    );
    const closing = closingSentences("pl")[0] ?? "";
    const rows = copyRows("pl", "products").map((row) =>
      row.key === "FO-FN-001" && enRow !== undefined
        ? {
            ...row,
            descriptionMd: `${body(enRow.descriptionMd, closingSentences("en"))} ${closing}`,
            seoTitle: enRow.seoTitle,
            seoDescription: enRow.seoDescription,
          }
        : row,
    );
    expect(englishCopy("pl", "products", rows)).toEqual([
      "pl:products:FO-FN-001.descriptionMd",
      "pl:products:FO-FN-001.seoTitle",
      "pl:products:FO-FN-001.seoDescription",
    ]);
  });

  it("goes red when an occasion's name is restored to English", () => {
    const rows = copyRows("de", "occasions").map((row) =>
      row.key === "sympathy" ? { ...row, name: "Sympathy" } : row,
    );
    expect(englishCopy("de", "occasions", rows)).toEqual([
      "de:occasions:sympathy.name",
    ]);
  });
});

describe("TASK-625: no English sentence on the German and Polish trust pages", () => {
  for (const locale of LOCALES) {
    it(`${locale}: no page under ${PAGES_DIR}/${locale} carries an English sentence`, () => {
      const faults = pageIds(locale).flatMap((file) =>
        englishInPage(locale, file, read(`${PAGES_DIR}/${locale}/${file}`)),
      );
      expect(faults).toEqual([]);
    });
  }

  it("goes red when an English answer is pasted into the German help page", () => {
    const sentence =
      "Many hospitals do not allow flowers on wards, so check first and give the reception's address.";
    expect(englishSentences(read(`${PAGES_DIR}/en/help.md`))).toContain(
      sentence,
    );
    const text = `${read(`${PAGES_DIR}/de/help.md`)}\n"${sentence}"`;
    expect(englishInPage("de", "help.md", text)).toEqual([
      `de:help.md: ${sentence}`,
    ]);
  });
});
