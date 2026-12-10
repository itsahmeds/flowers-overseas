/**
 * Two scratch databases never race on the cluster-wide `app_build` role (TASK-643, sweep finding
 * MIG-1; spec 002 §10 T-02, spec 012b §5.1 item 1).
 *
 * Roles belong to the cluster, not to a database. `0018_catalogue_build_role.sql` checks for
 * `app_build` and creates it when missing; its down file drops it once no other database holds a
 * privilege for it (`pg_shdepend`). Two runners crossing `0018` at once can therefore both miss the
 * role and both create it (`duplicate key value violates unique constraint
 * "pg_authid_rolname_index"`, CI run 48581128870), or one can drop it while the other is granting
 * to it. The migration is applied and immutable, and production migrates once, so the harness
 * serialises the runner instead: `runner()` holds `RUNNER_LOCK` for the child's whole run.
 *
 * Each case stages the race on purpose rather than hoping for it: a transaction of this file holds
 * `ACCESS EXCLUSIVE` on one database's `public.addon`, which `0018` up and down both reach only after
 * the role statement, so the first runner sits inside its open `0018` transaction while the second
 * one starts. Without the lock the second runner walks into the race and fails; with it the second
 * one waits its turn and both finish.
 *
 * The file holds the exclusive `ROLES_LOCK` (as the round trip does), so no other scratch database
 * exists while it runs and the role's absence can be staged and checked.
 */
import { setTimeout as delay } from "node:timers/promises";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import postgres from "postgres";

import {
  probeLocalServer,
  RUNNER_LOCK,
  runner,
  scratchDatabase,
  withDatabase,
  type ScratchDatabase,
  type Sql,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/** The last version before the build role; `--down --to` it leaves `0018` unapplied. */
const BEFORE_BUILD_ROLE = "0017";
const BUILD_ROLE_VERSION = "0018";
/** What the runner prints for the build-role file it applied or rolled back. */
const APPLIED_UP = "ok 0018_catalogue_build_role.sql";
const APPLIED_DOWN = "ok 0018_catalogue_build_role.down.sql";

/** How long a staged runner may take to reach the point the case waits for. */
const REACH_TIMEOUT_MS = 120_000;

describe.skipIf(server.url === undefined)(
  `MIG-1 — two runners crossing 0018 at once${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let first: ScratchDatabase;
    let secondName: string;
    let secondUrl: string;
    let second: Sql;

    beforeAll(async () => {
      first = await scratchDatabase(server.url as string, "race_a", {
        migrate: false,
        rolesLock: "exclusive",
      });
      secondName = `${first.name}_b`;
      await first.sql.unsafe(`CREATE DATABASE "${secondName}"`);
      secondUrl = withDatabase(server.url as string, secondName);
      second = postgres(secondUrl, { max: 2, onnotice: () => undefined });
    }, 600_000);

    afterAll(async () => {
      await second.end({ timeout: 5 });
      await first.sql.unsafe(
        `DROP DATABASE IF EXISTS "${secondName}" WITH (FORCE)`,
      );
      await first.drop();
    });

    /** Fully migrated, then rolled back to just before `0018`. */
    async function atBeforeBuildRole(url: string): Promise<void> {
      await runner(url);
      await runner(url, ["--down", "--to", BEFORE_BUILD_ROLE]);
    }

    async function buildRoleCount(): Promise<number> {
      const [row] = await first.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM pg_roles WHERE rolname = 'app_build'`;
      return row?.n ?? -1;
    }

    async function hasBuildRoleVersion(sql: Sql): Promise<boolean> {
      const [row] = await sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM schema_migrations WHERE version = ${BUILD_ROLE_VERSION}`;
      return row?.n === 1;
    }

    async function buildCanReadAddon(sql: Sql): Promise<boolean> {
      const [row] = await sql<{ granted: boolean }[]>`
        SELECT has_table_privilege('app_build', 'public.addon', 'SELECT') AS granted`;
      return row?.granted === true;
    }

    /**
     * Holds `ACCESS EXCLUSIVE` on `public.addon` of the database at `url` until `release()`.
     * Resolves once the lock is held.
     */
    async function holdAddon(url: string): Promise<{
      release: () => Promise<void>;
    }> {
      const holder = postgres(url, { max: 1, onnotice: () => undefined });
      let releaseLock: () => void = () => undefined;
      const released = new Promise<void>((resolveRelease) => {
        releaseLock = resolveRelease;
      });
      let markHeld: () => void = () => undefined;
      const held = new Promise<void>((resolveHeld) => {
        markHeld = resolveHeld;
      });
      const transaction = holder.begin(async (tx) => {
        await tx`LOCK TABLE public.addon IN ACCESS EXCLUSIVE MODE`;
        markHeld();
        await released;
      });
      await Promise.race([held, transaction]);
      return {
        async release() {
          releaseLock();
          await transaction;
          await holder.end({ timeout: 5 });
        },
      };
    }

    type Outcome = { ok: true; stdout: string } | { ok: false; error: string };
    interface Started {
      readonly state: { settled: boolean };
      readonly result: Promise<Outcome>;
    }

    /** A runner call whose settlement can be read without awaiting it. */
    function started(url: string, args: readonly string[] = []): Started {
      const state = { settled: false };
      const result = runner(url, args).then(
        (stdout): Outcome => {
          state.settled = true;
          return { ok: true, stdout };
        },
        (error: unknown): Outcome => {
          state.settled = true;
          return {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
          };
        },
      );
      return { state, result };
    }

    /**
     * Waits until the runner on `database` is blocked: on a lock inside that database (the race
     * without the harness lock), or on `RUNNER_LOCK` (its turn with it), or until it settled.
     */
    async function untilBlocked(
      database: string,
      state: { settled: boolean },
    ): Promise<void> {
      const deadline = Date.now() + REACH_TIMEOUT_MS;
      while (Date.now() < deadline) {
        if (state.settled) return;
        const [row] = await first.sql<{ inside: number; queued: number }[]>`
          SELECT
            (SELECT count(*)::int FROM pg_stat_activity
             WHERE datname = ${database} AND wait_event_type = 'Lock') AS inside,
            (SELECT count(*)::int FROM pg_locks
             WHERE locktype = 'advisory' AND NOT granted
               AND classid::text = '0' AND objid::text = ${String(RUNNER_LOCK)}
               AND objsubid = 1) AS queued`;
        if ((row?.inside ?? 0) > 0 || (row?.queued ?? 0) > 0) return;
        await delay(100);
      }
      throw new Error(
        `the runner on ${database} neither blocked nor finished within ${REACH_TIMEOUT_MS} ms`,
      );
    }

    /**
     * The staged race: `public.addon` of `held` is locked, `runFirst` starts and blocks inside its
     * open `0018` transaction, `runSecond` starts and blocks (inside `secondDatabase`, or queued on
     * `RUNNER_LOCK`), then the lock goes and both run to the end.
     */
    async function race(
      held: { url: string; database: string },
      runFirst: () => Started,
      secondDatabase: string,
      runSecond: () => Started,
    ): Promise<[Outcome, Outcome]> {
      const lock = await holdAddon(held.url);
      const firstRun = runFirst();
      let secondRun: Started;
      try {
        await untilBlocked(held.database, firstRun.state);
        secondRun = runSecond();
        await untilBlocked(secondDatabase, secondRun.state);
      } finally {
        await lock.release();
      }
      return Promise.all([firstRun.result, secondRun.result]);
    }

    it("MIG-1: role owned by another database — the 0018 down file keeps app_build while a second database still grants to it, and drops it with the last one", async () => {
      await runner(first.url);
      await runner(secondUrl);
      expect(await buildRoleCount()).toBe(1);

      await runner(first.url, ["--down", "--to", BEFORE_BUILD_ROLE]);
      expect(await buildRoleCount()).toBe(1);
      expect(await buildCanReadAddon(second)).toBe(true);

      await runner(secondUrl, ["--down", "--to", BEFORE_BUILD_ROLE]);
      expect(await buildRoleCount()).toBe(0);
    }, 600_000);

    it("MIG-1: concurrent up — two runners creating app_build at once both apply 0018, and the role exists once", async () => {
      await atBeforeBuildRole(first.url);
      await atBeforeBuildRole(secondUrl);
      // The race needs the role absent from the whole cluster: the exclusive ROLES_LOCK keeps
      // every other scratch database away, and both of these stand before 0018.
      expect(await buildRoleCount()).toBe(0);

      // A creates app_build in its open 0018 transaction, then waits on public.addon; B looks for
      // the role A has not committed, so it creates it too (or, serialised, waits its turn).
      const [ranA, ranB] = await race(
        { url: first.url, database: first.name },
        () => started(first.url),
        secondName,
        () => started(secondUrl),
      );

      // `toEqual` on the whole outcome, so a red run prints the runner's own error message.
      expect(ranA).toEqual({
        ok: true,
        stdout: expect.stringContaining(APPLIED_UP),
      });
      expect(ranB).toEqual({
        ok: true,
        stdout: expect.stringContaining(APPLIED_UP),
      });
      expect(await buildRoleCount()).toBe(1);
      expect(await hasBuildRoleVersion(first.sql)).toBe(true);
      expect(await hasBuildRoleVersion(second)).toBe(true);
      expect(await buildCanReadAddon(first.sql)).toBe(true);
      expect(await buildCanReadAddon(second)).toBe(true);
    }, 600_000);

    it("MIG-1: down during up — one database rolls 0018 back while another applies it over the existing role; the role and the second database's grants survive", async () => {
      await runner(first.url);
      await atBeforeBuildRole(secondUrl);
      // Role already present: B's 0018 skips CREATE ROLE and only grants.
      expect(await buildRoleCount()).toBe(1);

      // B grants USAGE to app_build in its open 0018 transaction and waits on public.addon; A
      // rolls back past 0018, sees no committed grant from B and drops the role (or, serialised,
      // waits its turn and keeps it).
      const [ranUp, ranDown] = await race(
        { url: secondUrl, database: secondName },
        () => started(secondUrl),
        first.name,
        () => started(first.url, ["--down", "--to", BEFORE_BUILD_ROLE]),
      );

      expect(ranUp).toEqual({
        ok: true,
        stdout: expect.stringContaining(APPLIED_UP),
      });
      expect(ranDown).toEqual({
        ok: true,
        stdout: expect.stringContaining(APPLIED_DOWN),
      });
      expect(await buildRoleCount()).toBe(1);
      expect(await hasBuildRoleVersion(second)).toBe(true);
      expect(await hasBuildRoleVersion(first.sql)).toBe(false);
      expect(await buildCanReadAddon(second)).toBe(true);
    }, 600_000);
  },
);
