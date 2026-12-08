/**
 * @purpose Runs a fixture message source with the review its fixture manifests describe, through the ledger (spec 012b §2.9)
 *
 * Since spec 012b slice B (TASK-302) a string's review is the review ledger's answer for its
 * value, never its manifest's. Fixture tests still describe a review state the readable way, with
 * `reviewed: true` on the records of a fixture manifest; `withFixtureReview` turns that into the
 * ledger it stands for and runs `body` under both:
 *
 *  - a record with no `reviewed` field keeps the committed ledger's head for its key
 *    (`file-review.generated.json`), so a committed manifest keeps the committed review;
 *  - a record with `reviewed: true` gets one approval for the value the fixture catalogue serves,
 *    and one with `reviewed: false` none; a key the manifest leaves out has no head.
 */
import { LOCALES } from "../../../src/config/locales.ts";
import {
  type FileReviewHead,
  FileReviewIndexFileSchema,
  fileReviewIndexOf,
  fileTextHash,
  withFileReviewIndex,
} from "../../../src/modules/i18n/file-review.ts";
import committed from "../../../src/modules/i18n/file-review.generated.json" with { type: "json" };
import {
  type MessageSource,
  withMessageSource,
} from "../../../src/modules/i18n/messages.ts";
import { getLocaleRegistry } from "../../../src/modules/i18n/registry.ts";
import { resetReviewCache } from "../../../src/modules/i18n/review.ts";

const COMMITTED = FileReviewIndexFileSchema.parse(committed).heads;

function valueAt(tree: unknown, key: string): string | undefined {
  let value: unknown = tree;
  for (const segment of key.split(".")) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === "string" ? value : undefined;
}

/** The ledger heads `source`'s manifests describe (see the header). */
export function fixtureReviewHeads(
  source: MessageSource,
  locales: readonly string[] = [
    ...new Set([
      ...LOCALES.map((locale) => locale.code),
      ...getLocaleRegistry()
        .list()
        .map((locale) => locale.code),
    ]),
  ],
): FileReviewHead[] {
  const heads = COMMITTED.filter(
    ([kind, , locale]) => kind !== "message" || !locales.includes(locale),
  );
  for (const locale of locales) {
    const committedHeads = new Map(
      COMMITTED.filter(
        ([kind, , code]) => kind === "message" && code === locale,
      ).map((head) => [head[1], head]),
    );
    const meta = (source.meta(locale) ?? {}) as Record<
      string,
      { readonly reviewed?: boolean }
    >;
    for (const [key, record] of Object.entries(meta)) {
      if (!("reviewed" in record)) {
        const head = committedHeads.get(key);
        if (head !== undefined) heads.push(head);
        continue;
      }
      const value = valueAt(source.catalogue(locale), key);
      if (record.reviewed !== true || value === undefined) continue;
      heads.push([
        "message",
        key,
        locale,
        fileTextHash("message", value),
        null,
        "approved",
        "admin",
        "2026-09-08",
      ]);
    }
  }
  return heads;
}

/** `withMessageSource(source, body)`, with the ledger the fixture manifests describe. */
export async function withFixtureReview<T>(
  source: MessageSource,
  body: () => T | Promise<T>,
  locales?: readonly string[],
): Promise<T> {
  resetReviewCache();
  try {
    return await withMessageSource(source, () =>
      withFileReviewIndex(
        fileReviewIndexOf(fixtureReviewHeads(source, locales)),
        body,
      ),
    );
  } finally {
    resetReviewCache();
  }
}

/** One repository file a fixture says a reviewer approved, as it reads in the fixture. */
export interface FileApproval {
  readonly kind: "corridor_file" | "info_page_file";
  /** Repo-relative: `content/pages/de/help.md`. */
  readonly path: string;
  readonly locale: string;
  readonly text: string;
}

/** The committed heads plus one approval per `approvals` entry, for its exact text. */
export function approvedFileHeads(
  approvals: readonly FileApproval[],
): FileReviewHead[] {
  return [
    ...COMMITTED,
    ...approvals.map((approval): FileReviewHead => [
      approval.kind,
      approval.path,
      approval.locale,
      fileTextHash(approval.kind, approval.text),
      null,
      "approved",
      "admin",
      "2026-10-25",
    ]),
  ];
}

/** Run `body` with the committed ledger plus `approvals`. */
export function withApprovedFiles<T>(
  approvals: readonly FileApproval[],
  body: () => T | Promise<T>,
): Promise<T> {
  return withFileReviewIndex(
    fileReviewIndexOf(approvedFileHeads(approvals)),
    body,
  );
}
