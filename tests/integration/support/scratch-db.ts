/**
 * A migrated scratch database per test file, on a disposable local server only (spec 002 §10
 * T-01 … T-37; TASK-019 … TASK-023).
 *
 * Why scratch databases, and why only on a local server:
 *
 *  - Phase 0 has **one shared database** (spec 002 §13 Q5), and it is the one the live site reads.
 *    A suite that creates rows, drives triggers, enters `app_web` or rolls migrations back must
 *    never touch it, so these suites never run against a remote URL at all — and they read only
 *    `process.env`, never `.env.local`.
 *  - A server on `localhost` / `127.0.0.1` / `::1` is disposable by definition: CI's `postgres:16`
 *    service container (`test-integration`), or a developer's throwaway Postgres 16. On one, each
 *    suite creates `fo_it_<label>_<random>`, applies **every** migration through the real runner
 *    (`node scripts/db-migrate.ts`, the code path of `pnpm db:migrate`), runs against it and drops
 *    it with `WITH (FORCE)` afterwards. Every run therefore proves the migrations apply to an
 *    empty PG16 (AC-4) as a side effect of setting up.
 *  - When no local server answers — a clean clone, where `tests/integration/setup.ts` falls back
 *    to the `.env.example` placeholder — the suites **skip**, with the reason in their title.
 *    **Except in CI** (`CI` set): there a missing server throws, so the job fails rather than
 *    reporting a green run that tested nothing (spec 002 AC-28, TASK-027).
 *
 * Concurrency. Vitest runs integration files in parallel, and the `app_owner` / `app_web` roles
 * of `0001` and the `app_build` role of `0018` are cluster-wide. Three advisory locks on the
 * *base* database's connection:
 *
 *  - `MIGRATE_LOCK` (exclusive while a scratch database is created and migrated), so two `0001`s
 *    never race on `CREATE ROLE`;
 *  - `ROLES_LOCK` (shared for a scratch database's lifetime, exclusive for the round-trip suite),
 *    so `db:rollback --to 0000`, which drops the roles, runs only when no other scratch database
 *    still owns objects through them (T-02);
 *  - `RUNNER_LOCK` (exclusive for every `runner()` call, on a connection of its own), so no two
 *    migrate or rollback runs overlap anywhere on the server. `0018` checks for `app_build` and then
 *    creates it, and its down file drops it once no other database holds a grant for it: two
 *    runners crossing `0018` at once both create the role, or one drops it while the other grants
 *    to it (TASK-643, MIG-1; `build-role-race.test.ts` stages both). Taken inside `MIGRATE_LOCK`
 *    where a caller holds that, and never the other way round, so the two cannot deadlock.
 */
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { promisify } from "node:util";

import postgres from "postgres";

const run = promisify(execFile);

/** Advisory lock keys. Arbitrary but fixed. */
export const MIGRATE_LOCK = 2_002_000_001;
export const ROLES_LOCK = 2_002_000_002;
/** Held by `runner()` for a whole migrate or rollback (TASK-643, MIG-1; see above). */
export const RUNNER_LOCK = 2_002_000_003;

export type Sql = postgres.Sql;
export type Tx = postgres.TransactionSql;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** The base URL of a disposable (local) server, or the reason it is not usable. */
export function localServerUrl(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): { url: string } | { reason: string } {
  const url =
    environment["DATABASE_URL_UNPOOLED"] ?? environment["DATABASE_URL"];
  if (url === undefined || url === "") return { reason: "no DATABASE_URL" };
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return { reason: "DATABASE_URL is not a URL" };
  }
  if (!LOCAL_HOSTS.has(host)) {
    return {
      reason:
        "DATABASE_URL is not a local, disposable server; the shared Phase 0 database is never used",
    };
  }
  return { url };
}

/** `url` with its database name replaced. */
export function withDatabase(url: string, database: string): string {
  const parsed = new URL(url);
  parsed.pathname = `/${database}`;
  return parsed.toString();
}

/**
 * Resolves once, at collection time: the local server's URL when one answers `SELECT 1` within a
 * few seconds, otherwise the reason to skip.
 */
export async function probeLocalServer(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<{
  url?: string;
  reason: string;
}> {
  const result = await probe(environment);
  // Spec 002 AC-28 (TASK-027): in CI a suite never skips for want of a database — the
  // `postgres:16` service container is part of the job, so a missing one is a failure, not a
  // quiet green tick with nothing tested.
  if (result.url === undefined && isCi(environment)) {
    throw new Error(
      `the integration suite needs the Postgres service in CI: ${result.reason}`,
    );
  }
  return result;
}

/** True on a CI runner (GitHub Actions sets `CI=true`). */
export function isCi(
  environment: Readonly<Record<string, string | undefined>>,
): boolean {
  const value = environment["CI"];
  return (
    value !== undefined && value !== "" && value !== "false" && value !== "0"
  );
}

async function probe(
  environment: Readonly<Record<string, string | undefined>>,
): Promise<{ url?: string; reason: string }> {
  const local = localServerUrl(environment);
  if (!("url" in local)) return { reason: local.reason };
  const sql = postgres(local.url, {
    max: 1,
    connect_timeout: 3,
    onnotice: () => undefined,
  });
  try {
    await sql`SELECT 1`;
    return { url: local.url, reason: "" };
  } catch {
    return { reason: "no Postgres answers at the local DATABASE_URL" };
  } finally {
    await sql.end({ timeout: 1 });
  }
}

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

/**
 * Runs the real migration runner against `url`, holding `RUNNER_LOCK` on the base database for the
 * whole run. `args` as for `pnpm db:migrate` / `db:rollback`.
 */
export async function runner(
  url: string,
  args: readonly string[] = [],
): Promise<string> {
  const base = localServerUrl();
  if (!("url" in base)) throw new Error(`runner: ${base.reason}`);
  const lock = postgres(base.url, { max: 1, onnotice: () => undefined });
  try {
    await lock`SELECT pg_advisory_lock(${RUNNER_LOCK})`;
    try {
      const { stdout } = await run(
        process.execPath,
        [resolve(REPO_ROOT, "scripts/db-migrate.ts"), ...args],
        {
          cwd: REPO_ROOT,
          env: { ...process.env, DATABASE_URL_UNPOOLED: url },
          timeout: 120_000,
        },
      );
      return stdout;
    } finally {
      await lock`SELECT pg_advisory_unlock(${RUNNER_LOCK})`;
    }
  } finally {
    await lock.end({ timeout: 5 });
  }
}

export interface ScratchDatabase {
  readonly name: string;
  readonly url: string;
  /** A pool on the scratch database, connected as the server's own (superuser) role. */
  readonly sql: Sql;
  drop(): Promise<void>;
}

/**
 * Creates `fo_it_<label>_<random>` and applies every migration to it. The caller drops it in
 * `afterAll`. `migrate: false` leaves it empty; `rolesLock: "exclusive"` is the round trip's.
 */
export async function scratchDatabase(
  baseUrl: string,
  label: string,
  options: { migrate?: boolean; rolesLock?: "shared" | "exclusive" } = {},
): Promise<ScratchDatabase> {
  const name = `fo_it_${label}_${randomBytes(4).toString("hex")}`;
  const admin = postgres(baseUrl, { max: 1, onnotice: () => undefined });
  const exclusive = options.rolesLock === "exclusive";
  if (exclusive) await admin`SELECT pg_advisory_lock(${ROLES_LOCK})`;
  else await admin`SELECT pg_advisory_lock_shared(${ROLES_LOCK})`;
  await admin`SELECT pg_advisory_lock(${MIGRATE_LOCK})`;
  const url = withDatabase(baseUrl, name);
  try {
    await admin.unsafe(`CREATE DATABASE "${name}"`);
    if (options.migrate !== false) await runner(url);
  } finally {
    await admin`SELECT pg_advisory_unlock(${MIGRATE_LOCK})`;
  }
  const sql = postgres(url, { max: 4, onnotice: () => undefined });
  return {
    name,
    url,
    sql,
    async drop() {
      await sql.end({ timeout: 5 });
      await admin.unsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
      if (exclusive) await admin`SELECT pg_advisory_unlock(${ROLES_LOCK})`;
      else await admin`SELECT pg_advisory_unlock_shared(${ROLES_LOCK})`;
      await admin.end({ timeout: 5 });
    },
  };
}

/** Thrown to end a transaction that must leave nothing behind. */
class Rollback extends Error {}

/** Runs `fn` in a transaction that is always rolled back, and returns its result. */
export async function rolledBack<T>(
  sql: Sql,
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  let result: T | undefined;
  let finished = false;
  try {
    await sql.begin(async (tx) => {
      result = await fn(tx);
      finished = true;
      throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
  if (!finished) throw new Error("rolledBack: the callback did not finish");
  return result as T;
}

/** The parts of a Postgres error a test asserts on. */
export interface PgFailure {
  readonly code: string;
  readonly message: string;
  /** The `CODE` an `ORDER_*`-style trigger raises as its message prefix, if any. */
  readonly raised?: string;
  readonly constraint?: string;
  readonly table?: string;
}

/**
 * Runs `fn` inside a savepoint and returns the Postgres error it raised, or throws when it
 * succeeded. The savepoint keeps the surrounding transaction usable after the expected failure.
 */
export async function pgFailure(
  tx: Tx,
  fn: (sp: Tx) => Promise<unknown>,
): Promise<PgFailure> {
  try {
    await tx.savepoint(async (sp) => {
      await fn(sp);
    });
  } catch (error) {
    if (error instanceof postgres.PostgresError) {
      const raised = /^([A-Z][A-Z_]+):/.exec(error.message)?.[1];
      return {
        code: error.code,
        message: error.message,
        ...(raised === undefined ? {} : { raised }),
        ...(error.constraint_name === undefined
          ? {}
          : { constraint: error.constraint_name }),
        ...(error.table_name === undefined ? {} : { table: error.table_name }),
      };
    }
    throw error;
  }
  throw new Error("expected the statement to fail, and it succeeded");
}

/**
 * Enters the runtime role with the session variables `withDbContext` sets (`src/lib/db.ts`),
 * inside `tx`. Transaction-local, exactly as in production.
 */
export async function asApp(
  tx: Tx,
  context: { role: string; userId?: string; partnerIds?: readonly string[] },
): Promise<void> {
  await tx`SELECT set_config('app.role', ${context.role}, true)`;
  await tx`SELECT set_config('app.user_id', ${context.userId ?? ""}, true)`;
  await tx`SELECT set_config('app.partner_ids', ${(context.partnerIds ?? []).join(",")}, true)`;
  await tx`SELECT set_config('app.request_id', 'integration-test', true)`;
  await tx.unsafe("SET LOCAL ROLE app_web");
}

/**
 * Enters admin context inside `tx` for a fixture write, as the server's own superuser (no RLS):
 * `app.role = 'admin'` and an audit action, transaction-local, as `withDbContext` sets them for
 * an admin command. The guards that admit a write only in admin (`status_flip_guard`, …) then
 * admit it, and the audit trigger records it, exactly as for the application's own command.
 */
export async function asAdminFixture(
  tx: Tx,
  action = "it.fixture",
): Promise<void> {
  await tx`SELECT set_config('app.role', 'admin', true)`;
  await tx`SELECT set_config('app.audit_action', ${action}, true)`;
  await tx`SELECT set_config('app.request_id', 'integration-test', true)`;
}

/**
 * Deletes row `id` of `table` and inserts it again with `columns` replaced, in one transaction.
 * For a fixture value a trigger stamps or freezes on every UPDATE (`updated_at`, `uploaded_at`)
 * but an INSERT keeps; every guard still runs on both statements, so a row the guard will not let
 * go cannot be rewritten this way either.
 */
export async function reinserted(
  sql: Sql,
  table: string,
  id: string,
  columns: Readonly<Record<string, string>>,
): Promise<void> {
  await sql.begin(async (tx) => {
    const [gone] = await tx<{ row: string }[]>`
      DELETE FROM ${tx(table)} AS t WHERE t.id = ${id} RETURNING to_jsonb(t.*)::text AS row`;
    if (gone === undefined)
      throw new Error(`reinserted: no ${table} row ${id}`);
    await tx`
      INSERT INTO ${tx(table)}
      SELECT * FROM jsonb_populate_record(
        NULL::${tx(table)}, ${gone.row}::jsonb || ${JSON.stringify(columns)}::jsonb)`;
  });
}
