/**
 * T-30, T-31, T-32 (spec 012b §2.9, AC-30, AC-31, AC-32; TASK-302): review authority for UI
 * strings, guide files and info and legal page files moves from the files' `reviewed` fields to
 * the review ledger.
 *
 *  - T-30: over a fixture tree, the ledger after `attestations:import --only=files` answers every
 *    subject exactly as its file flag did before; one mismatched hash fails the proof and names
 *    the locale and the file. The committed index is the committed ledger's.
 *  - T-31: a `reviewed`, `reviewedBy` or `reviewedAt` field fails the meta, corridor and info
 *    schemas that `i18n:check`, `corridor:check` and `pages:check` parse with, naming the field.
 *  - T-32: a corridor file and a UI string attested for their hash are reviewed; one changed
 *    character unreviews them (the string counts against its locale's share); a change to only
 *    the English source keeps both reviewed and marks them stale.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
  fileReviewParity,
  formatParityDifferences,
  planFileImport,
} from "../../scripts/attestations-files.ts";
import {
  fileReviewBuildStep,
  indexFromAttestationsFile,
  withCommittedRows,
} from "../../scripts/review-index.ts";
import { parseInfoFile } from "../../src/modules/content/parse.ts";
import { parseCorridorContentShape } from "../../src/modules/geo/content/parse.ts";
import { countryContentProviderOf } from "../../src/modules/geo/content/provider.ts";
import {
  type FileReviewHead,
  FileReviewIndexFileSchema,
  fileReviewIndexOf,
  fileTextHash,
  withFileReviewIndex,
} from "../../src/modules/i18n/file-review.ts";
import committedIndex from "../../src/modules/i18n/file-review.generated.json" with { type: "json" };
import {
  resetReviewCache,
  reviewBreakdown,
} from "../../src/modules/i18n/review.ts";
import { scopeEntryFor } from "../../src/modules/i18n/review-scope.ts";
import { MessageMetaManifestSchema } from "../../src/modules/i18n/schemas.ts";

const REPO = resolve(import.meta.dirname, "../..");
const read = (path: string): string => readFileSync(join(REPO, path), "utf8");

const FIELDS = {
  reviewed: "reviewed: true",
  reviewedBy: 'reviewedBy: "founder"',
  reviewedAt: "reviewedAt: 2026-10-15",
} as const;

/* -------------------------------------------------------------------------- */
/* T-30                                                                        */
/* -------------------------------------------------------------------------- */

function fixtureTree(): string {
  const root = mkdtempSync(join(tmpdir(), "fo-file-review-"));
  const write = (path: string, text: string): void => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const json = (value: unknown): string =>
    `${JSON.stringify(value, null, 2)}\n`;
  write("messages/en.json", json({ a: { b: "Hello" }, c: "World" }));
  write(
    "messages/en.meta.json",
    json({
      "a.b": {
        source: "human",
        reviewed: true,
        reviewedBy: "founder (transcribed)",
        reviewedAt: "2026-09-16T00:00:00Z",
        sourceHash: "0".repeat(64),
      },
      c: { source: "human", reviewed: false, sourceHash: "1".repeat(64) },
    }),
  );
  write("messages/de.json", json({ a: { b: "Hallo" } }));
  write(
    "messages/de.meta.json",
    json({
      "a.b": { source: "machine", reviewed: false, sourceHash: "0".repeat(64) },
    }),
  );
  write(
    "content/corridors/en/pl-guide.md",
    '---\nh1: "Sending flowers to Poland"\nsource: human\nreviewed: true\nreviewedBy: "Ahmed (founder)"\nreviewedAt: 2026-10-15\nversion: 2\n---\nBody.\n',
  );
  write(
    "content/pages/de/about.md",
    '---\nh1: "Über uns"\nsource: machine\nreviewed: false\nupdatedAt: "2026-10-25"\n---\n',
  );
  return root;
}

describe("T-30: the indexable set from the ledger equals the file flags' set (AC-30)", () => {
  it("imports each recorded approval, strips every field, and proves parity", () => {
    const plan = planFileImport(fixtureTree());
    expect(
      plan.entries.map((entry) => [
        entry.subjectKind,
        entry.subjectRef,
        entry.localeCode,
        entry.attesterName,
        entry.attestedAt,
      ]),
    ).toStrictEqual([
      ["message", "a.b", "en", "founder (transcribed)", "2026-09-16T00:00:00Z"],
      [
        "corridor_file",
        "content/corridors/en/pl-guide.md",
        "en",
        "Ahmed (founder)",
        "2026-10-15T00:00:00Z",
      ],
    ]);
    expect([...plan.rewrites.keys()].sort()).toStrictEqual([
      "content/corridors/en/pl-guide.md",
      "content/pages/de/about.md",
      "messages/de.meta.json",
      "messages/en.meta.json",
    ]);
    for (const text of plan.rewrites.values()) {
      expect(text).not.toMatch(/reviewed/u);
    }
    expect(fileReviewParity(plan.subjects, plan.entries)).toStrictEqual([]);
  });

  it("fails on one mismatched hash and names the locale and the file", () => {
    const plan = planFileImport(fixtureTree());
    const tampered = plan.entries.map((entry) =>
      entry.subjectKind === "corridor_file"
        ? { ...entry, valueHash: fileTextHash("corridor_file", "another text") }
        : entry,
    );
    const differences = fileReviewParity(plan.subjects, tampered);
    expect(formatParityDifferences(differences)).toBe(
      "  /en/ corridor_file content/corridors/en/pl-guide.md: reviewed true before, false after",
    );
  });

  it("commits the index the committed ledger gives (pnpm review:index --check)", () => {
    expect(FileReviewIndexFileSchema.parse(committedIndex)).toStrictEqual(
      indexFromAttestationsFile(),
    );
  });
});

/* -------------------------------------------------------------------------- */
/* T-31                                                                        */
/* -------------------------------------------------------------------------- */

describe("T-31: every gate refuses a file review field, naming it (AC-31)", () => {
  for (const [field, line] of Object.entries(FIELDS)) {
    it(`i18n:check's manifest schema refuses \`${field}\``, () => {
      const parsed = MessageMetaManifestSchema.safeParse({
        "a.b": {
          source: "human",
          sourceHash: "0".repeat(64),
          [field]: field === "reviewed" ? true : "2026-10-15T00:00:00Z",
        },
      });
      expect(parsed.error?.issues[0]?.message).toBe(
        `Unrecognized key: "${field}"`,
      );
    });

    it(`corridor:check's schema refuses \`${field}\``, () => {
      const text = read("content/corridors/en/pl-guide.md").replace(
        "\nversion:",
        `\n${line}\nversion:`,
      );
      const parsed = parseCorridorContentShape("en/pl-guide.md", text);
      expect(parsed.ok).toBe(false);
      if (parsed.ok) return;
      expect(parsed.issues.map((issue) => issue.message)).toStrictEqual([
        `Unrecognized key: "${field}"`,
      ]);
    });

    it(`pages:check's schema refuses \`${field}\``, () => {
      const text = read("content/pages/en/about.md").replace(
        "\nsource:",
        `\n${line}\nsource:`,
      );
      const parsed = parseInfoFile("pages/en/about.md", text);
      expect(parsed.ok).toBe(false);
      if (parsed.ok) return;
      expect(parsed.issues.map((issue) => issue.message)).toStrictEqual([
        `Unrecognized key: "${field}"`,
      ]);
    });
  }
});

/* -------------------------------------------------------------------------- */
/* T-32                                                                        */
/* -------------------------------------------------------------------------- */

const head = (
  kind: FileReviewHead[0],
  ref: string,
  locale: string,
  text: string,
  source: string | null = null,
): FileReviewHead => [
  kind,
  ref,
  locale,
  fileTextHash(kind, text),
  source === null ? null : fileTextHash(kind, source),
  "approved",
  "admin",
  "2026-12-01",
];

describe("T-32: an attested file or string is reviewed for its exact text (AC-32)", () => {
  const guide = read("content/corridors/en-gb/pl-guide.md");
  const english = read("content/corridors/en/pl-guide.md");
  const path = "content/corridors/en-gb/pl-guide.md";
  const index = fileReviewIndexOf([
    head("corridor_file", path, "en-gb", guide, english),
  ]);

  it("a corridor file is reviewed, and one changed character makes it unreviewed", async () => {
    const reviewedAs = (text: string) =>
      withFileReviewIndex(
        index,
        () =>
          countryContentProviderOf([
            { path: "en-gb/pl-guide.md", source: text },
          ]).list()[0]?.reviewed,
      );
    expect(await reviewedAs(guide)).toBe(true);
    expect(await reviewedAs(guide.replace(/\n$/u, ".\n"))).toBe(false);
  });

  it("a corridor file stays reviewed when only its English source changes, and is stale", () => {
    expect(
      index.state("corridor_file", path, "en-gb", guide, english).stale,
    ).toBe(false);
    const changed = index.state(
      "corridor_file",
      path,
      "en-gb",
      guide,
      `${english} `,
    );
    expect([changed.reviewed, changed.stale]).toStrictEqual([true, true]);
  });

  it("a UI string is reviewed; one changed character counts it against its locale's share", async () => {
    const heads = FileReviewIndexFileSchema.parse(committedIndex).heads;
    const counted = heads.find(
      ([kind, key, locale]) =>
        kind === "message" &&
        locale === "en" &&
        scopeEntryFor(key) === undefined,
    );
    if (counted === undefined) throw new Error("a counted, reviewed en string");
    const edited = heads.map((entry): FileReviewHead =>
      entry === counted
        ? ([
            ...entry.slice(0, 3),
            "f".repeat(64),
            ...entry.slice(4),
          ] as FileReviewHead)
        : entry,
    );
    const unreviewed = async (list: readonly FileReviewHead[]) => {
      resetReviewCache();
      try {
        return await withFileReviewIndex(
          fileReviewIndexOf(list),
          () => reviewBreakdown("en").unreviewedCounted,
        );
      } finally {
        resetReviewCache();
      }
    };
    expect(await unreviewed(edited)).toBe((await unreviewed(heads)) + 1);
  });

  it("a translated string stays reviewed when only the English changes, and is stale", () => {
    const strings = fileReviewIndexOf([
      head("message", "a.b", "pl", "Cześć", "Hello"),
    ]);
    const same = strings.state("message", "a.b", "pl", "Cześć", "Hello");
    const moved = strings.state("message", "a.b", "pl", "Cześć", "Hello!");
    expect([same.reviewed, same.stale]).toStrictEqual([true, false]);
    expect([moved.reviewed, moved.stale]).toStrictEqual([true, true]);
    expect(
      strings.state("message", "a.b", "pl", "Cześć!", "Hello").reviewed,
    ).toBe(false);
  });
});

describe("the build's index: the database's rows, completed by the committed ledger's", () => {
  it("keeps a committed approval the database has not replayed, and the database's newer decision", () => {
    const approved = head("message", "a.b", "pl", "Cześć");
    const requested: FileReviewHead = [
      ...approved.slice(0, 5),
      "changes_requested",
      "admin",
      "2026-12-02",
    ] as FileReviewHead;
    const other = head("message", "c.d", "pl", "Dzień dobry");
    const merged = withCommittedRows(
      { version: 1, heads: [requested] },
      { version: 1, heads: [approved, other] },
    );
    expect(merged.heads).toStrictEqual([requested, other]);
  });
});

describe("the build step before migration 0057 reaches the database", () => {
  const staging = {
    APP_ENV: "staging",
    DATABASE_BUILD_URL: "postgres://build@db.example/neondb",
  };
  const failing = (code: string) => () =>
    Promise.reject(Object.assign(new Error("read failed"), { code }));

  it("keeps the committed ledger file when review_file_heads() does not exist (42883)", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      await expect(
        fileReviewBuildStep(staging, failing("42883")),
      ).resolves.toBeUndefined();
      expect(log).toHaveBeenCalledWith(
        "review-index: review_file_heads() not in this database yet, using the committed ledger file",
      );
    } finally {
      log.mockRestore();
    }
  });

  it("fails the build on any other read error", async () => {
    await expect(
      fileReviewBuildStep(staging, failing("28P01")),
    ).rejects.toThrow("read failed");
  });
});
