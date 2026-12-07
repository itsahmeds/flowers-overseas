/**
 * Reading and installing the locale and site-link switches (spec 012b §2.9, AC-34, AC-35;
 * TASK-304): the global rows of the `locale.*` and `link.*` keys (`SITE_OVERLAY_QUERY`),
 * installed in `src/config/site-overlays.ts` so the locale registry's `shown` and
 * `isPublished()` answer the admin's decision synchronously. `primeSiteOverlay` runs once at boot
 * (`instrumentation.ts`) wherever the deployment reads the database (`cmsSourceFor()`, the
 * country registry's rule); elsewhere the files decide. No cache or catalogue import here, so the
 * instrumentation bundle stays small (`src/lib/invalidate-hooks.ts` gives the reason).
 */
import { sql } from "drizzle-orm";

import { cmsSourceFor } from "@/config/countries";
import {
  SITE_OVERLAY_QUERY,
  type SiteOverlay,
  installSiteOverlay,
  siteOverlayFromRows,
} from "@/config/site-overlays";
import { buildDatabaseConfigured } from "@/lib/build-login";
import { type DbTransaction, withSystemContext } from "@/lib/db";

/** The switch rows, read in the transaction `db` is bound to. */
export async function readSiteOverlay(db: DbTransaction): Promise<SiteOverlay> {
  const rows: unknown = await db.execute(sql.raw(SITE_OVERLAY_QUERY));
  return siteOverlayFromRows(rows as readonly unknown[]);
}

/** Read the switch rows and install them for this process. */
export async function refreshSiteOverlay(
  read: () => Promise<SiteOverlay> = () =>
    withSystemContext("flags.read", readSiteOverlay),
): Promise<SiteOverlay> {
  const overlay = await read();
  installSiteOverlay(overlay);
  return overlay;
}

/** Install the switches at boot where the deployment reads the database; true when it did. */
export async function primeSiteOverlay(
  environment: Readonly<Record<string, string | undefined>> = process.env,
  read?: () => Promise<SiteOverlay>,
): Promise<boolean> {
  const source = cmsSourceFor(
    environment["APP_ENV"] ?? "",
    buildDatabaseConfigured(environment),
  );
  if (source !== "database") return false;
  await refreshSiteOverlay(read);
  return true;
}
