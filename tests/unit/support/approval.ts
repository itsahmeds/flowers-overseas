/**
 * @purpose Tells an implementer's self-approval from the orchestrator's recorded one (TASK-522)
 *
 * An implementer ships new copy `reviewed: false`; approving it is the founder's act, recorded by
 * the orchestrator under the founder's blanket approval of 2026-10-31 (spec 003
 * A-founder-2026-10-31a) with a `record-approval-NNN.py` script, whose `reviewedBy` says so. A test
 * that pins "unreviewed" therefore holds for a key that is either still unreviewed or carries that
 * exact record, and for nothing else.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  AttestationsFileSchema,
  type LedgerEntry,
} from "../../../src/modules/i18n/attestation.ts";
import { fileTextHash } from "../../../src/modules/i18n/file-review.ts";

export interface ReviewRecord {
  readonly reviewed?: boolean;
  readonly reviewedBy?: string;
}

const DELEGATED =
  /^founder \(delegated\), \d{4}-\d{2}-\d{2}: recorded by the orchestrator with record-approval-\d+\.py /u;

/** True for `reviewed: false`, or for `reviewed: true` with the orchestrator's delegated record. */
export function unreviewedOrDelegated(
  record: ReviewRecord | undefined,
): boolean {
  if (record === undefined) return false;
  if (record.reviewed === false) return true;
  return record.reviewed === true && DELEGATED.test(record.reviewedBy ?? "");
}

/** One manifest record with the review the ledger gives its value (the pre-slice-B shape). */
export interface LedgerMetaRecord {
  readonly source: string;
  readonly sourceHash: string;
  readonly retained?: boolean;
  readonly reviewed: boolean;
  readonly reviewedBy?: string;
  readonly reviewedAt?: string;
}

/**
 * A message's review record as the review ledger holds it since spec 012b slice B (§2.9;
 * TASK-302): the newest row of `seed/data/attestations.json` for (key, locale), counted as
 * reviewed only when it is an approval of the value the catalogue serves now. The shape is the
 * old manifest record's, so `unreviewedOrDelegated` reads it unchanged; an imported date keeps the
 * form it was recorded in (`…T00:00:00Z`).
 */
export function messageApproval(
  locale: string,
  key: string,
): ReviewRecord & { readonly reviewedAt?: string } {
  const value =
    valueAt(catalogueOf(`messages/${locale}.json`), key) ??
    valueAt(catalogueOf(`messages/admin/${locale}.json`), key);
  const head = ledgerHeads().get(`${key}|${locale}`);
  if (
    head === undefined ||
    value === undefined ||
    head.decision !== "approved" ||
    head.valueHash !== fileTextHash("message", value)
  ) {
    return { reviewed: false };
  }
  return {
    reviewed: true,
    reviewedBy: head.attesterName,
    reviewedAt: head.attestedAt.replace(/\.000Z$/u, "Z"),
  };
}

/**
 * A committed manifest (`messages/{locale}.meta.json`, or `messages/admin/…` with `admin`) with
 * each record's review from the ledger: what a test that pins "shipped unreviewed" or "carries
 * the founder's record" reads.
 */
export function ledgerMeta(
  locale: string,
  options: { readonly admin?: boolean } = {},
): Record<string, LedgerMetaRecord> {
  const dir = options.admin === true ? "messages/admin" : "messages";
  const manifest = readJson(`${dir}/${locale}.meta.json`) as Record<
    string,
    { source: string; sourceHash: string; retained?: boolean }
  >;
  return Object.fromEntries(
    Object.entries(manifest).map(([key, record]) => [
      key,
      { ...record, ...messageApproval(locale, key) } as LedgerMetaRecord,
    ]),
  );
}

let heads: Map<string, LedgerEntry> | undefined;

/** The newest message row of the committed ledger per (key, locale). */
function ledgerHeads(): Map<string, LedgerEntry> {
  if (heads !== undefined) return heads;
  heads = new Map();
  const rows = AttestationsFileSchema.parse(
    readJson("seed/data/attestations.json"),
  ).rows;
  for (const row of rows) {
    if (row.subjectKind !== "message" || row.localeCode === null) continue;
    const key = `${row.subjectRef}|${row.localeCode}`;
    const seen = heads.get(key);
    if (
      seen === undefined ||
      Date.parse(row.attestedAt) >= Date.parse(seen.attestedAt)
    ) {
      heads.set(key, row);
    }
  }
  return heads;
}

const catalogues = new Map<string, unknown>();

function catalogueOf(path: string): unknown {
  if (!catalogues.has(path)) {
    let tree: unknown;
    try {
      tree = readJson(path);
    } catch {
      tree = undefined;
    }
    catalogues.set(path, tree);
  }
  return catalogues.get(path);
}

function readJson(path: string): unknown {
  return JSON.parse(
    readFileSync(resolve(import.meta.dirname, "../../..", path), "utf8"),
  ) as unknown;
}

function valueAt(tree: unknown, key: string): string | undefined {
  let value: unknown = tree;
  for (const segment of key.split(".")) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Record<string, unknown>)[segment];
  }
  return typeof value === "string" ? value : undefined;
}
