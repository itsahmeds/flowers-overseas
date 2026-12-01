/**
 * @purpose `pnpm review:index`: the ledger's answer for repository text into the generated index the render path reads (AC-30, AC-32)
 * @spec 012b
 *
 * `pnpm review:index [--target=<postgres url>] [--check]` (spec 012b §2.9; TASK-302).
 *
 * Writes `src/modules/i18n/file-review.generated.json`: the newest ledger row of every UI string,
 * guide file and info or legal page file (`./src/modules/i18n/file-review.ts` reads it).
 *
 *  - With no `--target`, from `seed/data/attestations.json`, the ledger's database-independent
 *    form that `db:seed` replays; that is the committed file, and `--check` exits 1 when the
 *    committed file is not what the ledger file gives.
 *  - With `--target`, from that database's `public.review_file_heads()` (migration `0057`),
 *    read-only. `scripts/build.ts` runs this step (`fileReviewBuildStep`) wherever the build reads
 *    the database, so an approval recorded in `/admin/translations` reaches the next build; a
 *    failed read fails the build (§2.0 item 2: no build without the database). The build
 *    completes the database's rows with the committed file's (`withCommittedRows`). A database
 *    that predates migration 0057 (SQLSTATE 42883: Railway migrates after the build) leaves the
 *    committed file in place; any other failed read fails the build.
 *
 * The target URL is never printed (it carries a password); no attester name is read (§8).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { cmsSourceFor } from "../src/config/countries.ts";
import {
  BUILD_DATABASE_URL_KEY,
  buildDatabaseConfigured,
} from "../src/lib/build-login.ts";
import { AttestationsFileSchema } from "../src/modules/i18n/attestation.ts";
import {
  type FileReviewHead,
  type FileReviewIndexFile,
  fileReviewIndexFileOf,
  formatFileReviewIndexFile,
  sortFileReviewHeads,
} from "../src/modules/i18n/file-review.ts";
import { readIndexFromDatabase } from "./attestations-import.ts";

export const CLI_NAME = "review:index";

const REPO_ROOT = resolve(import.meta.dirname, "..");
export const INDEX_PATH = join(
  REPO_ROOT,
  "src",
  "modules",
  "i18n",
  "file-review.generated.json",
);
const ATTESTATIONS_PATH = join(REPO_ROOT, "seed", "data", "attestations.json");

/** The index the committed ledger file gives. */
export function indexFromAttestationsFile(
  path: string = ATTESTATIONS_PATH,
): FileReviewIndexFile {
  const file = AttestationsFileSchema.parse(
    JSON.parse(readFileSync(path, "utf8")),
  );
  return fileReviewIndexFileOf(file.rows);
}

/**
 * The database's heads, completed by the committed ledger file's: a subject keeps the newer of
 * the two rows (the database's on the same day). The committed rows are ledger rows `db:seed`
 * replays into every database, so this changes nothing once they are replayed, and a build that
 * runs before the replay cannot read every imported approval as missing.
 */
export function withCommittedRows(
  database: FileReviewIndexFile,
  committed: FileReviewIndexFile,
): FileReviewIndexFile {
  const key = (head: FileReviewHead): string =>
    `${head[0]}|${head[1]}|${head[2]}`;
  const heads = new Map(database.heads.map((head) => [key(head), head]));
  for (const head of committed.heads) {
    const seen = heads.get(key(head));
    if (seen === undefined || head[7] > seen[7]) heads.set(key(head), head);
  }
  return { version: 1, heads: sortFileReviewHeads([...heads.values()]) };
}

/** Postgres's `undefined_function` (SQLSTATE 42883): the database predates migration 0057. */
function isUndefinedFunction(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "42883"
  );
}

/** The build's step: where the deployment reads the database, the index from its ledger. */
export async function fileReviewBuildStep(
  environment: Readonly<Record<string, string | undefined>> = process.env,
  read: (
    target: string,
  ) => Promise<FileReviewIndexFile> = readIndexFromDatabase,
): Promise<void> {
  const source = cmsSourceFor(
    environment["APP_ENV"] ?? "",
    buildDatabaseConfigured(environment),
  );
  if (source === "static") {
    console.log(
      "review-index: the committed ledger file (no build database login for this environment)",
    );
    return;
  }
  let database: FileReviewIndexFile;
  try {
    database = await read(environment[BUILD_DATABASE_URL_KEY] ?? "");
  } catch (error) {
    // Railway migrates after the build (preDeployCommand), so the first build after migration
    // 0057 merges reads a database that does not have the function yet. Failing here would stop
    // the deploy that runs the migration; the committed ledger file is that migration's state.
    if (!isUndefinedFunction(error)) throw error;
    console.log(
      "review-index: review_file_heads() not in this database yet, using the committed ledger file",
    );
    return;
  }
  const index = withCommittedRows(database, indexFromAttestationsFile());
  writeFileSync(INDEX_PATH, formatFileReviewIndexFile(index));
  console.log(
    `review-index: the database, ${String(index.heads.length)} repository subjects read through the build login`,
  );
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      target: { type: "string" },
      check: { type: "boolean" },
    },
    strict: true,
  });
  const index =
    values.target === undefined
      ? indexFromAttestationsFile()
      : await readIndexFromDatabase(values.target);
  const text = formatFileReviewIndexFile(index);
  if (values.check === true) {
    if (readFileSync(INDEX_PATH, "utf8") === text) return 0;
    process.stderr.write(
      `${CLI_NAME}: src/modules/i18n/file-review.generated.json is not what the ledger gives; run \`pnpm ${CLI_NAME}\`\n`,
    );
    return 1;
  }
  writeFileSync(INDEX_PATH, text);
  process.stdout.write(
    `${CLI_NAME}: ${String(index.heads.length)} repository subjects\n`,
  );
  return 0;
}

if (import.meta.url === `file://${process.argv[1] ?? ""}`) {
  process.exitCode = await main();
}
