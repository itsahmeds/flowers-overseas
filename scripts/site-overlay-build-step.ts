/**
 * @purpose `pnpm build`'s locale and link switch step: the admin's switches, read once through the build login, for `next build`'s workers (spec 012b AC-34, AC-35)
 *
 * Next runs no `instrumentation.ts` hook in the build's workers, so the synchronous `shown` and
 * `isPublished()` reads there cannot wait for `primeSiteOverlay()`. Where the deployment reads the
 * database (`cmsSourceFor()`), this step reads the switch rows once as `app_build`
 * (`SITE_OVERLAY_QUERY`, the server's own query), and `scripts/build.ts` hands the overlay to
 * `next build` in `SITE_OVERLAY_BUILD_SNAPSHOT`; `src/config/site-overlays.ts` installs it in each
 * worker. A failed read throws, so the build fails. Without the build login it answers the empty
 * string and the files decide. It prints one line naming the source and no value.
 */
import { cmsSourceFor } from "../src/config/countries.ts";
import { siteOverlayFromRows } from "../src/config/site-overlays.ts";
import {
  BUILD_DATABASE_URL_KEY,
  buildDatabaseConfigured,
} from "../src/lib/build-login.ts";
import { readOverlayRows } from "./catalogue-parity.ts";

/** The switch rows' reader; the test seam. */
export type OverlayRowReader = (target: string) => Promise<unknown[]>;

/** The snapshot for `environment`, or `""` where the files decide. */
export async function siteOverlayBuildStep(
  environment: Readonly<Record<string, string | undefined>> = process.env,
  read: OverlayRowReader = readOverlayRows,
): Promise<string> {
  const source = cmsSourceFor(
    environment["APP_ENV"] ?? "",
    buildDatabaseConfigured(environment),
  );
  if (source === "static") {
    console.log("site-overlay: the repository files (no build database login)");
    return "";
  }
  const overlay = siteOverlayFromRows(
    await read(environment[BUILD_DATABASE_URL_KEY] ?? ""),
  );
  console.log(
    `site-overlay: the database, ${String(Object.keys(overlay.locales).length + Object.keys(overlay.links).length)} switches read through the build login`,
  );
  return JSON.stringify(overlay);
}
