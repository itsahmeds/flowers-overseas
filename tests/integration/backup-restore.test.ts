/**
 * T-25 (restore half) and T-31 — a `pg_dump -Fc` of the seeded database restores into a fresh
 * database on the stock `postgres:16` server with no error and no warning, `db.backup_verify`'s
 * five counts match, `db:check` passes on the copy, and a passed check is recorded (spec 002
 * AC-25, AC-31; TASK-028, TASK-030).
 *
 * The roles of `0001`/`0018` are cluster-wide and already exist on the server, exactly as the
 * workflow and the runbook create them before a restore into an empty cluster. The R2 upload and
 * the bucket assertions are the workflow's (`.github/workflows/db-backup.yml`, dry-run input).
 * Local, disposable server only (`support/scratch-db.ts`); needs `pg_dump` and `pg_restore` on
 * `PATH`, which the CI runner has.
 */
import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readSeedTree } from "../../seed/check.ts";
import { runSeed } from "../../seed/index.ts";
import { buildSeedPlan } from "../../seed/plan.ts";
import {
  BACKUP_VERIFIED_ACTION,
  BackupManifest,
  backupObjectKey,
  compareCounts,
  countRows,
  recordVerified,
  type RowCounts,
} from "../../src/jobs/backup-verify.ts";
import {
  probeLocalServer,
  scratchDatabase,
  withDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();
const REPO_ROOT = resolve(import.meta.dirname, "../..");
const run = promisify(execFile);

describe.skipIf(server.url === undefined)(
  `T-25, T-31 — dump, restore, verify${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let workDir: string;
    let copyName: string;
    let copy: postgres.Sql;
    let source: RowCounts;
    let restoreStderr: string;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "backup");
      await runSeed(scratch.sql, buildSeedPlan(await readSeedTree(REPO_ROOT)));
      source = await countRows(scratch.sql);
      workDir = await mkdtemp(join(tmpdir(), "fo-backup-"));
      const dump = join(workDir, "db.dump");
      await run("pg_dump", ["-Fc", "-f", dump, "-d", scratch.url], {
        timeout: 120_000,
      });
      copyName = `${scratch.name}_copy`;
      await scratch.sql.unsafe(`CREATE DATABASE "${copyName}"`);
      const copyUrl = withDatabase(server.url as string, copyName);
      const restored = await run(
        "pg_restore",
        ["--exit-on-error", "-d", copyUrl, dump],
        { timeout: 120_000 },
      );
      restoreStderr = restored.stderr;
      copy = postgres(copyUrl, { max: 2, onnotice: () => undefined });
    }, 600_000);

    afterAll(async () => {
      await copy.end({ timeout: 5 });
      await scratch.sql.unsafe(
        `DROP DATABASE IF EXISTS "${copyName}" WITH (FORCE)`,
      );
      await rm(workDir, { recursive: true, force: true });
      await scratch.drop();
    });

    it("AC-31: the restore prints no error and no warning (missing extension, role or function)", () => {
      expect(restoreStderr).toBe("");
    });

    it("AC-25: the five tables hold the source's rows in the copy, none empty", async () => {
      const restored = await countRows(copy);
      expect(restored).toEqual(source);
      expect(compareCounts(source, restored)).toEqual([]);
    });

    it("AC-31: db:check passes against the restored copy", async () => {
      const { stdout } = await run(
        process.execPath,
        [resolve(REPO_ROOT, "scripts/db-check.ts")],
        {
          cwd: REPO_ROOT,
          env: {
            ...process.env,
            DATABASE_URL_UNPOOLED: withDatabase(server.url as string, copyName),
          },
          timeout: 120_000,
        },
      );
      expect(stdout).toContain("RLS coverage:");
    }, 180_000);

    it("AC-25: a passed check is one db.backup_verified audit row keyed by the dump", async () => {
      const manifest = BackupManifest.parse({
        objectKey: backupObjectKey("backups-test", new Date()),
        createdAt: new Date().toISOString(),
        counts: source,
      });
      await recordVerified(scratch.sql, { manifest, durationMs: 1234 });
      const rows = await scratch.sql<
        { entity_id: string; channel: string; duration: number }[]
      >`SELECT entity_id, channel, (after ->> 'durationMs')::int AS duration
          FROM audit_log WHERE action = ${BACKUP_VERIFIED_ACTION}`;
      expect(rows).toEqual([
        { entity_id: manifest.objectKey, channel: "system", duration: 1234 },
      ]);
    });
  },
);
