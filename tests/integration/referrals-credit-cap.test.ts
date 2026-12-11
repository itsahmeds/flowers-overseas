/**
 * Spec 050 §14 A-orchestrator-2026-12-10j, AC-48 (a) database half, (b) and (d), T-48's
 * integration half (TASK-630), on migrated PG16 scratch databases, never the shared one.
 *
 *  - (b) the `CHECK` refuses 7 501 and takes 7 500; the up migration over a stored 9 000 raises
 *    `REFERRALS_CREDIT_SHARE_ABOVE_CAP` and leaves the row and the catalogue as they were;
 *    migrate, rollback, migrate passes and lands on the same catalogue.
 *  - (a) a refused admin save leaves `referral_programme` and `audit_log` unchanged.
 *  - (d) the seeded share is 5 000, and so is the column default.
 * The unit half (the schema and checkout's order at the cap) is
 * `tests/unit/referrals-credit-cap.test.ts`. The migration is found by its name, so a renumbering
 * changes nothing here.
 */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { readCatalogue } from "../../scripts/db-check-live.ts";
import { saveReferralProgramme } from "../../src/modules/referrals/index.ts";
import { runnerOf } from "./support/sql-runner.ts";
import {
  MIGRATE_LOCK,
  pgFailure,
  probeLocalServer,
  rolledBack,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The migrate round trip below runs the real migration runner five runs (down, a refused up, up, down, up). Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 1 676 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;

const MIGRATIONS = resolve(import.meta.dirname, "../../db/migrations");
const FORWARD = readdirSync(MIGRATIONS)
  .filter(
    (name) => /^\d{4}_.+\.sql$/u.test(name) && !name.endsWith(".down.sql"),
  )
  .sort();
const MINE =
  FORWARD.find((name) => name.endsWith("_credit_share_cap.sql")) ?? "";
const MY_VERSION = MINE.slice(0, 4);
const BEFORE = FORWARD[FORWARD.indexOf(MINE) - 1]?.slice(0, 4) ?? "";

async function share(sql: Sql): Promise<number | undefined> {
  const [row] = await sql<{ bp: number }[]>`
    SELECT max_credit_share_bp AS bp FROM referral_programme`;
  return row?.bp;
}

async function applied(sql: Sql): Promise<boolean> {
  const [row] = await sql<{ n: number }[]>`
    SELECT count(*)::int AS n FROM schema_migrations WHERE version = ${MY_VERSION}`;
  return row?.n === 1;
}

describe.skipIf(server.url === undefined)(
  `spec 050 credit share cap${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let sql: Sql;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "credit_cap");
      sql = scratch.sql;
    }, 300_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("T-48 (AC-48 d): the seeded share and the column default are 5 000", async () => {
      expect(await share(sql)).toBe(5000);
      const [column] = await sql<{ d: string }[]>`
        SELECT column_default AS d FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'referral_programme'
           AND column_name = 'max_credit_share_bp'`;
      expect(column?.d).toBe("5000");
    });

    it("T-48 (AC-48 b): the CHECK refuses 7 501 and takes 7 500", async () => {
      await rolledBack(sql, async (tx) => {
        const failure = await pgFailure(
          tx,
          (sp) => sp`UPDATE referral_programme SET max_credit_share_bp = 7501`,
        );
        expect([failure.code, failure.constraint]).toEqual([
          "23514",
          "referral_programme_max_credit_share_bp_check",
        ]);
        await tx`UPDATE referral_programme SET max_credit_share_bp = 7500`;
        const [row] = await tx<{ bp: number }[]>`
          SELECT max_credit_share_bp AS bp FROM referral_programme`;
        expect(row?.bp).toBe(7500);
      });
    });

    it("T-48 (AC-48 a): a refused save changes no programme row and writes no audit row", async () => {
      await rolledBack(sql, async (tx) => {
        const [before] = await tx<{ updated_at: Date; n: number }[]>`
          SELECT p.updated_at, (SELECT count(*)::int FROM audit_log) AS n
            FROM referral_programme p`;
        const result = await saveReferralProgramme(
          runnerOf(tx),
          {
            creditValidMonths: 6,
            maxRewardsPerReferrer: 10,
            maxCreditShareBp: 7501,
            cookieDays: 30,
            maxFriendUsesPerCodeDay: 20,
            updatedAt: before?.updated_at.toISOString(),
          },
          null,
        );
        expect(result).toEqual({
          ok: false,
          fieldErrors: {
            maxCreditShareBp: "admin.referrals.creditShareTooHigh",
          },
        });
        const [after] = await tx<{ bp: number; updated_at: Date; n: number }[]>`
          SELECT p.max_credit_share_bp AS bp, p.updated_at,
                 (SELECT count(*)::int FROM audit_log) AS n
            FROM referral_programme p`;
        expect(after).toEqual({
          bp: 5000,
          updated_at: before?.updated_at,
          n: before?.n,
        });
      });
    });
  },
);

describe.skipIf(server.url === undefined)(
  `spec 050 credit share cap migration (AC-48 b)${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let db: ScratchDatabase;

    async function locked<T>(fn: () => Promise<T>): Promise<T> {
      const admin = postgres(server.url as string, {
        max: 1,
        onnotice: () => undefined,
      });
      await admin`SELECT pg_advisory_lock(${MIGRATE_LOCK})`;
      try {
        return await fn();
      } finally {
        await admin`SELECT pg_advisory_unlock(${MIGRATE_LOCK})`;
        await admin.end({ timeout: 5 });
      }
    }

    /** Migrates to the head; the runner's error output when it refuses. */
    async function up(): Promise<string> {
      try {
        await locked(() => runner(db.url));
        return "migrated";
      } catch (error) {
        const stderr = (error as { stderr?: string }).stderr ?? "";
        return `${stderr} ${error instanceof Error ? error.message : String(error)}`;
      }
    }

    beforeAll(async () => {
      db = await scratchDatabase(server.url as string, "credit_cap_rb");
    }, 300_000);

    afterAll(async () => {
      await db.drop();
    });

    it(
      "refuses over a stored 9 000 and changes nothing, then migrate, rollback, migrate",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        expect(MINE).not.toBe("");
        expect(BEFORE < MY_VERSION).toBe(true);
        const head = await readCatalogue(db.sql);

        await locked(() => runner(db.url, ["--down", "--to", BEFORE]));
        expect(await applied(db.sql)).toBe(false);
        await db.sql`UPDATE referral_programme SET max_credit_share_bp = 9000`;
        const atBefore = await readCatalogue(db.sql);

        expect(await up()).toContain("REFERRALS_CREDIT_SHARE_ABOVE_CAP");
        expect(await applied(db.sql)).toBe(false);
        expect(await share(db.sql)).toBe(9000);
        expect(await readCatalogue(db.sql)).toEqual(atBefore);

        await db.sql`UPDATE referral_programme SET max_credit_share_bp = 5000`;
        expect(await up()).toBe("migrated");
        expect(await applied(db.sql)).toBe(true);
        expect(await readCatalogue(db.sql)).toEqual(head);
        await expect(
          db.sql`UPDATE referral_programme SET max_credit_share_bp = 7501`,
        ).rejects.toMatchObject({ code: "23514" });

        await locked(() => runner(db.url, ["--down", "--to", BEFORE]));
        await db.sql`UPDATE referral_programme SET max_credit_share_bp = 10000`;
        await db.sql`UPDATE referral_programme SET max_credit_share_bp = 5000`;
        expect(await up()).toBe("migrated");
        expect(await readCatalogue(db.sql)).toEqual(head);
        expect(await share(db.sql)).toBe(5000);
      },
    );
  },
);
