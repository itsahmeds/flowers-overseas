/**
 * @purpose The existence manifest step of `pnpm build`: `dataAsOf` before the build, the manifest after it (spec 012b §2.3, AC-5, AC-38)
 *
 * TASK-295. `scripts/build.ts` calls both; they live here so that the build entry itself writes no
 * file (spec 005 AC-31's scan of `scripts/build.ts`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import postgres from "postgres";
import { z } from "zod";

import {
  EXISTENCE_MANIFEST_FILE,
  existenceManifestOf,
} from "../src/lib/existence.ts";

/**
 * True when `url`'s host is under the `.invalid` top-level name, which never resolves (RFC 6761
 * §6.4): such a URL is a placeholder and names no database. It is how CI's `container` job builds
 * the image with no credential (spec 040 AC-8; its `BUILD_URL_SENTINEL`, spec 012b AC-4). Any
 * other host, or a URL `URL` cannot parse, is connected to as before (TASK-647).
 */
function namesNoDatabase(url: string): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  const name = host.toLowerCase().replace(/\.$/u, "");
  return name === "invalid" || name.endsWith(".invalid");
}

/**
 * The database's `now()`, or `null` for a build that reads no database: no build login, or one
 * whose host is a `.invalid` placeholder. A real login whose database cannot be reached throws,
 * so the build fails rather than ship a manifest with no stamp (spec 012b §2.0 item 2, AC-38).
 */
export async function readDataAsOf(
  url: string | undefined,
): Promise<string | null> {
  if (url === undefined || url === "" || namesNoDatabase(url)) return null;
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 10 });
  try {
    const [row] = await sql<{ now: string }[]>`
      SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS now`;
    if (row === undefined) throw new Error("SELECT now() returned no row");
    return row.now;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** The part of Next's `prerender-manifest.json` the manifest reads (a file is a boundary). */
const PrerenderManifestSchema = z.object({
  routes: z.record(z.string(), z.unknown()).default({}),
});

/** The part of a prerendered route's `.meta` file read here: its status, absent for a 200. */
const RouteMetaSchema = z.object({ status: z.number().int().optional() });

/**
 * The route paths the build emitted as pages. A route prerendered as a 404 is no page: a leaf
 * whose `generateStaticParams` owns no locale gets its parent's locales from Next and renders
 * `notFound()` in each (spec 048's sent pages in `de` and `pl`), and a page whose flag is off at
 * the build renders `notFound()` (TASK-530, QA-28). Next records that status in the route's
 * `.meta` file only, so `statusOf` reads it.
 */
export function emittedRoutePaths(
  prerenderManifest: unknown,
  statusOf: (routePath: string) => number | undefined,
): string[] {
  const { routes } = PrerenderManifestSchema.parse(prerenderManifest);
  return Object.keys(routes).filter((path) => statusOf(path) !== 404);
}

/** The status Next stored for a prerendered route of `distDir`, or `undefined` for a 200. */
function prerenderedStatus(
  distDir: string,
  routePath: string,
): number | undefined {
  const file = join(
    distDir,
    "server",
    "app",
    `${routePath === "/" ? "/index" : routePath}.meta`,
  );
  if (!existsSync(file)) return undefined;
  return RouteMetaSchema.parse(JSON.parse(readFileSync(file, "utf8"))).status;
}

/** Write the manifest of the build in `distDir` (and its standalone copy). */
export function writeExistenceManifest(
  distDir: string,
  dataAsOf: string | null,
): { count: number; existenceHash: string } {
  const prerender: unknown = JSON.parse(
    readFileSync(join(distDir, "prerender-manifest.json"), "utf8"),
  );
  const manifest = existenceManifestOf(
    emittedRoutePaths(prerender, (path) => prerenderedStatus(distDir, path)),
    dataAsOf,
  );
  const body = `${JSON.stringify(manifest)}\n`;
  writeFileSync(join(distDir, EXISTENCE_MANIFEST_FILE), body);
  const standalone = join(distDir, "standalone", ".next");
  if (existsSync(join(distDir, "standalone"))) {
    mkdirSync(standalone, { recursive: true });
    writeFileSync(join(standalone, EXISTENCE_MANIFEST_FILE), body);
  }
  return { count: manifest.urls.length, existenceHash: manifest.existenceHash };
}
