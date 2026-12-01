/**
 * @purpose `pnpm i18n:requests`: every open change request on a UI string, guide or page file, for an implementer to apply in a pull request (AC-33)
 * @spec 012b
 *
 * `pnpm i18n:requests [--target=<postgres url>]` (spec 012b §2.9, AC-33; TASK-303).
 *
 * A reviewer's "Request change" in `/admin/translations` is a `changes_requested` ledger row with
 * a note and, optionally, a suggested text. Repository text is never edited in admin, so this
 * script prints what to change: one block per **open** request, with its locale, its key or file,
 * the note and the suggested text.
 *
 * A request is open while it is its subject's newest ledger row **and** the repository still
 * holds the text it was made on (the row's value hash is the hash of the text in this checkout).
 * Once a pull request changes that text, the request is applied and the subject waits in the
 * queue for a reviewer; the script counts those and does not print them.
 *
 * Connects over `--target`, else `DATABASE_URL_UNPOOLED`, read-only. Never prints the target URL
 * or an attester's name (§8).
 */
import { resolve } from "node:path";
import { parseArgs } from "node:util";

import {
  type FileSubjectKind,
  fileTextHash,
} from "../src/modules/i18n/attestation.ts";
import { type FileSubject, planFileImport } from "./attestations-files.ts";
import { type RequestRow, readRequestRows } from "./attestations-import.ts";

export const CLI_NAME = "i18n:requests";

const REPO_ROOT = resolve(import.meta.dirname, "..");

export interface OpenRequest {
  readonly kind: FileSubjectKind;
  readonly ref: string;
  readonly locale: string;
  readonly note: string;
  readonly suggestedText: string | null;
}

/**
 * The requests among `rows` (each a subject's newest ledger row, a change request) whose text is
 * still the repository's, and how many were applied since.
 */
export function openRequests(
  rows: readonly RequestRow[],
  subjects: readonly Pick<FileSubject, "kind" | "ref" | "locale" | "text">[],
): { readonly open: OpenRequest[]; readonly applied: number } {
  const hashes = new Map(
    subjects.map((subject) => [
      `${subject.kind}|${subject.ref}|${subject.locale}`,
      fileTextHash(subject.kind, subject.text),
    ]),
  );
  const open: OpenRequest[] = [];
  let applied = 0;
  for (const row of rows) {
    const current = hashes.get(
      `${row.subject_kind}|${row.subject_ref}|${row.locale_code}`,
    );
    if (current !== row.value_hash) {
      applied += 1;
      continue;
    }
    open.push({
      kind: row.subject_kind,
      ref: row.subject_ref,
      locale: row.locale_code,
      note: row.note,
      suggestedText: row.suggested_text,
    });
  }
  return { open, applied };
}

function indented(label: string, text: string): string {
  return `  ${label}: ${text.replaceAll("\n", "\n    ")}`;
}

/** The printed list: one block per request, then the count line. */
export function formatRequests(
  open: readonly OpenRequest[],
  applied: number,
): string {
  const blocks = open.map((request) =>
    [
      `${request.locale} ${request.kind === "message" ? "key" : "file"} ${request.ref}`,
      indented("note", request.note),
      ...(request.suggestedText === null
        ? []
        : [indented("suggested", request.suggestedText)]),
    ].join("\n"),
  );
  const summary = `${CLI_NAME}: ${String(open.length)} open, ${String(applied)} applied and waiting for review`;
  return [...blocks, summary].join("\n\n") + "\n";
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: { target: { type: "string" } },
    strict: true,
  });
  const target = values.target ?? process.env["DATABASE_URL_UNPOOLED"];
  if (target === undefined || target === "") {
    process.stderr.write(
      `${CLI_NAME}: pass --target or set DATABASE_URL_UNPOOLED\n`,
    );
    return 1;
  }
  const { open, applied } = openRequests(
    await readRequestRows(target),
    planFileImport(REPO_ROOT).subjects,
  );
  process.stdout.write(formatRequests(open, applied));
  return 0;
}

if (import.meta.url === `file://${process.argv[1] ?? ""}`) {
  process.exitCode = await main();
}
