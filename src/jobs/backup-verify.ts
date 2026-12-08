/**
 * `db.backup_verify` (spec 002 §2 "Jobs", §11, AC-25; TASK-028): the newest nightly dump, restored
 * into a scratch database, holds the rows the source held when it was taken.
 *
 * Where it runs. The restore needs `pg_restore` and a database nobody else uses, and the spec puts
 * both in the backup workflow (`.github/workflows/db-backup.yml`: "restores the newest dump into
 * the CI Postgres 16 service"). So the workflow runs it through `scripts/db-backup.ts`, not the
 * Railway worker; the pg-boss queue `db.backup_verify` stays registered with its payload (the
 * dump's object key) and no worker handler.
 *
 *  - **The manifest** is written beside each dump at dump time: its key, its time and the row
 *    counts of the five tables of AC-25 in the source, read just before `pg_dump` starts.
 *  - **The check** counts the same five tables in the restored copy. Every count must equal the
 *    manifest's and be above zero: all five are seeded reference or catalogue tables, so a zero is
 *    an empty restore, never a real database.
 *  - **The record** of a passed check is one `audit_log` row (`db.backup_verified`, channel
 *    `system`) in the source database: admin's backup warning (spec 012b AC-29) and the ops
 *    monitor read the newest one. A failed check writes nothing, so the record ages and both warn.
 *
 * No relative import: `scripts/db-backup.ts` loads this file with Node's own TypeScript support.
 * No driver import either (spec 001 AC-57): the caller passes its connection as `SqlClient`.
 */
import { z } from "zod";

/** AC-25's five tables, in the order the step summary prints them. */
export const BACKUP_VERIFY_TABLES = [
  "country",
  "product",
  "country_price",
  "fulfillment_partner",
  "order_transition",
] as const;

export type BackupTable = (typeof BACKUP_VERIFY_TABLES)[number];
export type RowCounts = Readonly<Record<BackupTable, number>>;

/** The default prefix; `backups-test` is the dry-run prefix of T-25. */
export const BACKUP_PREFIXES = ["backups", "backups-test"] as const;
export type BackupPrefix = (typeof BACKUP_PREFIXES)[number];

/** The audit action of a passed verification (`audit_log_action_check` shape). */
export const BACKUP_VERIFIED_ACTION = "db.backup_verified";

const DUMP_KEY =
  /^(backups|backups-test)\/\d{4}\/\d{2}\/\d{2}\/flowers-overseas-\d{8}T\d{6}Z\.dump$/;

const count = z.number().int().nonnegative();

const CountRow = z.object({
  country: count,
  product: count,
  country_price: count,
  fulfillment_partner: count,
  order_transition: count,
});

export const BackupManifest = z
  .object({
    objectKey: z.string().regex(DUMP_KEY),
    createdAt: z.iso.datetime(),
    counts: CountRow.strict(),
  })
  .strict();
export type BackupManifest = z.infer<typeof BackupManifest>;

/** `{prefix}/YYYY/MM/DD/flowers-overseas-YYYYMMDDTHHMMSSZ.dump`, in UTC. Pure. */
export function backupObjectKey(prefix: BackupPrefix, at: Date): string {
  const iso = at.toISOString();
  const [year, month, day] = [
    iso.slice(0, 4),
    iso.slice(5, 7),
    iso.slice(8, 10),
  ];
  const stamp = `${year}${month}${day}T${iso.slice(11, 13)}${iso.slice(14, 16)}${iso.slice(17, 19)}Z`;
  return `${prefix}/${year}/${month}/${day}/flowers-overseas-${stamp}.dump`;
}

/** The manifest's key beside its dump. Pure. */
export function manifestKey(dumpKey: string): string {
  return dumpKey.replace(/\.dump$/, ".manifest.json");
}

/**
 * The newest dump key under `prefix` among `keys` (a bucket listing), or `null`. Keys sort by
 * time because the date path and the stamp are zero-padded UTC. Anything else is ignored. Pure.
 */
export function newestDumpKey(
  keys: readonly string[],
  prefix: BackupPrefix,
): string | null {
  const dumps = keys
    .map((key) => key.trim())
    .filter((key) => key.startsWith(`${prefix}/`) && DUMP_KEY.test(key))
    .sort();
  return dumps.at(-1) ?? null;
}

export interface CountMismatch {
  readonly table: BackupTable;
  readonly expected: number;
  readonly restored: number;
}

/** Every table whose restored count differs from the manifest's or is zero. Pure. */
export function compareCounts(
  expected: RowCounts,
  restored: RowCounts,
): readonly CountMismatch[] {
  return BACKUP_VERIFY_TABLES.filter(
    (table) => restored[table] !== expected[table] || restored[table] === 0,
  ).map((table) => ({
    table,
    expected: expected[table],
    restored: restored[table],
  }));
}

/** The one method of a postgres.js connection this file uses. */
export interface SqlClient {
  unsafe(query: string, parameters?: string[]): PromiseLike<unknown>;
}

/** The five counts in one statement, so they are one snapshot. */
export async function countRows(sql: SqlClient): Promise<RowCounts> {
  const rows = await sql.unsafe(
    `SELECT ${BACKUP_VERIFY_TABLES.map(
      (table) => `(SELECT count(*)::int FROM public.${table}) AS ${table}`,
    ).join(", ")}`,
  );
  return CountRow.parse(z.array(z.unknown()).length(1).parse(rows)[0]);
}

/** The record of a passed verification, in the source database (one `audit_log` row). */
export async function recordVerified(
  sql: SqlClient,
  input: { readonly manifest: BackupManifest; readonly durationMs: number },
): Promise<void> {
  await sql.unsafe(
    `INSERT INTO audit_log
       (actor_label, action, entity_table, entity_id, after, request_id, channel)
     VALUES ('db-backup workflow', $1, 'backup', $2, $3::text::jsonb, 'system:db.backup_verify', 'system')`,
    [
      BACKUP_VERIFIED_ACTION,
      input.manifest.objectKey,
      JSON.stringify({
        counts: input.manifest.counts,
        createdAt: input.manifest.createdAt,
        durationMs: input.durationMs,
      }),
    ],
  );
}
