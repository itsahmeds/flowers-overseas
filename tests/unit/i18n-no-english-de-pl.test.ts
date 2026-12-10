/**
 * No English source text left in `de` and `pl` (spec 003 §14 A-orchestrator-2026-12-10c, AC-53,
 * T-53; TASK-625, DEC-1). The founder, 2026-12-10: "have an auto translator -- no need to write
 * everything by hand".
 *
 * Machine translation is the policy for every buyer-facing line in German and Polish. This walks
 * the committed tree and checks AC-53's five clauses:
 *
 *  (a) every `en` message resolves in `de` and `pl` to a value that differs from English, unless
 *      `content/i18n/draft-policy.json` lists it under `identical.{locale}` with the reason
 *      `name` (a brand or proper name), `same-word` (a true cognate: "Blog", "PDF", "Premium") or
 *      `icu-only` (placeholders and punctuation, nothing to translate);
 *  (b) every `de`/`pl` seed copy row's description, search title and search description differ
 *      from the `en` row's (the closing local-florist sentence aside), and every category and
 *      occasion name too, but for the proper names in `SAME_NAME`. Product names are brand names
 *      and never translated (AC-35);
 *  (c) no `de`/`pl` file under `content/pages/` or `content/corridors/` carries a frontmatter
 *      string, a body line or a sentence byte-identical to its `en` file's;
 *  (d) no value or text of (a) to (c) trips the English detector (`englishRun`);
 *  (e) the draft policy excludes none of the copy the amendment brought into the drafts, and
 *      `excludedSeedRows` is empty.
 *
 * Nothing under `content/legal/**` is read: those documents stay with the lawyer.
 *
 * Each red case breaks one thing on a copy of the committed tree and watches its clause report
 * exactly that, so no assertion passes with its subject removed (CLAUDE.md DoD §4).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  type DraftPolicy,
  DraftPolicySchema,
  icuProse,
  isExcluded,
} from "../../scripts/i18n-check-drafts.ts";
import { stripFloristSentence } from "../../seed/copy.ts";

const repoRoot = resolve(import.meta.dirname, "../..");
const LOCALES = ["de", "pl"] as const;
type Locale = (typeof LOCALES)[number];
type Tree = Record<string, unknown>;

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

/* -------------------------------------------------------------------------- */
/* (d) the English detector                                                    */
/* -------------------------------------------------------------------------- */

/** AC-53 (d)'s closed list of English function words. */
const ENGLISH_MARKERS: ReadonlySet<string> = new Set([
  "the",
  "and",
  "your",
  "you",
  "our",
  "with",
  "this",
  "that",
  "are",
  "of",
  "for",
  "from",
  "is",
  "have",
  "has",
  "it's",
  "can't",
]);

/**
 * The first run of four or more consecutive words, two or more of them English markers, or
 * `undefined`. `{…}` arguments and URLs are dropped first, and so are the `names` given (brand and
 * product names); a run ends at punctuation, so a list of short labels is not one run.
 */
function englishRun(
  text: string,
  names: readonly string[] = [],
): string | undefined {
  let prose = text.replaceAll(/https?:\/\/\S+/gu, " ");
  for (const name of names) prose = prose.replaceAll(name, " ");
  while (/\{[^{}]*\}/u.test(prose)) {
    prose = prose.replaceAll(/\{[^{}]*\}/gu, " ");
  }
  for (const run of prose.replaceAll("’", "'").split(/[^\p{L}\p{N}'\s-]+/u)) {
    const words = run.toLowerCase().split(/\s+/u).filter(Boolean);
    if (words.length < 4) continue;
    if (words.filter((word) => ENGLISH_MARKERS.has(word)).length >= 2) {
      return run.trim();
    }
  }
  return undefined;
}

/* -------------------------------------------------------------------------- */
/* (a) messages                                                                */
/* -------------------------------------------------------------------------- */

/** The reasons a message may stay byte-identical to English (see the header). */
const ALLOWED_IDENTICAL_REASONS: ReadonlySet<string> = new Set([
  "name",
  "same-word",
  "icu-only",
]);

function identicalReason(locale: Locale, key: string): string | undefined {
  const entry = (policy.identical[locale] ?? []).find(
    (candidate) => candidate.key === key,
  );
  return entry !== undefined && ALLOWED_IDENTICAL_REASONS.has(entry.reason)
    ? entry.reason
    : undefined;
}

function messagesOf(tree: Tree): Map<string, string> {
  const own = flatten(tree);
  return new Map(
    [...en].map(([key, enValue]) => [key, own.get(key) ?? enValue] as const),
  );
}

/** (a): every key whose value (English when the key is absent) is still English. */
function englishMessages(locale: Locale, tree: Tree): readonly string[] {
  return [...messagesOf(tree)]
    .filter(([key, value]) => value === en.get(key))
    .filter(([key]) => identicalReason(locale, key) === undefined)
    .map(([key]) => `${locale}:${key}`);
}

/** (d) over the messages: every key whose rendered text trips the detector. */
function detectedMessages(locale: Locale, tree: Tree): readonly string[] {
  return [...messagesOf(tree)]
    .filter(([key]) => identicalReason(locale, key) !== "name")
    .filter(([, value]) => englishRun(icuProse(value)) !== undefined)
    .map(([key]) => `${locale}:${key}`);
}

/* -------------------------------------------------------------------------- */
/* (b) seed copy                                                               */
/* -------------------------------------------------------------------------- */

interface CopyRow {
  readonly key: string;
  readonly name: string;
  readonly descriptionMd: string;
  readonly seoTitle: string;
  readonly seoDescription: string;
}

const ENTITIES = ["products", "categories", "occasions"] as const;
type Entity = (typeof ENTITIES)[number];

/** Seed rows whose `name` is a proper name in every language, with the reason. */
const SAME_NAME: Readonly<Record<string, string>> = {
  "occasions:sant_jordi":
    "Sant Jordi is the Catalan feast's own name; German and Polish use it as it is",
};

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

/** (b) and (d) over one locale's rows of one entity. */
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
    const fields: readonly (readonly [string, string, string])[] = [
      [
        "descriptionMd",
        body(row.descriptionMd, closing),
        body(enRow.descriptionMd, enClosing),
      ],
      ["seoTitle", row.seoTitle, enRow.seoTitle],
      ["seoDescription", row.seoDescription, enRow.seoDescription],
    ];
    const names = entity === "products" ? [row.name] : [];
    for (const [field, value, enValue] of fields) {
      if (value === enValue || englishRun(value, names) !== undefined) {
        faults.push(`${id}.${field}`);
      }
    }
  }
  return faults;
}

/* -------------------------------------------------------------------------- */
/* (c) content pages and corridor guides                                       */
/* -------------------------------------------------------------------------- */

const CONTENT_DIRS = ["content/pages", "content/corridors"] as const;

/** A file's prose units: every quoted frontmatter string and every body line, markers stripped. */
function units(text: string): readonly string[] {
  const quoted = [...text.matchAll(/"((?:[^"\\]|\\.)*)"/gu)].map(
    (match) => match[1] ?? "",
  );
  const end = text.indexOf("\n---", 4);
  const bodyLines = (end === -1 ? "" : text.slice(end + 4))
    .split("\n")
    .map((line) => line.replace(/^\s*(?:#+|[-*]|\d+\.)\s+/u, "").trim());
  return [...quoted, ...bodyLines].filter((unit) => unit.length > 0);
}

/** The sentences of a unit list, four words or more: what a partial English paste carries. */
function sentencesOf(list: readonly string[]): readonly string[] {
  return list
    .flatMap((unit) => unit.split(/(?<=[.!?])\s+/u))
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.split(/\s+/u).length >= 4);
}

function contentFiles(locale: Locale): readonly string[] {
  return CONTENT_DIRS.flatMap((dir) => {
    const path = resolve(repoRoot, dir, locale);
    return existsSync(path)
      ? readdirSync(path, { recursive: true, encoding: "utf8" })
          .filter((file) => file.endsWith(".md"))
          .map((file) => `${dir}/${locale}/${file}`)
      : [];
  });
}

/**
 * (c) and (d) over one `de`/`pl` content file, against its `en` counterpart when there is one: a
 * whole unit equal to an English one, an English sentence inside a unit, and a detector run.
 */
function englishInContent(
  locale: Locale,
  file: string,
  text: string,
): readonly string[] {
  const enFile = file.replace(`/${locale}/`, "/en/");
  const enUnits = existsSync(resolve(repoRoot, enFile))
    ? units(read(enFile))
    : [];
  const own = units(text);
  const same = new Set(enUnits);
  const identical = own.filter(
    (unit) => unit.split(/\s+/u).length > 1 && same.has(unit),
  );
  const faults = identical.map((unit) => `${file}: ${unit}`);
  const rest = own.filter((unit) => !identical.includes(unit));
  for (const sentence of sentencesOf(enUnits)) {
    if (rest.some((unit) => unit.includes(sentence))) {
      faults.push(`${file}: ${sentence}`);
    }
  }
  for (const unit of own) {
    const run = englishRun(unit);
    if (run !== undefined) faults.push(`${file}: detector: ${run}`);
  }
  return [...new Set(faults)];
}

/* -------------------------------------------------------------------------- */
/* (e) the draft policy                                                        */
/* -------------------------------------------------------------------------- */

/** One key per group the amendment brought into the drafts (clause 2 of the ruling). */
const DRAFTED_NOW = [
  "consent.headline",
  "footer.reminders.consent",
  "company.operatedBy",
  "trust.price.name",
  "checkout.basket.included",
  "payments.step.totalIncluded",
  "product.vat",
  "infoPages.legal.notInForce",
  "nav.category.sympathy",
  "catalog.facet.productType.funeral",
  "occasions.date.allSaints.name",
] as const;

function policyFaults(candidate: DraftPolicy): readonly string[] {
  return [
    ...DRAFTED_NOW.filter((key) => isExcluded(candidate, key)).map(
      (key) => `excluded: ${key}`,
    ),
    ...candidate.excludedSeedRows.map((row) => `excludedSeedRows: ${row.key}`),
  ];
}

/* -------------------------------------------------------------------------- */
/* the cases                                                                   */
/* -------------------------------------------------------------------------- */

describe("T-53: the English detector (AC-53 (d))", () => {
  it.each([
    "Cookies, and what we set them for",
    "The price includes delivery and VAT",
  ])("flags %j", (text) => {
    expect(englishRun(text)).toBeDefined();
  });

  it.each([
    "Wir liefern nach Polen.",
    "Dostawa w Polsce jest wliczona.",
    "Amber Hour",
  ])("passes %j", (text) => {
    expect(englishRun(text)).toBeUndefined();
  });

  it("ignores arguments, URLs and names", () => {
    expect(
      englishRun("Siehe {the name of your order} https://example.com/the/and"),
    ).toBeUndefined();
    expect(
      englishRun("The Heart of the Garden: ein Strauß", [
        "The Heart of the Garden",
      ]),
    ).toBeUndefined();
    expect(englishRun("The Heart of the Garden: ein Strauß")).toBe(
      "The Heart of the Garden",
    );
  });
});

describe("T-53: the message catalogues (AC-53 (a), (d))", () => {
  for (const locale of LOCALES) {
    it(`${locale}: every message differs from English unless the allow-list gives a reason`, () => {
      expect(
        englishMessages(locale, readJson(`messages/${locale}.json`)),
      ).toEqual([]);
    });

    it(`${locale}: no message trips the English detector`, () => {
      expect(
        detectedMessages(locale, readJson(`messages/${locale}.json`)),
      ).toEqual([]);
    });
  }

  it("goes red when consent.headline's de value is restored to English", () => {
    const tree = readJson<Tree>("messages/de.json");
    const consent = structuredClone(tree["consent"]) as Tree;
    consent["headline"] = en.get("consent.headline");
    expect(englishMessages("de", { ...tree, consent })).toEqual([
      "de:consent.headline",
    ]);
    expect(detectedMessages("de", { ...tree, consent })).toEqual([
      "de:consent.headline",
    ]);
  });

  it("goes red when a key is missing and English fills it in", () => {
    const tree = readJson<Tree>("messages/pl.json");
    const trust = structuredClone(tree["trust"]) as Tree;
    delete (trust["price"] as Tree)["name"];
    expect(englishMessages("pl", { ...tree, trust })).toEqual([
      "pl:trust.price.name",
    ]);
  });

  it("allows only true cognates, names and placeholder-only values", () => {
    expect(identicalReason("pl", "product.vat")).toBe("same-word");
    expect(identicalReason("de", "consent.headline")).toBeUndefined();
    expect(
      identicalReason("de", "home.howItWorks.choose.body"),
    ).toBeUndefined();
    for (const locale of LOCALES) {
      for (const entry of policy.identical[locale] ?? []) {
        expect([...ALLOWED_IDENTICAL_REASONS], entry.key).toContain(
          entry.reason,
        );
      }
    }
  });
});

describe("T-53: the seed copy (AC-53 (b), (d))", () => {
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

describe("T-53: the trust pages and corridor guides (AC-53 (c), (d))", () => {
  for (const locale of LOCALES) {
    it(`${locale}: no content file carries English`, () => {
      const files = contentFiles(locale);
      expect(files.length).toBeGreaterThan(0);
      expect(
        files.flatMap((file) => englishInContent(locale, file, read(file))),
      ).toEqual([]);
    });
  }

  it("goes red when one content/pages/pl/help.md answer is restored to English", () => {
    const file = "content/pages/pl/help.md";
    const answer =
      "Yes, with care. Many hospitals do not allow flowers on wards, so check first and give the reception's address. For a funeral, put the name of the funeral home or church and the time of the service in the note to the florist.";
    expect(units(read("content/pages/en/help.md"))).toContain(answer);
    const text = read(file).replace(
      /"Tak, z wyczuciem\.[^"]*"/u,
      `"${answer}"`,
    );
    expect(text).not.toBe(read(file));
    expect(englishInContent("pl", file, text)).toEqual([
      `${file}: ${answer}`,
      `${file}: detector: so check first and give the reception's address`,
    ]);
  });
});

describe("T-53: a partial paste (AC-53 (c))", () => {
  it("goes red when one English sentence is pasted into a German answer", () => {
    const file = "content/pages/de/help.md";
    const sentence =
      "Many hospitals do not allow flowers on wards, so check first and give the reception's address.";
    const text = read(file).replace(
      /"Ja, mit Bedacht\. /u,
      `"Ja, mit Bedacht. ${sentence} `,
    );
    expect(text).not.toBe(read(file));
    expect(englishInContent("de", file, text)).toEqual([
      `${file}: ${sentence}`,
      `${file}: detector: so check first and give the reception's address`,
    ]);
  });
});

describe("T-53: the draft policy (AC-53 (e))", () => {
  it("excludes none of the copy the amendment drafts, and no seed row", () => {
    expect(policyFaults(policy)).toEqual([]);
    expect(policy.excluded).toEqual([]);
  });

  it("goes red when consent.* is put back in excluded", () => {
    const back: DraftPolicy = {
      ...policy,
      excluded: [...policy.excluded, { key: "consent.*", reason: "consent" }],
    };
    expect(policyFaults(back)).toEqual(["excluded: consent.headline"]);
  });
});
