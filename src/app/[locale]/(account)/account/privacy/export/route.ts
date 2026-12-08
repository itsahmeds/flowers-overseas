/**
 * @purpose GET: the privacy export file for a signed `export` link
 * @spec 018
 *
 * `GET /{locale}/account/privacy/export?t=` (spec 018 §5.2 "Export", AC-29; TASK-345): for a live
 * `export` token whose file still exists, a 303 to a five-minute signed URL of the private object;
 * a bare 404 for anything else (forged, expired, swept). No session needed: T17 reaches guests too.
 * `no-store`, `noindex`, `no-referrer`.
 */
import { UrlQuerySchema } from "@/lib/boundary";
import { openExport } from "@/modules/customers";

import { asSystemPrivacy } from "../../_parts/account-request";

export const dynamic = "force-dynamic";

const HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
} as const;

/** How long the redirect's signed URL lives. */
const SIGNED_URL_SECONDS = 300;

function notFound(): Response {
  return new Response(null, { status: 404, headers: HEADERS });
}

export async function GET(request: Request): Promise<Response> {
  const token = UrlQuerySchema.parse(new URL(request.url).searchParams).get(
    "t",
  );
  const objectKey = await asSystemPrivacy((db) =>
    openExport(db, token, new Date()),
  );
  if (objectKey === null) return notFound();
  const { R2Storage, r2EnvironmentFrom } = await import("@/lib/storage-r2");
  const r2 = r2EnvironmentFrom(process.env);
  if (r2.privateBucket === undefined) return notFound();
  const url = await new R2Storage(r2.config).getSignedUrl(
    { bucket: r2.privateBucket, objectKey },
    SIGNED_URL_SECONDS,
  );
  return new Response(null, {
    status: 303,
    headers: { ...HEADERS, Location: url },
  });
}
