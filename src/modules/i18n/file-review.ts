/**
 * @purpose The ledger's answer for repository text: UI strings, guide and page files (AC-30, AC-32)
 * @spec 012b
 *
 * Spec 012b §2.9 (TASK-302): review authority for the text that stays in the repository — UI
 * strings (`messages/**`), corridor guides (`content/corridors/**`), trust, help and legal pages
 * (`content/pages/**`, `content/legal/**`) — moved from the files' `reviewed` fields to the review
 * ledger. A file text is **reviewed** exactly when its subject's newest ledger decision is
 * `approved` for the hash of the text served now (`reviewStateOf`, the slice A rule); a change to
 * one character reopens it, and a change to only the English source keeps it reviewed and marks
 * it **stale** (AC-32).
 *
 * The render path reads the ledger synchronously, through a **generated typed index**:
 * `file-review.generated.json` holds the newest ledger row of every repository subject — kind,
 * reference, locale, value hash, source hash, decision, channel and the day it was attested,
 * never the attester's name (§8). It is written by `pnpm review:index`: from the database's
 * `public.review_file_heads()` where the build reads the database (`scripts/build.ts`, so an
 * approval given in admin reaches the next build), and from `seed/data/attestations.json`
 * otherwise (the ledger's database-independent form, which `db:seed` replays into every database).
 *
 * Pure and database-free (`pnpm check:no-db` scans this module). The hash, `fileTextHash`, is in
 * `./attestation.ts` with the other subject hashes, and re-exported here.
 */
import { z } from "zod";

import {
  FILE_SUBJECT_KINDS,
  type FileSubjectKind,
  fileTextHash,
  type LedgerEntry,
  type LedgerHead,
  REVIEW_DECISIONS,
  type ReviewState,
  SOURCE_LOCALE,
  reviewStateOf,
} from "./attestation.ts";
import generated from "./file-review.generated.json" with { type: "json" };

export { fileTextHash };

/* -------------------------------------------------------------------------- */
/* The index.                                                                  */
/* -------------------------------------------------------------------------- */

const HashSchema = z.string().regex(/^[0-9a-f]{64}$/u);

/** One subject's newest ledger row, as the generated index stores it (a tuple, to stay small). */
export const FileReviewHeadSchema = z.tuple([
  z.enum(FILE_SUBJECT_KINDS),
  z.string().min(1),
  z.string().min(1),
  HashSchema,
  HashSchema.nullable(),
  z.enum(REVIEW_DECISIONS),
  z.enum(["admin", "import"]),
  z.iso.date(),
]);
export type FileReviewHead = z.infer<typeof FileReviewHeadSchema>;

export const FileReviewIndexFileSchema = z
  .object({ version: z.literal(1), heads: z.array(FileReviewHeadSchema) })
  .strict();
export type FileReviewIndexFile = z.infer<typeof FileReviewIndexFileSchema>;

function keyOf(kind: FileSubjectKind, ref: string, locale: string): string {
  return `${kind}|${ref}|${locale}`;
}

function isFileKind(kind: string): kind is FileSubjectKind {
  return (FILE_SUBJECT_KINDS as readonly string[]).includes(kind);
}

/**
 * The index file of a list of ledger rows: the newest row of each repository subject (on a tie,
 * the later row, as `snapshotAttestationProvider` decides), in key order.
 */
export function fileReviewIndexFileOf(
  entries: readonly LedgerEntry[],
): FileReviewIndexFile {
  const newest = new Map<string, LedgerEntry>();
  for (const entry of entries) {
    if (!isFileKind(entry.subjectKind) || entry.localeCode === null) continue;
    const key = keyOf(entry.subjectKind, entry.subjectRef, entry.localeCode);
    const seen = newest.get(key);
    if (
      seen === undefined ||
      Date.parse(entry.attestedAt) >= Date.parse(seen.attestedAt)
    ) {
      newest.set(key, entry);
    }
  }
  const heads = [...newest.values()].map((entry): FileReviewHead => [
    entry.subjectKind as FileSubjectKind,
    entry.subjectRef,
    entry.localeCode ?? "",
    entry.valueHash,
    entry.sourceHash,
    entry.decision,
    entry.channel,
    new Date(entry.attestedAt).toISOString().slice(0, 10),
  ]);
  return { version: 1, heads: sortFileReviewHeads(heads) };
}

/** Heads in subject-key order (code-unit order, whatever the database's collation). */
export function sortFileReviewHeads(
  heads: readonly FileReviewHead[],
): FileReviewHead[] {
  const key = (head: FileReviewHead): string =>
    keyOf(head[0], head[1], head[2]);
  return [...heads].sort((a, b) =>
    key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0,
  );
}

/** `file-review.generated.json`'s text: two-space JSON and a final newline (Prettier's form). */
export function formatFileReviewIndexFile(file: FileReviewIndexFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** What the render path asks of the ledger about repository text. */
export interface FileReviewIndex {
  /**
   * The review state of one subject for the text served now and, for a translation, the English
   * text it is read beside (`null` or absent: English itself, or no English counterpart).
   */
  state(
    kind: FileSubjectKind,
    ref: string,
    locale: string,
    text: string | undefined,
    sourceText?: string | null,
  ): ReviewState;
  /** `state(...).reviewed`. */
  reviewed(
    kind: FileSubjectKind,
    ref: string,
    locale: string,
    text: string | undefined,
  ): boolean;
  /** The newest day an approval of this kind was recorded in one of `locales`. */
  newestApprovedDay(
    kind: FileSubjectKind,
    locales: readonly string[],
  ): string | undefined;
}

/** An index over heads (the generated file's, or a test's). */
export function fileReviewIndexOf(
  heads: readonly FileReviewHead[],
): FileReviewIndex {
  const byKey = new Map<string, FileReviewHead>();
  const newestDay = new Map<string, string>();
  for (const head of heads) {
    const [kind, ref, locale, , , decision, , day] = head;
    byKey.set(keyOf(kind, ref, locale), head);
    if (decision !== "approved") continue;
    const dayKey = `${kind}|${locale}`;
    const seen = newestDay.get(dayKey);
    if (seen === undefined || day > seen) newestDay.set(dayKey, day);
  }
  const state: FileReviewIndex["state"] = (
    kind,
    ref,
    locale,
    text,
    sourceText,
  ) => {
    const head = byKey.get(keyOf(kind, ref, locale));
    const ledgerHead: LedgerHead | undefined =
      head === undefined
        ? undefined
        : {
            valueHash: head[3],
            sourceHash: head[4],
            decision: head[5],
            channel: head[6],
          };
    return reviewStateOf(
      ledgerHead,
      text === undefined ? null : fileTextHash(kind, text),
      sourceText === undefined || sourceText === null
        ? null
        : fileTextHash(kind, sourceText),
    );
  };
  return {
    state,
    reviewed: (kind, ref, locale, text) =>
      state(kind, ref, locale, text).reviewed,
    newestApprovedDay(kind, locales) {
      let newest: string | undefined;
      for (const locale of locales) {
        const day = newestDay.get(`${kind}|${locale}`);
        if (day !== undefined && (newest === undefined || day > newest)) {
          newest = day;
        }
      }
      return newest;
    },
  };
}

/** The committed index (see the header), parsed once. */
export const generatedFileReviewIndex: FileReviewIndex = fileReviewIndexOf(
  FileReviewIndexFileSchema.parse(generated).heads,
);

let active: FileReviewIndex = generatedFileReviewIndex;

/** The index every reader in the application consults. */
export function getFileReviewIndex(): FileReviewIndex {
  return active;
}

/**
 * Run `body` with `index` in force, then restore the previous one (a test hook, like
 * `withMessageSource`; not in the barrel). Readers that memoise key their cache on the index.
 */
export async function withFileReviewIndex<T>(
  index: FileReviewIndex,
  body: () => T | Promise<T>,
): Promise<T> {
  const previous = active;
  active = index;
  try {
    return await body();
  } finally {
    active = previous;
  }
}

/** The English counterpart of a repository file: the same path under the `en` directory. */
export function englishCounterpartPath(path: string, locale: string): string {
  return path.replace(`/${locale}/`, `/${SOURCE_LOCALE}/`);
}
