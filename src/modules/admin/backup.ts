/**
 * The catalogue's backup warning (spec 012b §8 "Backups", AC-29; TASK-301).
 *
 * Once the database is the only copy of the catalogue, prices, photos and countries, admin warns
 * on every `/admin/catalogue`, `/admin/media`, `/admin/countries` and `/admin/publish` page while
 * the newest successful `db.backup_verify` (spec 002 AC-25) is older than 48 hours, or absent.
 * Production only: staging and previews share no buyer's data and are rebuilt from the seed.
 *
 * The verification record is spec 002's (TASK-028): the backup workflow writes one `audit_log`
 * row, action `db.backup_verified`, for each restore that passed (`src/jobs/backup-verify.ts`).
 * With none, `lastBackupVerifiedAt()` answers `null` and production shows the warning, which is
 * the truth. The environment is decided first, so no other environment reads anything.
 */
import { BACKUP_VERIFIED_ACTION } from "@/jobs/backup-verify";
import { appEnvironment, type DeploymentEnvironment } from "@/lib/env.schema";
import { logger } from "@/lib/logger";

/** AC-29: the warning shows while the newest verified backup is older than this. */
export const BACKUP_WARNING_MAX_AGE_HOURS = 48;

const HOUR_MS = 3_600_000;

/** The admin nav sections whose pages carry the warning (AC-29). */
export const BACKUP_WARNING_SECTIONS = [
  "catalogue",
  "media",
  "countries",
  "publish",
] as const;

/**
 * True when the warning shows: in `production`, with no verified backup or with the newest one
 * strictly older than 48 hours at `now`. Pure.
 */
export function backupWarningDue(input: {
  readonly environment: DeploymentEnvironment;
  readonly lastVerifiedAt: Date | null;
  readonly now: Date;
}): boolean {
  if (input.environment !== "production") return false;
  if (input.lastVerifiedAt === null) return true;
  return (
    input.now.getTime() - input.lastVerifiedAt.getTime() >
    BACKUP_WARNING_MAX_AGE_HOURS * HOUR_MS
  );
}

/**
 * When the newest successful `db.backup_verify` was recorded, or `null` when none is or the read
 * fails: an unknown backup is shown as no backup, and the page still renders. Loads the database
 * client on first use, so the pure functions above stay importable without it.
 */
export async function lastBackupVerifiedAt(): Promise<Date | null> {
  try {
    const [{ sql }, { withSystemContext }] = await Promise.all([
      import("drizzle-orm"),
      import("@/lib/db"),
    ]);
    const rows = await withSystemContext("db.backup_verify", (db) =>
      db.execute(sql`
        SELECT max(at) AS at FROM audit_log WHERE action = ${BACKUP_VERIFIED_ACTION}`),
    );
    const at: unknown = rows[0]?.["at"];
    if (at === null || at === undefined) return null;
    return at instanceof Date ? at : new Date(String(at));
  } catch (error) {
    logger.warn(
      { error_name: error instanceof Error ? error.name : "unknown" },
      "admin.backup_verified_read_failed",
    );
    return null;
  }
}

export interface BackupWarningDeps {
  readonly environment: DeploymentEnvironment;
  readonly lastVerifiedAt: () => Promise<Date | null>;
  readonly now: () => Date;
}

/** Whether this request's page shows the warning. Reads the record only in `production`. */
export async function catalogueBackupWarning(
  deps: Partial<BackupWarningDeps> = {},
): Promise<boolean> {
  const environment = deps.environment ?? appEnvironment(process.env);
  if (environment !== "production") return false;
  const read = deps.lastVerifiedAt ?? lastBackupVerifiedAt;
  return backupWarningDue({
    environment,
    lastVerifiedAt: await read(),
    now: (deps.now ?? (() => new Date()))(),
  });
}
