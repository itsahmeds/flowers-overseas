/**
 * @purpose GET /admin/supply/export: the supply CSV of a country or a florist (030b AC-50)
 * @spec 030b
 *
 * Spec 030b §14.2 B, §14.4 (AC-36, AC-50; TASK-443). `finance.export` first (admin only): no
 * session is 401, any other role 403, and nothing is read. `?country=` or `?partner=` (at least
 * one), plus `includeDemo`; a refused query or an unknown florist is 400 with no data. The file is
 * built in memory (`exportSupplyCsv`), its one audit row written in the same admin transaction,
 * and answered as an attachment with `Cache-Control: no-store, private` and
 * `X-Robots-Tag: noindex, nofollow`. Nothing is written to disk or R2 and nothing is logged.
 */
import { UrlQuerySchema } from "@/lib/boundary";
import { ADMIN_CACHE_HEADER, ADMIN_ROBOTS_HEADER } from "@/lib/admin-headers";
import { adminRequestId, requirePermission } from "@/modules/admin";
import { todayIn } from "@/modules/admin/finance";
import {
  exportSupplyCsv,
  SupplyExportQuerySchema,
} from "@/modules/admin/supply";

export const dynamic = "force-dynamic";

const HEADERS = {
  [ADMIN_CACHE_HEADER.key]: ADMIN_CACHE_HEADER.value,
  [ADMIN_ROBOTS_HEADER.key]: ADMIN_ROBOTS_HEADER.value,
};

const refused = (): Response =>
  Response.json(
    { code: "SUPPLY_EXPORT_QUERY_INVALID" },
    { status: 400, headers: HEADERS },
  );

export async function GET(request: Request): Promise<Response> {
  const session = await requirePermission("finance.export");
  const params = UrlQuerySchema.parse(new URL(request.url).searchParams);
  const parsed = SupplyExportQuerySchema.safeParse({
    country: params.get("country") ?? undefined,
    partner: params.get("partner") ?? undefined,
    includeDemo: params.get("includeDemo") ?? undefined,
  });
  if (!parsed.success) return refused();
  const file = await exportSupplyCsv(
    { userId: session.userId, requestId: await adminRequestId() },
    parsed.data,
    todayIn(session.timeZone, new Date()),
  );
  if (file === null) return refused();
  return new Response(new TextEncoder().encode(file.body), {
    status: 200,
    headers: {
      ...HEADERS,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.filename}"`,
    },
  });
}
