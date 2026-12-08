/**
 * `pnpm db:backup <manifest|newest|verify>` — the database half of the nightly backup workflow
 * (spec 002 §2, AC-25, T-25; TASK-028; `.github/workflows/db-backup.yml`).
 *
 *  - `manifest --prefix backups` prints the manifest of the dump about to be taken: its object key
 *    (`backups/YYYY/MM/DD/…`) and the five row counts of the source over `DATABASE_URL_UNPOOLED`.
 *  - `newest --prefix backups` reads a bucket listing on stdin (`aws s3 ls --recursive` lines or
 *    bare keys) and prints the newest dump key, or exits 1 when there is none.
 *  - `verify --manifest <file> [--no-record]` counts the same tables in the restored copy over
 *    `SCRATCH_DATABASE_URL`, compares them with the manifest, and on a pass records it in the
 *    source (`audit_log`, `db.backup_verified`) unless `--no-record`. On a mismatch it prints a
 *    `::warning::` line per table and exits 1, so the run goes red and GitHub mails the founder.
 *
 * The connection strings come only from the environment the workflow sets; this script loads no
 * `.env` file, so a local run never reaches the database `.env.local` names by accident. Output
 * carries keys, counts and durations, never a connection string or a row.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  BACKUP_PREFIXES,
  BACKUP_VERIFY_TABLES,
  BackupManifest,
  backupObjectKey,
  compareCounts,
  countRows,
  newestDumpKey,
  recordVerified,
  type BackupPrefix,
} from "../src/jobs/backup-verify.ts";
import { resolveDirectUrl } from "./db-migrate.ts";

export interface BackupArgs {
  readonly command: "manifest" | "newest" | "verify";
  readonly prefix: BackupPrefix;
  readonly manifest?: string;
  readonly record: boolean;
}

/** Parses the command line; throws on anything unknown. Pure. */
export function parseBackupArgs(argv: readonly string[]): BackupArgs {
  const [command, ...rest] = argv;
  if (command !== "manifest" && command !== "newest" && command !== "verify") {
    throw new Error("usage: db:backup <manifest|newest|verify> [options]");
  }
  let prefix: BackupPrefix = "backups";
  let manifest: string | undefined;
  let record = true;
  for (let index = 0; index < rest.length; index += 1) {
    const flag = rest[index];
    if (flag === "--no-record") {
      record = false;
    } else if (flag === "--prefix" || flag === "--manifest") {
      const value = rest[index + 1];
      if (value === undefined) throw new Error(`${flag} needs a value`);
      index += 1;
      if (flag === "--manifest") {
        manifest = value;
      } else if ((BACKUP_PREFIXES as readonly string[]).includes(value)) {
        prefix = value as BackupPrefix;
      } else {
        throw new Error(
          `--prefix must be one of ${BACKUP_PREFIXES.join(", ")}`,
        );
      }
    } else {
      throw new Error(`unknown option ${String(flag)}`);
    }
  }
  if (command === "verify" && manifest === undefined) {
    throw new Error("verify needs --manifest <file>");
  }
  return {
    command,
    prefix,
    record,
    ...(manifest === undefined ? {} : { manifest }),
  };
}

/** The keys of a listing: the last field of each non-empty line. Pure. */
export function listingKeys(listing: string): string[] {
  return listing
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/).pop() ?? "")
    .filter((key) => key !== "");
}

/* c8 ignore start -- the connected half; exercised by the workflow and T-25's integration test */

async function connect(url: string) {
  const { default: postgres } = await import("postgres");
  return postgres(url, { max: 1, prepare: false, onnotice: () => undefined });
}

function scratchUrl(environment: NodeJS.ProcessEnv): string {
  return resolveDirectUrl({
    DATABASE_URL_UNPOOLED: environment["SCRATCH_DATABASE_URL"],
  });
}

async function main(): Promise<void> {
  const args = parseBackupArgs(process.argv.slice(2));
  if (args.command === "newest") {
    const key = newestDumpKey(
      listingKeys(readFileSync(0, "utf8")),
      args.prefix,
    );
    if (key === null) throw new Error(`no dump under ${args.prefix}/`);
    console.log(key);
    return;
  }
  if (args.command === "manifest") {
    const source = await connect(resolveDirectUrl(process.env));
    try {
      const createdAt = new Date();
      const manifest = BackupManifest.parse({
        objectKey: backupObjectKey(args.prefix, createdAt),
        createdAt: createdAt.toISOString(),
        counts: await countRows(source),
      });
      console.log(JSON.stringify(manifest));
    } finally {
      await source.end({ timeout: 5 });
    }
    return;
  }
  const started = Date.now();
  const manifest = BackupManifest.parse(
    JSON.parse(readFileSync(args.manifest ?? "", "utf8")),
  );
  const scratch = await connect(scratchUrl(process.env));
  let mismatches;
  let restored;
  try {
    restored = await countRows(scratch);
    mismatches = compareCounts(manifest.counts, restored);
  } finally {
    await scratch.end({ timeout: 5 });
  }
  console.log(`db.backup_verify: ${manifest.objectKey}`);
  for (const table of BACKUP_VERIFY_TABLES) {
    console.log(
      `  ${table}: ${String(manifest.counts[table])} in the source, ${String(restored[table])} restored`,
    );
  }
  if (mismatches.length > 0) {
    for (const mismatch of mismatches) {
      console.log(
        `::warning::db.backup_verify failed: ${mismatch.table} expected ${String(mismatch.expected)}, restored ${String(mismatch.restored)}`,
      );
    }
    process.exitCode = 1;
    return;
  }
  if (args.record) {
    const source = await connect(resolveDirectUrl(process.env));
    try {
      await recordVerified(source, {
        manifest,
        durationMs: Date.now() - started,
      });
    } finally {
      await source.end({ timeout: 5 });
    }
  }
  console.log(
    `db.backup_verify: passed${args.record ? ", recorded" : " (not recorded)"}`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    console.error(
      `db:backup: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });
}

/* c8 ignore stop */
