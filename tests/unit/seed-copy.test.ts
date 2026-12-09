/**
 * The authored `en` / `en-gb` catalogue copy, the copy rules, and the catalogue half of
 * `pnpm i18n:draft` (spec 006 AC-5, T-05; TASK-073).
 *
 * T-05 asks for the failure cases first — "word count at 59/60/90/91, missing closing sentence,
 * duplicated description, banned superlative, missing `en` name — each fails with the SKU named;
 * the real dataset passes" — so the file is ordered that way: the rules against fixtures, then
 * the committed dataset against the rules, then the drafter.
 *
 * The assertions that matter most are the ones nobody would think to write:
 *
 *  - **every `de` and `pl` product row is `translationStatus: "machine", reviewed: false` with the
 *    `en` row's `sourceHash`**, which is AC-5's "never present, unreviewed and unflagged" and the
 *    reason those locales' product pages stay non-indexable (`plan/03` §6 gate 4); their category
 *    and occasion rows are **human-authored and unreviewed** since TASK-106 (spec 008 §13 Q10:
 *    a slug is never machine-drafted), with their own name and the fold of it as the slug;
 *  - **`en-gb` exists only where the British wording differs**, row by row, so a future
 *    "complete the translation" commit that copies all 139 rows fails here rather than in review;
 *  - **no two rows in the dataset share a description**, the thin-content guard of §6 that
 *    `plan/02` §4.2 names as the real ranking risk of a programmatic catalogue;
 *  - **the closing sentence of every description equals its locale's `catalog.floristSentence`**,
 *    which is what makes the one message key the only place it is worded (§7).
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { closingSentencesFor } from "../../scripts/i18n-draft.ts";
import {
  BANNED_SUPERLATIVES,
  COPY_DRAFT_LOCALES,
  COPY_SOURCE_LOCALE,
  COPY_WORD_MAX,
  COPY_WORD_MIN,
  FLORIST_SENTENCE_KEY,
  HUB_FLORIST_SENTENCE_KEY,
  SEED_COPY_ENTITIES,
  type SeedCopyFileEntity,
  asciiFoldSlug,
  bannedSuperlativesIn,
  deliveryTimingPhrasesIn,
  replaceTrailingSentence,
  trailingSentence,
  copyProblems,
  copySourceHash,
  duplicateDescriptions,
  seedCopyPath,
  stripFloristSentence,
  wordCount,
  withFloristSentence,
} from "../../seed/copy.ts";
import {
  draftCopyLocale,
  echoCopyDraftProvider,
  formatCopyDraftReport,
  readCopyFile,
  restampCopyLocale,
  syncCopyLocale,
} from "../../seed/copy-draft.ts";
import { SeedCopySchema } from "../../seed/schema/copy.ts";
import { copyFileSchema } from "../../seed/schema/files.ts";
import { ledgerMeta, messageApproval } from "./support/approval.ts";

const repoRoot = resolve(__dirname, "../..");

const messages = JSON.parse(
  readFileSync(join(repoRoot, "messages/en.json"), "utf8"),
) as { catalog: { floristSentence: string; hubFloristSentence: string } };
const meta = ledgerMeta("en") as Record<
  string,
  {
    retained?: boolean;
    reviewed?: boolean;
    source?: string;
    reviewedBy?: string;
    reviewedAt?: string;
  }
>;
const SENTENCE = messages.catalog.floristSentence;
/** `de`'s own closing sentence, authored by TASK-106 (human, unreviewed) so German intros close in German. */
const DE_CATALOG = (
  JSON.parse(readFileSync(join(repoRoot, "messages/de.json"), "utf8")) as {
    catalog: { floristSentence: string; hubFloristSentence: string };
  }
).catalog;
const DE_SENTENCE = DE_CATALOG.floristSentence;
/** The hub intros' closing sentence (spec 006 §14 A-orchestrator-2026-12-09b). */
const HUB_SENTENCE = messages.catalog.hubFloristSentence;
/** `en`'s two closing sentences, and `de`'s. */
const EN_CLOSING = { product: SENTENCE, hub: HUB_SENTENCE } as const;
/**
 * `en-gb` overrides that are `reviewed: true` and whose English B2 moved: never restamped, so they
 * keep their old `sourceHash` until the orchestrator re-records them (TASK-269 carry-forward).
 */
const REREVIEW_269: ReadonlySet<string> = new Set(["occasion:apology"]);
const DE_CLOSING = {
  product: DE_SENTENCE,
  hub: DE_CATALOG.hubFloristSentence,
} as const;

const products = JSON.parse(
  readFileSync(join(repoRoot, "seed/data/products.json"), "utf8"),
) as { rows: { sku: string; name: string; slug: string }[] };
const categories = JSON.parse(
  readFileSync(join(repoRoot, "seed/data/categories.json"), "utf8"),
) as { rows: { key: string }[] };
const occasions = JSON.parse(
  readFileSync(join(repoRoot, "seed/data/occasions.json"), "utf8"),
) as { rows: { key: string }[] };

function rowsOf(locale: string, entity: SeedCopyFileEntity) {
  const rows = readCopyFile(repoRoot, locale, entity);
  if (rows === undefined) {
    throw new Error(`missing ${seedCopyPath(locale, entity)}`);
  }
  return rows;
}

function allRows(locale: string) {
  return SEED_COPY_ENTITIES.flatMap((entity) => rowsOf(locale, entity));
}

/**
 * The `en` rows and message key whose wording moved to the present tense on 2026-10-04 (spec 004
 * §14 A22 open item (iii), founder: "yes use present tense"; TASK-179). The founder attested the
 * exact strings himself with `record-approval-179` at 2026-10-04T18:02:20Z (TASK-192), so each
 * carries his record, byte for byte, over the source hash he read; nothing else in the `en` copy
 * does.
 */
const FOUNDER_179_REVIEWED_BY =
  "founder, 2026-10-04: ran record-approval-179.py after reading the exact text it printed (tense decision in chat: 'yes use present tense')";
const FOUNDER_179_REVIEWED_AT = "2026-10-04T18:02:20Z";
const FOUNDER_179_SENTENCE =
  "Every order is made by hand and delivered in person by our florist in the recipient's city.";
const FOUNDER_179_ROWS: ReadonlyMap<string, string> = new Map([
  [
    "product:FO-BQ-001",
    "ed3bffb8a10064fb03b67610fd29da5c1d95059dacc076e64377aefd04de9b2a",
  ],
  [
    "product:FO-BQ-003",
    "3e8df8c0df83d97dbfd2530aa602f681685426e1dc8dfcd589bb0f76be324d6c",
  ],
]);

/** A valid product row, so each fixture can break exactly one rule. */
function fixture(overrides: Record<string, unknown> = {}) {
  const body = `${"stem ".repeat(50).trim()}.`;
  const descriptionMd = withFloristSentence(body, SENTENCE);
  const row = {
    entity: "product",
    key: "FO-BQ-001",
    locale: "en",
    name: "Amber Hour",
    slug: "amber-hour",
    descriptionMd,
    translationStatus: "human",
    reviewed: true,
    reviewedBy: "founder",
    reviewedAt: "2026-09-09T00:00:00Z",
    sourceHash: "0".repeat(64),
    ...overrides,
  };
  return SeedCopySchema.parse(row);
}

/** A description of exactly `words` words that still ends with the closing sentence. */
function ofWords(words: number) {
  const sentenceWords = wordCount(SENTENCE);
  const body = "stem ".repeat(words - sentenceWords).trim();
  const description = withFloristSentence(body, SENTENCE);
  expect(wordCount(description)).toBe(words);
  return description;
}

const context = {
  closingSentences: EN_CLOSING,
  file: "copy/en/products.json",
  source: true,
};

const FOUNDER_226 =
  /^founder, \d{4}-\d{2}-\d{2}: ran record-approval-226\.py after reading the exact text it printed$/u;

/**
 * Spec 003 A-founder-2026-10-31a clause 2: the orchestrator records the approval under the
 * founder's delegation, with the builder's script, and never claims the founder read the text.
 */
const DELEGATED_31A =
  /^founder \(delegated\), \d{4}-\d{2}-\d{2}: recorded by the orchestrator with record-approval-\d+\.py under the founder's blanket approval of 2026-10-31 .*; the founder did not read this text$/u;

/**
 * TASK-243 (spec 006 §14 A-founder-2026-10-15a): every product row (its `seoTitle` became
 * "{name}: {descriptor}") and the category and occasion rows whose head copy lost an em dash.
 * Unreviewed and unattributed until the orchestrator's delegated record attests the exact text.
 */
const AWAITING_243_ROWS: ReadonlySet<string> = new Set([
  "category:bouquet",
  "category:arrangement",
  "category:plant",
  "category:gift_set",
  "category:romance",
  "category:apology",
  "category:roses",
  "category:tulips",
  "category:lilies",
  "category:peonies",
  "occasion:housewarming",
  "occasion:womens_day",
  "occasion:all_saints",
  "occasion:sant_jordi",
  "occasion:fete_des_grands_meres",
  "occasion:muguet",
  "occasion:omatag",
  "occasion:17_mai",
]);
const awaiting243 = (id: string): boolean =>
  id.startsWith("product:") || AWAITING_243_ROWS.has(id);

/**
 * TASK-430 and TASK-318 (spec 004 §14 A-orchestrator-2026-11-01a, spec 008 AC-77): the category
 * and occasion rows whose description lost an em dash. Unreviewed and unattributed until the
 * record run of record-approval-428.py attests the exact text.
 */
const AWAITING_430: ReadonlySet<string> = new Set([
  "category:anniversary",
  "category:congratulations",
  "category:sympathy",
  "occasion:apology",
  "occasion:easter",
  "occasion:grandparents_day",
  "occasion:name_day",
  "occasion:retirement",
]);

/**
 * TASK-534 (QA-09): rows that named a stem count no longer on sale and were reviewed under
 * TASK-073. They ship `reviewed: false` with the true counts until an approval run records them.
 */
const AWAITING_534: ReadonlySet<string> = new Set([
  "category:gerberas",
  "category:mixed",
  "category:sunflowers",
  "occasion:romance",
]);

const RECORD_428 =
  /^founder \(delegated\), \d{4}-\d{2}-\d{2}: .*record-approval-428\.py/u;

/** TASK-226: the rows reworded to the founder's relay-copy batches of 2026-10-14 and 2026-10-15. */
const AWAITING_226: ReadonlySet<string> = new Set([
  "category:funeral",
  "category:get_well",
  "category:gift_set",
  "category:lilies",
  "category:orchids",
  "category:peonies",
  "category:tulips",
  "occasion:anniversary",
  "occasion:get_well",
  "occasion:just_because",
  "occasion:sant_jordi",
  "occasion:valentines",
  "occasion:wedding",
  "product:FO-AR-001",
  "product:FO-AR-004",
  "product:FO-AR-005",
  "product:FO-AR-007",
  "product:FO-AR-010",
  "product:FO-AR-013",
  "product:FO-AR-014",
  "product:FO-BQ-004",
  "product:FO-BQ-005",
  "product:FO-BQ-010",
  "product:FO-BQ-011",
  "product:FO-BQ-014",
  "product:FO-BQ-017",
  "product:FO-BQ-019",
  "product:FO-BQ-020",
  "product:FO-BQ-023",
  "product:FO-BQ-024",
  "product:FO-BQ-025",
  "product:FO-BQ-026",
  "product:FO-BQ-031",
  "product:FO-BQ-034",
  "product:FO-BQ-038",
  "product:FO-FN-001",
  "product:FO-FN-003",
  "product:FO-FN-004",
  "product:FO-FN-005",
  "product:FO-FN-006",
  "product:FO-FN-008",
  "product:FO-FN-009",
  "product:FO-FN-010",
  "product:FO-GS-001",
  "product:FO-GS-002",
  "product:FO-GS-003",
  "product:FO-GS-004",
  "product:FO-GS-005",
  "product:FO-GS-006",
  "product:FO-GS-007",
  "product:FO-GS-008",
  "product:FO-GS-009",
  "product:FO-GS-010",
  "product:FO-GS-011",
  "product:FO-GS-012",
  "product:FO-PT-001",
  "product:FO-PT-002",
]);

describe("T-05: the copy rules fail on the cases spec 006 §2.3 rule 6 names", () => {
  it.each([
    [COPY_WORD_MIN - 1, true],
    [COPY_WORD_MIN, false],
    [COPY_WORD_MAX, false],
    [COPY_WORD_MAX + 1, true],
  ])("a %i-word description fails: %s", (words, fails) => {
    const problems = copyProblems(
      [fixture({ descriptionMd: ofWords(words) })],
      context,
    );
    const wordProblems = problems.filter(
      (problem) => problem.rule === "wordCount",
    );
    expect(wordProblems.length > 0).toBe(fails);
    if (fails) {
      expect(wordProblems[0]?.key).toBe("FO-BQ-001");
      expect(wordProblems[0]?.message).toContain(String(words));
      expect(wordProblems[0]?.file).toBe("copy/en/products.json");
    }
  });

  it("fails a description that does not end with the local-florist sentence", () => {
    const problems = copyProblems(
      [
        fixture({
          descriptionMd: `${ofWords(70)} Delivered by our own drivers.`,
        }),
      ],
      context,
    );
    expect(problems.map((problem) => problem.rule)).toContain(
      "floristSentence",
    );
    expect(
      problems.find((problem) => problem.rule === "floristSentence")?.message,
    ).toContain(FLORIST_SENTENCE_KEY);
  });

  it("fails a description sharing its text with another product, naming both keys", () => {
    const shared = ofWords(70);
    const duplicates = duplicateDescriptions([
      fixture({ key: "FO-BQ-001", descriptionMd: shared }),
      fixture({ key: "FO-BQ-002", descriptionMd: shared }),
      fixture({ key: "FO-BQ-003", descriptionMd: ofWords(71) }),
    ]);
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.keys).toEqual([
      "product:FO-BQ-001",
      "product:FO-BQ-002",
    ]);
  });

  it.each(BANNED_SUPERLATIVES.map((term) => [term]))(
    "fails a description using `%s`",
    (term) => {
      const problems = copyProblems(
        [
          fixture({
            descriptionMd: withFloristSentence(
              `The ${term} bouquet we make. ${"stem ".repeat(45).trim()}`,
              SENTENCE,
            ),
          }),
        ],
        context,
      );
      const superlative = problems.find(
        (problem) => problem.rule === "superlative",
      );
      expect(superlative?.message).toContain(term);
      expect(superlative?.key).toBe("FO-BQ-001");
    },
  );

  it("does not fire on a word that merely contains a banned term", () => {
    expect(bannedSuperlativesIn("bestseller perfectly imperfect")).toEqual([]);
    expect(bannedSuperlativesIn("the best we have")).toEqual(["best"]);
  });

  it("rejects a row with no name at the schema boundary", () => {
    expect(() => fixture({ name: "" })).toThrow();
    expect(
      copyProblems([{ ...fixture(), name: " " }], context).map(
        (problem) => problem.rule,
      ),
    ).toContain("name");
  });

  it("fails a slug that is not the ASCII fold of its name (AC-7)", () => {
    const problems = copyProblems(
      [fixture({ name: "Kraków Spring", slug: "krakow-wiosna" })],
      context,
    );
    const slug = problems.find((problem) => problem.rule === "slug");
    expect(slug?.message).toContain("krakow-spring");
  });

  it("folds names to slugs the way `plan/02` §4 requires", () => {
    expect(asciiFoldSlug("Kraków Spring")).toBe("krakow-spring");
    expect(asciiFoldSlug("Wrocław Light")).toBe("wroclaw-light");
    // German umlauts fold to ae/oe/ue (spec 008 §14 A12), ß to ss — the shipped `anlaesse`.
    expect(asciiFoldSlug("Blumensträuße")).toBe("blumenstraeusse");
    expect(asciiFoldSlug("Maiglöckchen zum 1. Mai")).toBe(
      "maigloeckchen-zum-1-mai",
    );
    expect(asciiFoldSlug("Grüße")).toBe("gruesse");
    expect(asciiFoldSlug("ÄÖÜ")).toBe("aeoeue");
    expect(asciiFoldSlug("Valentine's Day")).toBe("valentines-day");
    expect(asciiFoldSlug("All Saints' Day")).toBe("all-saints-day");
    expect(asciiFoldSlug("Amber Hour + Chocolates")).toBe(
      "amber-hour-chocolates",
    );
  });

  it("fails a machine draft that claims to be reviewed (AC-5)", () => {
    expect(() =>
      SeedCopySchema.parse({
        ...fixture(),
        locale: "de",
        translationStatus: "machine",
        reviewed: true,
      }),
    ).toThrow(/machine draft/u);
  });

  it("fails a row whose entity or locale disagrees with its file", () => {
    const file = {
      version: 1,
      source: "seed",
      entity: "copy_product",
      origin: "authored",
      locale: "en",
      rows: [
        fixture({
          entity: "category",
          key: "roses",
          slug: "roses",
          name: "Roses",
        }),
      ],
    };
    const parsed = copyFileSchema("product").safeParse(file);
    expect(parsed.success).toBe(false);
    const wrongLocale = copyFileSchema("product").safeParse({
      ...file,
      rows: [fixture({ locale: "de" })],
    });
    expect(wrongLocale.success).toBe(false);
  });
});

describe("AC-5: the committed `en` copy passes every rule", () => {
  it("covers every product, category and occasion exactly once", () => {
    expect(rowsOf("en", "product").map((row) => row.key)).toEqual(
      products.rows.map((row) => row.sku),
    );
    expect(rowsOf("en", "category").map((row) => row.key)).toEqual(
      categories.rows.map((row) => row.key),
    );
    expect(rowsOf("en", "occasion").map((row) => row.key)).toEqual(
      occasions.rows.map((row) => row.key),
    );
    expect(rowsOf("en", "product")).toHaveLength(84);
  });

  it("reports no problem from the rules of §2.3 rule 6", () => {
    for (const entity of SEED_COPY_ENTITIES) {
      expect(
        copyProblems(rowsOf("en", entity), {
          closingSentences: EN_CLOSING,
          file: seedCopyPath("en", entity),
          source: true,
        }),
      ).toEqual([]);
    }
  });

  it("shares no description, title or meta description between two rows", () => {
    expect(duplicateDescriptions(allRows("en"))).toEqual([]);
    for (const field of ["seoTitle", "seoDescription"] as const) {
      const values = allRows("en").map((row) => row[field]);
      expect(new Set(values).size).toBe(values.length);
    }
  });

  it("keeps every description inside the 60–90-word band", () => {
    const counts = allRows("en").map((row) =>
      wordCount(row.descriptionMd ?? ""),
    );
    expect(Math.min(...counts)).toBeGreaterThanOrEqual(COPY_WORD_MIN);
    expect(Math.max(...counts)).toBeLessThanOrEqual(COPY_WORD_MAX);
  });

  it("uses the product's authored slug, which is the fold of its authored name", () => {
    const bySku = new Map(products.rows.map((row) => [row.sku, row]));
    for (const row of rowsOf("en", "product")) {
      expect(row.slug).toBe(bySku.get(row.key)?.slug);
      expect(row.name).toBe(bySku.get(row.key)?.name);
    }
  });

  it("keeps slugs unique across products, categories and occasions in one locale (AC-7)", () => {
    const slugs = allRows("en").map((row) => row.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("records a reviewer and a date on every authored row", () => {
    const attested: string[] = [];
    const awaiting: string[] = [];
    const awaitingHead: string[] = [];
    const awaitingBody: string[] = [];
    const awaitingStems: string[] = [];
    for (const row of allRows("en")) {
      expect(row.translationStatus).toBe("human");
      expect(row.sourceHash).toBe(copySourceHash(row));
      if (awaiting243(`${row.entity}:${row.key}`)) {
        // TASK-243's head copy: attested only by the orchestrator's delegated record.
        awaitingHead.push(`${row.entity}:${row.key}`);
        if (row.reviewed) {
          expect(row.reviewedBy, row.key).toMatch(DELEGATED_31A);
        } else {
          expect(row.reviewedBy, row.key).toBeUndefined();
        }
        continue;
      }
      if (AWAITING_226.has(`${row.entity}:${row.key}`)) {
        // Reworded to the founder's approved text of 2026-10-14 (TASK-226): unreviewed and
        // unattributed until his own record run, then attested by it.
        awaiting.push(`${row.entity}:${row.key}`);
        if (row.reviewed) {
          // Only the founder's own record-approval-226 run may attest it.
          expect(row.reviewedBy, row.key).toMatch(FOUNDER_226);
        } else {
          expect(row.reviewedBy, row.key).toBeUndefined();
        }
        continue;
      }
      if (AWAITING_430.has(`${row.entity}:${row.key}`)) {
        awaitingBody.push(`${row.entity}:${row.key}`);
        if (row.reviewed) {
          expect(row.reviewedBy, row.key).toMatch(RECORD_428);
        } else {
          expect(row.reviewedBy, row.key).toBeUndefined();
        }
        continue;
      }
      if (AWAITING_534.has(`${row.entity}:${row.key}`)) {
        awaitingStems.push(`${row.entity}:${row.key}`);
        if (!row.reviewed) expect(row.reviewedBy, row.key).toBeUndefined();
        continue;
      }
      const attestedHash = FOUNDER_179_ROWS.get(`${row.entity}:${row.key}`);
      if (attestedHash !== undefined) {
        // Reworded, then attested by the founder over exactly the text this hash names.
        attested.push(`${row.entity}:${row.key}`);
        expect(row.reviewed, row.key).toBe(true);
        expect(row.reviewedBy, row.key).toBe(FOUNDER_179_REVIEWED_BY);
        expect(row.reviewedAt, row.key).toBe(FOUNDER_179_REVIEWED_AT);
        expect(row.sourceHash, row.key).toBe(attestedHash);
        continue;
      }
      expect(row.reviewed, row.key).toBe(true);
      expect(row.reviewedBy).toMatch(/TASK-073/u);
      expect(row.reviewedAt).toBe("2026-09-09T00:00:00Z");
    }
    // FO-BQ-001 and FO-BQ-003 (TASK-179's attested rows) are products, so TASK-243 changed them too.
    expect(attested.sort()).toEqual([]);
    expect(awaiting.sort()).toEqual(
      [...AWAITING_226].filter((id) => !awaiting243(id)).sort(),
    );
    expect(awaitingHead).toHaveLength(84 + 10 + 8);
    expect(awaitingBody.sort()).toEqual([...AWAITING_430].sort());
    expect(awaitingStems.sort()).toEqual([...AWAITING_534].sort());
  });

  it("stays inside the SEO field limits", () => {
    for (const row of allRows("en")) {
      expect(row.seoTitle?.length ?? 0).toBeLessThanOrEqual(70);
      expect(row.seoDescription?.length ?? 0).toBeLessThanOrEqual(180);
      expect(row.seoTitle).toBeDefined();
      expect(row.seoDescription).toBeDefined();
    }
  });

  it("carries no personal data, no third-party mark and no forbidden vocabulary", () => {
    // The whole-dataset scan with the JSON path is `pnpm seed:check`'s (AC-9, TASK-075); this is
    // the copy half of it, over the text this task authored.
    const marks =
      /interflora|euroflorist|floraqueen|bloom\s*&?\s*wild|1-?800-?flowers|internetflorist|fleurop|blume2000|teleflora/iu;
    const voice =
      /(?<![a-z])(relay|corridor|partner|third party|network)(?![a-z])/iu;
    for (const row of allRows("en")) {
      const blob = `${row.name} ${row.descriptionMd ?? ""} ${row.seoTitle ?? ""} ${row.seoDescription ?? ""}`;
      expect(blob).not.toContain("@");
      expect(blob).not.toMatch(/\+\d{7,}/u);
      expect(blob).not.toMatch(/\b\d{2}-\d{3}\b/u);
      expect(blob).not.toMatch(marks);
      expect(blob).not.toMatch(voice);
    }
  });

  it("ends every description with its entity's message key sentence", () => {
    for (const row of allRows("en")) {
      expect(
        row.descriptionMd?.endsWith(
          row.entity === "product" ? SENTENCE : HUB_SENTENCE,
        ),
        `${row.entity}:${row.key}`,
      ).toBe(true);
    }
    // The sentence is authored once, in the catalogue, and is not a literal in any component. Its
    // present-tense wording is the exact string the founder attested on 2026-10-04 (TASK-192).
    expect(SENTENCE).toBe(FOUNDER_179_SENTENCE);
    expect(meta[FLORIST_SENTENCE_KEY]?.source).toBe("human");
    expect(meta[FLORIST_SENTENCE_KEY]?.reviewed).toBe(true);
    expect(meta[FLORIST_SENTENCE_KEY]?.reviewedBy).toBe(
      FOUNDER_179_REVIEWED_BY,
    );
    expect(meta[FLORIST_SENTENCE_KEY]?.reviewedAt).toBe(
      FOUNDER_179_REVIEWED_AT,
    );
  });
});

describe("AC-5: `en-gb` ships only as differing overrides", () => {
  it("holds a subset of the `en` keys, each differing from its source", () => {
    for (const entity of SEED_COPY_ENTITIES) {
      const source = new Map(rowsOf("en", entity).map((row) => [row.key, row]));
      const overrides = readCopyFile(repoRoot, "en-gb", entity) ?? [];
      expect(overrides.length).toBeLessThan(source.size);
      for (const row of overrides) {
        const en = source.get(row.key);
        expect(en).toBeDefined();
        expect(row.translationStatus).toBe("human");
        // The whole point: an override that says nothing new is noise (spec 003 §13 Q5).
        expect([
          row.name !== en?.name,
          row.descriptionMd !== en?.descriptionMd,
          row.seoTitle !== en?.seoTitle,
          row.seoDescription !== en?.seoDescription,
        ]).toContain(true);
        // It is the *English* row it is drifting from, so it stores the English hash, except a
        // reviewed override whose English B2 moved: the restamp never touches a reviewed row
        // (ruling of 2026-12-09, TASK-269), so it carries its old hash until it is re-recorded.
        const hash = en === undefined ? "" : copySourceHash(en);
        if (REREVIEW_269.has(`${entity}:${row.key}`)) {
          expect(row.reviewed).toBe(true);
          expect(row.sourceHash).not.toBe(hash);
          expect(row.descriptionMd?.endsWith(HUB_SENTENCE)).toBe(true);
        } else {
          expect(row.sourceHash, `${entity}:${row.key}`).toBe(hash);
        }
      }
    }
  });

  it("is a spelling override, not a rewrite: British forms only", () => {
    const overrides = SEED_COPY_ENTITIES.flatMap(
      (entity) => readCopyFile(repoRoot, "en-gb", entity) ?? [],
    );
    expect(overrides.length).toBeGreaterThan(0);
    for (const row of overrides) {
      const blob = `${row.descriptionMd ?? ""} ${row.seoTitle ?? ""} ${row.seoDescription ?? ""}`;
      expect(blob).not.toMatch(/apologiz|centerpiece|organiz/u);
    }
  });
});

describe("AC-5: `de` and `pl` are flagged and unreviewed — product rows drafted, listing rows authored", () => {
  it.each(COPY_DRAFT_LOCALES.map((locale) => [locale]))(
    "%s carries the review triple on every row",
    (locale) => {
      for (const entity of SEED_COPY_ENTITIES) {
        const source = new Map(
          rowsOf(COPY_SOURCE_LOCALE, entity).map((row) => [row.key, row]),
        );
        const rows = rowsOf(locale, entity);
        expect(rows.map((row) => row.key)).toEqual([...source.keys()]);
        for (const row of rows) {
          const en = source.get(row.key);
          expect(row.reviewed).toBe(false);
          expect(row.reviewedBy).toBeUndefined();
          expect(row.reviewedAt).toBeUndefined();
          expect(row.sourceHash).toBe(
            en === undefined ? "" : copySourceHash(en),
          );
          if (entity === "product") {
            expect(row.translationStatus).toBe("machine");
            // Names and slugs are never machine-written (§13 Q2, `plan/03` §5).
            expect(row.name).toBe(en?.name);
            expect(row.slug).toBe(en?.slug);
          } else {
            // Spec 008 §13 Q10 (TASK-106): a category or occasion URL is authored by hand in the
            // locale's own words and is the fold of its own name, never the English one.
            expect(row.translationStatus).toBe("human");
            expect(row.slug).toBe(asciiFoldSlug(row.name));
            // Sant Jordi is a Catalan proper noun and keeps its name in every language.
            if (row.key !== "sant_jordi") {
              expect(row.name, `${locale} ${row.key}`).not.toBe(en?.name);
              expect(row.slug, `${locale} ${row.key}`).not.toBe(en?.slug);
            }
          }
        }
      }
    },
  );
});

describe("AC-5: the drafter is deterministic, protective and refuses the source locale", () => {
  function sandbox() {
    const root = mkdtempSync(join(tmpdir(), "fo-copy-"));
    cpSync(join(repoRoot, "seed/data/copy"), join(root, "seed/data/copy"), {
      recursive: true,
    });
    return root;
  }

  it("produces the committed bytes again — a re-run is a no-op", () => {
    expect(DE_SENTENCE).not.toBe(SENTENCE);
    const report = draftCopyLocale({
      root: repoRoot,
      locale: "de",
      closingSentences: DE_CLOSING,
      sourceClosingSentences: EN_CLOSING,
      dryRun: true,
    });
    expect(report.files).toHaveLength(SEED_COPY_ENTITIES.length);
    for (const file of report.files) {
      expect(file.changed).toBe(false);
      expect(file.written).toBe(false);
      expect(file.contents).toBe(
        readFileSync(join(repoRoot, "seed/data", file.path), "utf8"),
      );
    }
  });

  it("writes nothing at all with `--dry-run`", () => {
    const root = sandbox();
    const before = readFileSync(
      join(root, "seed/data", seedCopyPath("de", "product")),
      "utf8",
    );
    writeFileSync(
      join(root, "seed/data", seedCopyPath("de", "product")),
      before.replace('"machine"', '"machine"'),
      "utf8",
    );
    draftCopyLocale({
      root,
      locale: "pl",
      closingSentences: EN_CLOSING,
      sourceClosingSentences: EN_CLOSING,
      dryRun: true,
    });
    expect(
      readFileSync(
        join(root, "seed/data", seedCopyPath("de", "product")),
        "utf8",
      ),
    ).toBe(before);
  });

  it("keeps a reviewer's row, reports it stale when the English moved, and never re-drafts it", () => {
    const root = sandbox();
    const path = join(root, "seed/data", seedCopyPath("de", "product"));
    const file = JSON.parse(readFileSync(path, "utf8")) as {
      rows: Record<string, unknown>[];
    };
    file.rows[0] = {
      ...file.rows[0],
      descriptionMd: `${"Rosenstrauss ".repeat(3).trim()} ${SENTENCE}`,
      translationStatus: "human",
      reviewed: true,
      reviewedBy: "native reviewer",
      reviewedAt: "2026-09-09T00:00:00Z",
      sourceHash: "1".repeat(64),
    };
    writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`, "utf8");

    const report = draftCopyLocale({
      root,
      locale: "de",
      closingSentences: EN_CLOSING,
      sourceClosingSentences: EN_CLOSING,
    });
    const productFile = report.files.find((entry) =>
      entry.path.endsWith("products.json"),
    );
    expect(productFile?.outcomes[0]).toEqual({
      key: "FO-BQ-001",
      action: "stale",
    });
    const written = JSON.parse(readFileSync(path, "utf8")) as {
      rows: { translationStatus: string; descriptionMd: string }[];
    };
    expect(written.rows[0]?.translationStatus).toBe("human");
    expect(written.rows[0]?.descriptionMd).toContain("Rosenstrauss");
  });

  it("re-flows the closing sentence of every locale from one message edit (`--sync-copy`)", () => {
    const root = sandbox();
    const reworded =
      "Kwiaty przygotowuje nasza kwiaciarnia w miescie odbiorcy.";
    for (const locale of ["en", "en-gb", "pl"]) {
      syncCopyLocale({
        root,
        locale,
        closingSentences: { product: reworded, hub: reworded },
      });
    }
    for (const locale of ["en", "en-gb", "pl"]) {
      for (const entity of SEED_COPY_ENTITIES) {
        for (const row of readCopyFile(root, locale, entity) ?? []) {
          expect(row.descriptionMd?.endsWith(reworded)).toBe(true);
          expect(row.descriptionMd).not.toContain(SENTENCE);
        }
      }
    }
    // Idempotent: a second run is a no-op, and the body before the sentence is untouched.
    const second = syncCopyLocale({
      root,
      locale: "pl",
      closingSentences: { product: reworded, hub: reworded },
    });
    expect(second.files.every((file) => !file.changed)).toBe(true);
    const first = readCopyFile(root, "en", "product")?.[0];
    expect(first?.descriptionMd).toContain("Orange roses hand-tied");
  });

  it("replaces only the last sentence", () => {
    expect(replaceTrailingSentence("One. Two. Three.", "Four.")).toBe(
      "One. Two. Four.",
    );
    expect(trailingSentence("One. Two. Three.")).toBe("Three.");
    expect(replaceTrailingSentence("Four.", "Four.")).toBe("Four.");
  });

  it("refuses to draft the source locale", () => {
    expect(() =>
      draftCopyLocale({
        root: repoRoot,
        locale: COPY_SOURCE_LOCALE,
        closingSentences: EN_CLOSING,
        sourceClosingSentences: EN_CLOSING,
        dryRun: true,
      }),
    ).toThrow(/authored, never drafted/u);
  });

  it("drafts the dataset from the same command as the messages", () => {
    // The CLI contract of spec 006 §7: one command, both catalogues, no network.
    const output = execFileSync(
      process.execPath,
      [join(repoRoot, "scripts/i18n-draft.ts"), "--locale", "pl", "--dry-run"],
      { cwd: repoRoot, encoding: "utf8" },
    );
    expect(output).toContain(seedCopyPath("pl", "product"));
    expect(output).toContain(FLORIST_SENTENCE_KEY);
    expect(output).toContain("non-indexable");
  });
});

describe("spec 006 §14 A4: copy states no delivery timing, in any locale", () => {
  /**
   * The class of error `/review 41` caught: an apology page that claimed "next working day in
   * most cities we cover" when no lead-time data exists anywhere in the repository
   * (`src/config/countries.ts` deliberately carries no `delivery_days`). The cutoff and
   * next-available-date sentence is spec 009's server-rendered per-country block; copy may only
   * point at it. This test is the reason the claim cannot come back — including through a machine
   * draft, which is why it runs over every locale and not just the source.
   */
  const locales = [COPY_SOURCE_LOCALE, "en-gb", ...COPY_DRAFT_LOCALES];

  it.each(locales.map((locale) => [locale]))(
    "%s carries no lead time, next-day, same-day or punctuality claim in any copy field",
    (locale) => {
      const offences: string[] = [];
      for (const entity of SEED_COPY_ENTITIES) {
        for (const row of readCopyFile(repoRoot, locale, entity) ?? []) {
          for (const field of [
            "name",
            "descriptionMd",
            "seoTitle",
            "seoDescription",
          ] as const) {
            const value = row[field];
            if (value === undefined) continue;
            for (const phrase of deliveryTimingPhrasesIn(value)) {
              offences.push(
                `${seedCopyPath(locale, entity)} ${row.key}.${field}: \`${phrase}\``,
              );
            }
          }
        }
      }
      expect(offences).toEqual([]);
    },
  );

  it("fires on each phrase the amendment names", () => {
    for (const claim of [
      "Next working day in most cities we cover.",
      "A free handwritten card, next-day in most cities.",
      "Ordered before noon, delivered the same day.",
      "Same-day delivery in seven countries.",
      "We will not deliver early or late.",
      "Delivered within 24 hours.",
      "A lead time of two days applies.",
    ]) {
      expect(deliveryTimingPhrasesIn(claim)).not.toEqual([]);
    }
  });

  it("leaves the permitted pointer form and innocent prose alone", () => {
    for (const allowed of [
      // The replacement pattern the dataset now uses, 138 rows over.
      "Order by the cutoff shown for the destination and it arrives on the date you pick.",
      "Christmas cutoffs are earlier than at any other time except All Saints'.",
      // `or late` must not fire inside "f-or late" (FO-BQ-025 ships this sentence).
      "Sunflowers with orange spray roses, tied for late summer and autumn.",
      "Twelve or twenty-four stems on the same page.",
    ]) {
      expect(deliveryTimingPhrasesIn(allowed)).toEqual([]);
    }
  });
});

describe("spec 006 §7: the `media.*` and catalogue message keys exist and are flagged", () => {
  const KEYS = [
    "media.provenance.aiExample",
    // `media.placeholder.*` was deleted: the placeholder box carries no words (spec 043 §5.3 F, §7,
    // AC-14; TASK-290), asserted below.
    "media.watermark.demoSample",
    "a11y.media.gallery",
    "a11y.media.imageOfCount",
    "catalog.floristSentence",
    "catalog.descriptor.name",
    "catalog.descriptor.form.bouquet",
    "catalog.descriptor.form.arrangement",
    "catalog.descriptor.form.plant",
    "catalog.descriptor.form.funeral",
    "catalog.descriptor.form.giftSet",
    "catalog.descriptor.flower.roses",
    "catalog.descriptor.flower.mixed",
    "catalog.descriptor.flower.seasonal",
  ] as const;

  const flat = (
    tree: unknown,
    prefix = "",
    into: Record<string, string> = {},
  ): Record<string, string> => {
    if (typeof tree !== "object" || tree === null) return into;
    for (const [key, value] of Object.entries(tree)) {
      const path = prefix === "" ? key : `${prefix}.${key}`;
      if (typeof value === "string") into[path] = value;
      else flat(value, path, into);
    }
    return into;
  };
  const catalogue = flat(messages);

  it.each(KEYS.map((key) => [key]))("`%s` is authored and retained", (key) => {
    expect(catalogue[key]).toBeDefined();
    expect(meta[key]?.retained).toBe(true);
    // `catalog.descriptor.name` became "{name}: {descriptor}" (TASK-243) and waits for the
    // founder's own `record-approval-batch5.py` run; every other key here stays reviewed.
    const recorded =
      /^founder, \d{4}-\d{2}-\d{2}: ran record-approval-batch5\.py /u.test(
        meta[key]?.reviewedBy ?? "",
      );
    expect(meta[key]?.reviewed).toBe(
      key !== "catalog.descriptor.name" || recorded,
    );
  });

  it("has no `media.placeholder.*` key and no meta row for one (spec 043 §7, AC-14)", () => {
    expect(
      Object.keys(catalogue).filter((key) =>
        key.startsWith("media.placeholder."),
      ),
    ).toEqual([]);
    expect(
      Object.keys(meta).filter((key) => key.startsWith("media.placeholder.")),
    ).toEqual([]);
  });

  it("speaks in the first person and never says `relay`, `partner` or `network`", () => {
    for (const key of KEYS) {
      expect(catalogue[key]).not.toMatch(
        /(?<![a-z])(relay|corridor|partner|third party|network)(?![a-z])/iu,
      );
    }
    expect(catalogue["media.provenance.aiExample"]).toContain("our florist");
    expect(catalogue[FLORIST_SENTENCE_KEY]).toContain("our florist");
  });

  it("resolves every product tier's `labelKey` (spec 002 §7)", () => {
    const tiers = JSON.parse(
      readFileSync(join(repoRoot, "seed/data/product-tiers.json"), "utf8"),
    ) as { rows: { tiers: { labelKey: string }[] }[] };
    for (const group of tiers.rows) {
      for (const tier of group.tiers) {
        expect(catalogue[tier.labelKey]).toBeDefined();
      }
    }
  });

  it("has a descriptor form for every seeded product type and a noun for every flower", () => {
    const facets = JSON.parse(
      readFileSync(join(repoRoot, "seed/data/taxonomy.json"), "utf8"),
    ) as { facets: { flowerType: string[] } };
    for (const flower of facets.facets.flowerType) {
      expect(catalogue[`catalog.descriptor.flower.${flower}`]).toBeDefined();
    }
    for (const form of [
      "bouquet",
      "arrangement",
      "plant",
      "funeral",
      "giftSet",
    ]) {
      expect(catalogue[`catalog.descriptor.form.${form}`]).toBeDefined();
    }
  });
});

/* -------------------------------------------------------------------------- */
/* Spec 006 §14 A-orchestrator-2026-12-09b (TASK-269): T-34 and T-35.          */
/* -------------------------------------------------------------------------- */

/** B2, approved verbatim by the founder on 2026-10-04 (spec 004 §14 A23 clause 6). */
const B2 =
  "Our florist in the recipient's town makes every one by hand and hands it over in person.";

/** A temporary tree: the copy files and the message catalogues. */
function copyTree(): string {
  const root = mkdtempSync(join(tmpdir(), "fo-copy-269-"));
  for (const dir of ["seed/data/copy", "messages"]) {
    cpSync(join(repoRoot, dir), join(root, dir), { recursive: true });
  }
  return root;
}

function copyBytes(root: string, locale: string, entity: SeedCopyFileEntity) {
  return readFileSync(
    join(root, "seed/data", seedCopyPath(locale, entity)),
    "utf8",
  );
}

/** Rewrite one row of a copy file in `root`. */
function editCopyRow(
  root: string,
  locale: string,
  entity: SeedCopyFileEntity,
  key: string,
  edit: (row: Record<string, unknown>) => Record<string, unknown>,
): void {
  const path = join(root, "seed/data", seedCopyPath(locale, entity));
  const file = JSON.parse(readFileSync(path, "utf8")) as {
    rows: Record<string, unknown>[];
  };
  file.rows = file.rows.map((row) => (row.key === key ? edit(row) : row));
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`, "utf8");
}

describe("T-34: hub intros close with `catalog.hubFloristSentence`, products with `catalog.floristSentence`", () => {
  const hubRow = (descriptionMd: string) =>
    fixture({
      entity: "category",
      key: "bouquet",
      name: "Hand-tied bouquets",
      slug: "hand-tied-bouquets",
      descriptionMd,
    });

  it("fails a hub row that ends with the product sentence, naming the file, key, locale and expected key", () => {
    const problems = copyProblems(
      [hubRow(withFloristSentence("stem ".repeat(60).trim() + ".", SENTENCE))],
      { ...context, file: "copy/en/categories.json" },
    ).filter((problem) => problem.rule === "floristSentence");
    expect(problems).toHaveLength(1);
    expect(problems[0]?.file).toBe("copy/en/categories.json");
    expect(problems[0]?.key).toBe("bouquet");
    expect(problems[0]?.message).toContain("`en`");
    expect(problems[0]?.message).toContain(`\`${HUB_FLORIST_SENTENCE_KEY}\``);
  });

  it("fails a product row that ends with the hub sentence, naming the product key", () => {
    const problems = copyProblems(
      [
        fixture({
          descriptionMd: withFloristSentence(
            "stem ".repeat(55).trim() + ".",
            HUB_SENTENCE,
          ),
        }),
      ],
      context,
    ).filter((problem) => problem.rule === "floristSentence");
    expect(problems).toHaveLength(1);
    expect(problems[0]?.key).toBe("FO-BQ-001");
    expect(problems[0]?.message).toContain(`\`${FLORIST_SENTENCE_KEY}\``);
  });

  it("passes every committed row of every locale against its own locale's two sentences", () => {
    for (const locale of ["en", "en-gb", "de", "pl"]) {
      const sentences = closingSentencesFor(repoRoot, locale);
      for (const entity of SEED_COPY_ENTITIES) {
        const rows = readCopyFile(repoRoot, locale, entity) ?? [];
        expect(
          copyProblems(rows, {
            closingSentences: sentences,
            file: seedCopyPath(locale, entity),
            source: false,
          }).filter((problem) => problem.rule === "floristSentence"),
          `${locale} ${entity}`,
        ).toEqual([]);
      }
      expect(sentences.hub, locale).not.toBe(sentences.product);
    }
  });

  it("pins B2 and A7 in `en`, and carries the founder's 2026-10-04 record of B2", () => {
    expect(HUB_SENTENCE).toBe(B2);
    const bouquet = rowsOf("en", "category").find(
      (row) => row.key === "bouquet",
    );
    expect(bouquet?.descriptionMd).toContain(
      "The size you choose is the size that is made.",
    );
    expect(bouquet?.descriptionMd).not.toContain(
      "Prices on this page include delivery and local tax",
    );
    const approval = messageApproval("en", HUB_FLORIST_SENTENCE_KEY);
    expect(approval.reviewed).toBe(true);
    expect(approval.reviewedBy).toMatch(
      /^founder, 2026-10-04: approved B2 verbatim/u,
    );
  });

  it("`--sync-copy` after an `en` hub-key edit changes exactly the `en` and `en-gb` hub rows and no product row", () => {
    const root = copyTree();
    const moved = "Our florist makes it by hand.";
    const before = new Map(
      ["en", "en-gb"].flatMap((locale) =>
        SEED_COPY_ENTITIES.map((entity) => [
          `${locale}/${entity}`,
          readCopyFile(root, locale, entity) ?? [],
        ]),
      ),
    );
    for (const locale of ["en", "en-gb"]) {
      syncCopyLocale({
        root,
        locale,
        closingSentences: { product: SENTENCE, hub: moved },
      });
    }
    for (const [id, rows] of before) {
      const [locale = "", entity = "product"] = id.split("/") as [
        string,
        SeedCopyFileEntity,
      ];
      const after = readCopyFile(root, locale, entity) ?? [];
      after.forEach((row, index) => {
        const was = rows[index];
        if (entity === "product") {
          expect(row, `${id} ${row.key}`).toEqual(was);
        } else {
          expect(row.descriptionMd, `${id} ${row.key}`).toBe(
            replaceTrailingSentence(was?.descriptionMd ?? "", moved),
          );
          expect(row.descriptionMd).not.toBe(was?.descriptionMd);
        }
      });
    }
  });
});

describe("T-35: `--restamp-copy` restamps the listed unreviewed rows and nothing else", () => {
  /**
   * A tree whose `en` bouquet intro moved; in `de`, the bouquet intro is an unreviewed machine
   * draft and the tulips intro an unreviewed human one, both ending with the old sentence, the
   * roses intro is reviewed, and the unlisted plant intro is stale.
   */
  function movedTree(): string {
    const root = copyTree();
    editCopyRow(root, "en", "category", "bouquet", (row) => ({
      ...row,
      descriptionMd: `Moved. ${String(row.descriptionMd)}`,
    }));
    editCopyRow(root, "de", "category", "bouquet", (row) => ({
      ...row,
      descriptionMd: replaceTrailingSentence(
        String(row.descriptionMd),
        DE_SENTENCE,
      ),
      translationStatus: "machine",
    }));
    editCopyRow(root, "de", "category", "tulips", (row) => ({
      ...row,
      descriptionMd: replaceTrailingSentence(
        String(row.descriptionMd),
        DE_SENTENCE,
      ),
      sourceHash: "4".repeat(64),
    }));
    editCopyRow(root, "de", "category", "roses", (row) => ({
      ...row,
      reviewed: true,
      reviewedBy: "native reviewer",
      reviewedAt: "2026-12-01T00:00:00Z",
      sourceHash: "2".repeat(64),
    }));
    editCopyRow(root, "de", "category", "plant", (row) => ({
      ...row,
      translationStatus: "machine",
      sourceHash: "3".repeat(64),
    }));
    return root;
  }

  it("refuses to run without a list and writes nothing, in the function and on the command line", () => {
    const root = movedTree();
    const before = copyBytes(root, "de", "category");
    expect(() =>
      restampCopyLocale({
        root,
        locale: "de",
        closingSentences: DE_CLOSING,
        rows: [],
      }),
    ).toThrow(/explicit list/u);
    expect(() =>
      execFileSync(
        process.execPath,
        [join(repoRoot, "scripts/i18n-draft.ts"), "--restamp-copy"],
        {
          cwd: root,
          encoding: "utf8",
          stdio: "pipe",
        },
      ),
    ).toThrow();
    expect(copyBytes(root, "de", "category")).toBe(before);
  });

  it("restamps listed unreviewed machine and human rows, keeps a listed reviewed row and every unlisted row byte for byte, and never calls the provider", () => {
    const root = movedTree();
    const input = new Map(
      (readCopyFile(root, "de", "category") ?? []).map((row) => [row.key, row]),
    );
    const provider = vi.spyOn(echoCopyDraftProvider, "draft");
    const report = restampCopyLocale({
      root,
      locale: "de",
      closingSentences: DE_CLOSING,
      rows: ["category:bouquet", "category:roses", "category:tulips"],
    });
    expect(provider).not.toHaveBeenCalled();
    provider.mockRestore();

    const output = new Map(
      (readCopyFile(root, "de", "category") ?? []).map((row) => [row.key, row]),
    );
    const enBouquet = (readCopyFile(root, "en", "category") ?? []).find(
      (row) => row.key === "bouquet",
    );
    const bouquetIn = input.get("bouquet");
    const bouquet = output.get("bouquet");
    expect(bouquet?.sourceHash).toBe(
      enBouquet === undefined ? "" : copySourceHash(enBouquet),
    );
    expect(bouquet?.descriptionMd).toBe(
      replaceTrailingSentence(bouquetIn?.descriptionMd ?? "", DE_CLOSING.hub),
    );
    expect(
      bouquet?.descriptionMd?.startsWith(
        stripFloristSentence(bouquetIn?.descriptionMd ?? "", DE_SENTENCE),
      ),
    ).toBe(true);
    expect(bouquet?.translationStatus).toBe("machine");
    expect(bouquet?.reviewed).toBe(false);
    // An unreviewed human row is restamped the same way and stays human (ruling of 2026-12-09).
    const enTulips = (readCopyFile(root, "en", "category") ?? []).find(
      (row) => row.key === "tulips",
    );
    expect(output.get("tulips")).toEqual({
      ...input.get("tulips"),
      descriptionMd: replaceTrailingSentence(
        input.get("tulips")?.descriptionMd ?? "",
        DE_CLOSING.hub,
      ),
      sourceHash: enTulips === undefined ? "" : copySourceHash(enTulips),
    });
    expect(output.get("tulips")?.translationStatus).toBe("human");
    // A reviewed row is never touched.
    expect(output.get("roses")).toEqual(input.get("roses"));
    // `plant` is an unreviewed machine row with a stale hash, but unlisted: untouched.
    expect(output.get("plant")).toEqual(input.get("plant"));
    for (const [key, row] of output) {
      if (key !== "bouquet" && key !== "tulips") {
        expect(row, key).toEqual(input.get(key));
      }
    }
    expect(copyBytes(root, "de", "occasion")).toBe(
      copyBytes(repoRoot, "de", "occasion"),
    );

    const file = report.files.find((entry) =>
      entry.path.endsWith("categories.json"),
    );
    expect(file?.outcomes).toEqual([
      { key: "bouquet", action: "written" },
      { key: "roses", action: "stale" },
      { key: "tulips", action: "written" },
    ]);
    expect(formatCopyDraftReport(report).split("\n")).toEqual([
      "copy/de/categories.json#bouquet: restamped",
      "copy/de/categories.json#roses: stale (reviewed, left as it is)",
      "copy/de/categories.json#tulips: restamped",
      expect.stringContaining("the draft provider was not called"),
    ]);
  });

  it("refuses the source locale, and skips a listed row a thin override set does not carry", () => {
    const root = movedTree();
    expect(() =>
      restampCopyLocale({
        root,
        locale: "en",
        closingSentences: EN_CLOSING,
        rows: ["category:bouquet"],
      }),
    ).toThrow(/never restamps `en`/u);
    const before = copyBytes(root, "en-gb", "category");
    const report = restampCopyLocale({
      root,
      locale: "en-gb",
      closingSentences: EN_CLOSING,
      rows: ["category:bouquet"],
    });
    expect(report.files.flatMap((file) => file.outcomes)).toEqual([]);
    expect(copyBytes(root, "en-gb", "category")).toBe(before);
  });

  it("refuses a listed row `en` does not have, before writing", () => {
    const root = movedTree();
    const before = copyBytes(root, "de", "category");
    expect(() =>
      restampCopyLocale({
        root,
        locale: "de",
        closingSentences: DE_CLOSING,
        rows: ["category:bouquet", "category:nope"],
      }),
    ).toThrow(/category:nope/u);
    expect(copyBytes(root, "de", "category")).toBe(before);
  });
});
