/**
 * @purpose The repository half of the slice B import: file review flags to ledger rows, the stripped files, the parity proof (AC-30, AC-31)
 * @spec 012b
 *
 * `pnpm attestations:import --only=files` (spec 012b §2.9, AC-30, AC-31, T-30; TASK-302) reads
 * every review record the repository files still carry — `messages/*.meta.json` and
 * `messages/admin/*.meta.json` (`reviewed`, `reviewedBy`, `reviewedAt` per key), corridor guide
 * frontmatter (`content/corridors/**`) and info and legal page frontmatter (`content/pages/**`,
 * `content/legal/**`) — and plans three things, all pure:
 *
 *  - **the ledger rows**: one `channel = 'import'` approval per record with a name and a date,
 *    verbatim, hashed from the text as it reads *after* the review fields are removed (a file is
 *    hashed whole, so the hash is of the file the deployment will serve). Non-English text carries
 *    its English counterpart's hash as the source hash. A record missing its name, its date or (a
 *    retained key) its text is imported unreviewed and listed by subject.
 *  - **the rewrites**: every such file without the three fields, so the files stop claiming
 *    review and `i18n:check`, `corridor:check` and `pages:check` refuse the fields from then on.
 *  - **the parity proof** (AC-30): every subject a page can render — each key a locale's own
 *    catalogue defines, each guide and page file — is reviewed under the ledger after the import
 *    exactly when its flag said so before. Indexability (the locale share, the corridor and page
 *    robots predicates, the sitemap and hreflang membership built on them) is a function of those
 *    answers and of data this import does not touch, so equal answers are an equal indexable URL
 *    set. Any difference is listed with its locale and path, and the import writes nothing.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { parse as parseYaml } from "yaml";
import { z } from "zod";

import {
  type FileSubjectKind,
  type LedgerEntry,
  LedgerEntrySchema,
  SOURCE_LOCALE,
} from "../src/modules/i18n/attestation.ts";
import {
  englishCounterpartPath,
  fileReviewIndexFileOf,
  fileReviewIndexOf,
  fileTextHash,
} from "../src/modules/i18n/file-review.ts";

/** The three fields slice B removes from every file (AC-31). */
export const FILE_REVIEW_FIELDS = [
  "reviewed",
  "reviewedBy",
  "reviewedAt",
] as const;

/** A recorded approval that could not be imported, by subject only (no name, §8). */
export interface UnreviewedFileEntry {
  readonly subjectKind: FileSubjectKind;
  readonly subjectRef: string;
  readonly localeCode: string;
  readonly missing: readonly ("name" | "date" | "text")[];
}

/** One subject a deployment renders, with the review its file flag gave it. */
export interface FileSubject {
  readonly kind: FileSubjectKind;
  readonly ref: string;
  readonly locale: string;
  /** The text after the rewrite (a message's value, a file's whole text). */
  readonly text: string;
  readonly reviewedBefore: boolean;
}

export interface FilePlan {
  readonly entries: readonly LedgerEntry[];
  readonly unreviewed: readonly UnreviewedFileEntry[];
  /** Repo-relative path -> the file's new text; only files whose text changes. */
  readonly rewrites: ReadonlyMap<string, string>;
  readonly subjects: readonly FileSubject[];
}

/* -------------------------------------------------------------------------- */
/* Reading the records.                                                        */
/* -------------------------------------------------------------------------- */

const MetaRecordSchema = z
  .object({
    reviewed: z.boolean().optional(),
    reviewedBy: z.string().optional(),
    reviewedAt: z.string().optional(),
  })
  .loose();
const MetaFileSchema = z.record(z.string(), MetaRecordSchema);

const FrontmatterReviewSchema = z
  .object({
    reviewed: z.boolean().optional(),
    reviewedBy: z.string().optional(),
    reviewedAt: z.union([z.string(), z.date()]).optional(),
  })
  .loose();

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u;

function missingOf(
  by: string | undefined,
  at: string | undefined,
): ("name" | "date")[] {
  const missing: ("name" | "date")[] = [];
  if (by === undefined || by.trim() === "") missing.push("name");
  if (at === undefined || Number.isNaN(Date.parse(at))) missing.push("date");
  return missing;
}

/** A recorded date as an ISO instant: a bare `YYYY-MM-DD` is that day at 00:00 UTC. */
function instantOf(at: string): string {
  return /^\d{4}-\d{2}-\d{2}$/u.test(at) ? `${at}T00:00:00Z` : at;
}

function valueAt(tree: unknown, key: string): string | undefined {
  let value: unknown = tree;
  for (const segment of key.split(".")) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === "string" ? value : undefined;
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

/** `text` without the three review fields in its frontmatter (each a one-line scalar). */
export function stripFrontmatterReview(text: string): string {
  const match = FRONTMATTER.exec(text);
  if (match === null) return text;
  const yaml = match[1] ?? "";
  const kept = yaml
    .split("\n")
    .filter((line) => !/^(?:reviewed|reviewedBy|reviewedAt):/u.test(line))
    .join("\n");
  return text.replace(yaml, kept);
}

/** A meta manifest's text without the three review fields, in the file's own format. */
export function stripMetaReview(manifest: Record<string, unknown>): string {
  const out: Record<string, unknown> = {};
  for (const [key, record] of Object.entries(manifest)) {
    const rest = { ...(record as Record<string, unknown>) };
    for (const field of FILE_REVIEW_FIELDS) Reflect.deleteProperty(rest, field);
    out[key] = rest;
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

/** A directory's entries in order; none when it does not exist or is a file. */
function namesIn(dir: string): string[] {
  try {
    return readdirSync(dir).sort();
  } catch {
    return [];
  }
}

/** The message manifests: `[relative meta path, relative catalogue path, locale]`. */
function messageFiles(repoRoot: string): [string, string, string][] {
  const files: [string, string, string][] = [];
  for (const dir of ["messages", "messages/admin"]) {
    for (const name of namesIn(join(repoRoot, dir))) {
      const match = /^([a-z]{2}(?:-[a-z]{2})?)\.meta\.json$/u.exec(name);
      if (match?.[1] === undefined) continue;
      files.push([`${dir}/${name}`, `${dir}/${match[1]}.json`, match[1]]);
    }
  }
  return files;
}

/** The guide and page files: `[relative path, kind, locale]`. */
function contentFiles(repoRoot: string): [string, FileSubjectKind, string][] {
  const files: [string, FileSubjectKind, string][] = [];
  const roots: [string, FileSubjectKind][] = [
    ["content/corridors", "corridor_file"],
    ["content/pages", "info_page_file"],
    ["content/legal", "info_page_file"],
  ];
  for (const [root, kind] of roots) {
    for (const locale of namesIn(join(repoRoot, root))) {
      const names = namesIn(join(repoRoot, root, locale));
      for (const name of names.filter((file) => file.endsWith(".md"))) {
        files.push([`${root}/${locale}/${name}`, kind, locale]);
      }
    }
  }
  return files;
}

/* -------------------------------------------------------------------------- */
/* The plan.                                                                   */
/* -------------------------------------------------------------------------- */

/** Plans the import of every file review record under `repoRoot` (see the header). */
export function planFileImport(repoRoot: string): FilePlan {
  const entries: LedgerEntry[] = [];
  const unreviewed: UnreviewedFileEntry[] = [];
  const rewrites = new Map<string, string>();
  const subjects: FileSubject[] = [];

  const record = (
    kind: FileSubjectKind,
    ref: string,
    locale: string,
    text: string | undefined,
    sourceHash: string | null,
    flags: { reviewed?: boolean; by?: string; at?: string },
  ): void => {
    if (text !== undefined) {
      subjects.push({
        kind,
        ref,
        locale,
        text,
        reviewedBefore: flags.reviewed === true,
      });
    }
    if (flags.reviewed !== true) return;
    const missing: ("name" | "date" | "text")[] = missingOf(flags.by, flags.at);
    if (text === undefined) missing.push("text");
    if (missing.length > 0 || text === undefined) {
      unreviewed.push({
        subjectKind: kind,
        subjectRef: ref,
        localeCode: locale,
        missing,
      });
      return;
    }
    entries.push(
      LedgerEntrySchema.parse({
        subjectKind: kind,
        subjectRef: ref,
        localeCode: locale,
        valueHash: fileTextHash(kind, text),
        sourceHash,
        decision: "approved",
        attesterName: flags.by,
        attestedAt: instantOf(flags.at ?? ""),
        channel: "import",
      }),
    );
  };

  const messages = messageFiles(repoRoot);
  const catalogues = new Map(
    messages.map(([, catalogue]) => [
      catalogue,
      readJson(join(repoRoot, catalogue)),
    ]),
  );
  for (const [metaPath, cataloguePath, locale] of messages) {
    const raw = readJson(join(repoRoot, metaPath)) as Record<string, unknown>;
    const manifest = MetaFileSchema.parse(raw);
    const catalogue = catalogues.get(cataloguePath);
    const english = catalogues.get(
      cataloguePath.replace(/[a-z-]+\.json$/u, `${SOURCE_LOCALE}.json`),
    );
    for (const [key, meta] of Object.entries(manifest)) {
      const text = valueAt(catalogue, key);
      const source =
        locale === SOURCE_LOCALE ? undefined : valueAt(english, key);
      record(
        "message",
        key,
        locale,
        text,
        source === undefined ? null : fileTextHash("message", source),
        {
          ...(meta.reviewed === undefined ? {} : { reviewed: meta.reviewed }),
          ...(meta.reviewedBy === undefined ? {} : { by: meta.reviewedBy }),
          ...(meta.reviewedAt === undefined ? {} : { at: meta.reviewedAt }),
        },
      );
    }
    const stripped = stripMetaReview(raw);
    if (stripped !== readFileSync(join(repoRoot, metaPath), "utf8")) {
      rewrites.set(metaPath, stripped);
    }
  }

  const files = contentFiles(repoRoot);
  const strippedText = new Map(
    files.map(([path]) => [
      path,
      stripFrontmatterReview(readFileSync(join(repoRoot, path), "utf8")),
    ]),
  );
  for (const [path, kind, locale] of files) {
    const original = readFileSync(join(repoRoot, path), "utf8");
    const text = strippedText.get(path) ?? original;
    const yaml = FRONTMATTER.exec(original)?.[1];
    const flags = FrontmatterReviewSchema.parse(
      yaml === undefined ? {} : ((parseYaml(yaml) as unknown) ?? {}),
    );
    const at =
      flags.reviewedAt instanceof Date
        ? flags.reviewedAt.toISOString()
        : flags.reviewedAt;
    const english =
      locale === SOURCE_LOCALE
        ? undefined
        : strippedText.get(englishCounterpartPath(path, locale));
    record(
      kind,
      path,
      locale,
      text,
      english === undefined ? null : fileTextHash(kind, english),
      {
        ...(flags.reviewed === undefined ? {} : { reviewed: flags.reviewed }),
        ...(flags.reviewedBy === undefined ? {} : { by: flags.reviewedBy }),
        ...(at === undefined ? {} : { at }),
      },
    );
    if (text !== original) rewrites.set(path, text);
  }
  return { entries, unreviewed, rewrites, subjects };
}

/* -------------------------------------------------------------------------- */
/* The parity proof.                                                           */
/* -------------------------------------------------------------------------- */

/** One subject whose review would change at the cutover. */
export interface ParityDifference {
  readonly kind: FileSubjectKind;
  readonly ref: string;
  readonly locale: string;
  readonly before: boolean;
  readonly after: boolean;
}

/**
 * Every subject whose review under `ledger` (the ledger after the import) differs from its file
 * flag before it. Empty is the cutover's precondition (AC-30).
 */
export function fileReviewParity(
  subjects: readonly FileSubject[],
  ledger: readonly LedgerEntry[],
): ParityDifference[] {
  const index = fileReviewIndexOf(fileReviewIndexFileOf(ledger).heads);
  return subjects.flatMap((subject) => {
    const after = index.reviewed(
      subject.kind,
      subject.ref,
      subject.locale,
      subject.text,
    );
    return after === subject.reviewedBefore
      ? []
      : [{ ...subject, before: subject.reviewedBefore, after }];
  });
}

/** One line per difference: the locale's pages it changes, and the subject. */
export function formatParityDifferences(
  differences: readonly ParityDifference[],
): string {
  return differences
    .map(
      (difference) =>
        `  /${difference.locale}/ ${difference.kind} ${difference.ref}: reviewed ${String(difference.before)} before, ${String(difference.after)} after`,
    )
    .join("\n");
}
