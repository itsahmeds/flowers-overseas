/**
 * @purpose POST /admin/api/catalogue/import: read an uploaded price list in memory, check it, store only the preview row (012b AC-41, AC-42, AC-47)
 * @spec 012b
 *
 * Spec 012b §14.3, §14.10 (TASK-319). `catalogue.edit` is the first statement. The body stops
 * being read past 2 MB plus the form's envelope; the file is parsed in memory and never written
 * to disk or R2. Its name is read once, for the extension the signature must agree with, and is
 * never stored, logged or put in a URL. A refused file stores nothing and answers `303` to the
 * upload page with the refusal code (and a count or one of our column ids, never a cell value);
 * an accepted one writes one `previewed` `catalogue_import` row and answers `303` to its check.
 */
import { CATALOGUE_IMPORT_LIMITS } from "@/config/catalogue-import";
import { ADMIN_CACHE_HEADER, ADMIN_ROBOTS_HEADER } from "@/lib/admin-headers";
import { sameOrigin } from "@/lib/auth/surface";
import { BytesSchema, type UploadForm, UploadFormSchema } from "@/lib/boundary";
import { readCapped } from "@/lib/read-capped";
import {
  adminRequestId,
  createImportPreview,
  requirePermission,
} from "@/modules/admin";
import {
  type FileRefusal,
  declaredFormat,
  parseImportFile,
} from "@/modules/catalog";

export const dynamic = "force-dynamic";

/** Room for the form's boundaries around the file. */
const ENVELOPE_BYTES = 16 * 1024;
const PAGE = "/admin/catalogue/import";

const HEADERS = {
  [ADMIN_CACHE_HEADER.key]: ADMIN_CACHE_HEADER.value,
  [ADMIN_ROBOTS_HEADER.key]: ADMIN_ROBOTS_HEADER.value,
};

function redirect(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: { ...HEADERS, Location: location },
  });
}

function refused(refusal: FileRefusal): Response {
  const query = new URLSearchParams({ refused: refusal.code });
  if (refusal.count !== undefined) query.set("count", String(refusal.count));
  if (refusal.column !== undefined) query.set("column", refusal.column);
  return redirect(`${PAGE}?${query.toString()}`);
}

export async function POST(request: Request): Promise<Response> {
  const session = await requirePermission("catalogue.edit");
  if (!sameOrigin(request)) {
    return new Response(null, { status: 403, headers: HEADERS });
  }
  const body = await readCapped(
    request,
    CATALOGUE_IMPORT_LIMITS.maxBytes + ENVELOPE_BYTES,
  );
  if (body === undefined) return refused({ code: "too_large" });
  let upload: UploadForm;
  try {
    upload = UploadFormSchema.parse(
      await new Response(body, {
        headers: { "content-type": request.headers.get("content-type") ?? "" },
      }).formData(),
    );
  } catch {
    return refused({ code: "empty" });
  }
  const file = upload.files["file"];
  if (file === undefined || file.size === 0) {
    return refused({ code: "empty" });
  }
  const result = parseImportFile(
    BytesSchema.parse(await file.arrayBuffer()),
    declaredFormat(file.name),
  );
  if (!result.ok) return refused(result.refusal);
  const { id } = await createImportPreview(
    {
      userId: session.userId,
      requestId: await adminRequestId(),
      roles: session.roles,
    },
    result.parsed,
    { fileSha256: result.fileSha256, byteSize: result.byteSize },
  );
  return redirect(`${PAGE}/${id}`);
}
