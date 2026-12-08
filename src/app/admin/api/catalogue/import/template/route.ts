/**
 * @purpose GET /admin/api/catalogue/import/template: the bulk upload template, or a florist's current list, as CSV or XLSX (012b AC-40)
 * @spec 012b
 *
 * Spec 012b §14.2, §14.10 (TASK-319). `catalogue.edit` is the first statement: no session 401, no
 * permission 403. `format=csv|xlsx`; with `florist=<code>` the file is that florist's export (one
 * row per SKU, size and country with an open price of their `real` products). Always an
 * attachment, `no-store` and `noindex`; the header row is `IMPORT_COLUMNS`' ids in order.
 */
import { z } from "zod";

import { UrlQuerySchema } from "@/lib/boundary";
import { ADMIN_CACHE_HEADER, ADMIN_ROBOTS_HEADER } from "@/lib/admin-headers";
import {
  adminRequestId,
  exportFloristRows,
  importInstructions,
  requirePermission,
} from "@/modules/admin";
import { buildImportFile } from "@/modules/catalog";

export const dynamic = "force-dynamic";

const HEADERS = {
  [ADMIN_CACHE_HEADER.key]: ADMIN_CACHE_HEADER.value,
  [ADMIN_ROBOTS_HEADER.key]: ADMIN_ROBOTS_HEADER.value,
};

const QuerySchema = z
  .object({
    format: z.enum(["csv", "xlsx"]),
    florist: z
      .string()
      .regex(/^[a-z0-9][a-z0-9-]{1,62}$/u)
      .optional(),
  })
  .strict();

const CONTENT_TYPE = {
  csv: "text/csv; charset=utf-8",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
} as const;

export async function GET(request: Request): Promise<Response> {
  const session = await requirePermission("catalogue.edit");
  const params = UrlQuerySchema.parse(new URL(request.url).searchParams);
  const query = QuerySchema.safeParse({
    format: params.get("format") ?? undefined,
    ...(params.get("florist") === null
      ? {}
      : { florist: params.get("florist") }),
  });
  if (!query.success) {
    return new Response(null, { status: 400, headers: HEADERS });
  }
  const { format, florist } = query.data;
  const rows =
    florist === undefined
      ? []
      : await exportFloristRows(
          {
            userId: session.userId,
            requestId: await adminRequestId(),
            roles: session.roles,
          },
          florist,
        );
  const bytes = buildImportFile({
    format,
    rows,
    instructions: importInstructions(),
  });
  const name =
    florist === undefined ? "price-list-template" : `price-list-${florist}`;
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      ...HEADERS,
      "Content-Type": CONTENT_TYPE[format],
      "Content-Disposition": `attachment; filename="${name}.${format}"`,
    },
  });
}
