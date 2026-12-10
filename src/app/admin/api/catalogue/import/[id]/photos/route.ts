/**
 * @purpose POST /admin/api/catalogue/import/[id]/photos: one photo file of an applied upload, matched by file name and stored as the florist's pending photo (012b AC-48)
 * @spec 012b
 *
 * Spec 012b §14.8, §14.10 (TASK-320). Per file, as `POST /admin/api/media`: `media.upload` is
 * the first statement (no session 401, no permission 403, nothing read); a body past 15 MiB plus
 * the form's envelope stops being read. `addImportPhoto` matches the file's name to a
 * `primary_photo` cell of the import (NFC, case-insensitive), refuses an unmatched or ambiguous
 * name, and stores the rest through `uploadPhoto` with every AC-22 rule. The name is compared,
 * never stored, logged or put in a URL. JSON for the drop island (`{ ok, sku }` or
 * `{ ok, reason }`), or a `303` back to the photo step for a plain form post. Never cached,
 * never indexed. No URL is ever fetched.
 */
import { MEDIA_UPLOAD_CONFIG } from "@/config/media-upload";
import { ADMIN_CACHE_HEADER, ADMIN_ROBOTS_HEADER } from "@/lib/admin-headers";
import { sameOrigin } from "@/lib/auth/surface";
import { BytesSchema, type UploadForm, UploadFormSchema } from "@/lib/boundary";
import { readCapped } from "@/lib/read-capped";
import {
  type ImportPhotoResult,
  addImportPhoto,
  adminRequestId,
  requirePermission,
} from "@/modules/admin";

export const dynamic = "force-dynamic";

/** Room for the form's boundaries around the file. */
const ENVELOPE_BYTES = 16 * 1024;
const LIMIT = MEDIA_UPLOAD_CONFIG.maxBytes + ENVELOPE_BYTES;

const HEADERS = {
  [ADMIN_CACHE_HEADER.key]: ADMIN_CACHE_HEADER.value,
  [ADMIN_ROBOTS_HEADER.key]: ADMIN_ROBOTS_HEADER.value,
};

const STATUS: Readonly<Record<string, number>> = {
  too_large: 413,
  closed: 409,
  storage_unconfigured: 503,
  duplicate: 409,
};

function answer(
  request: Request,
  importId: string,
  result: ImportPhotoResult,
): Response {
  const wantsJson = (request.headers.get("accept") ?? "").includes(
    "application/json",
  );
  if (!wantsJson) {
    const query = new URLSearchParams(
      result.ok
        ? { step: "photos", photo: "added", sku: result.sku }
        : { step: "photos", photo: "refused", reason: result.reason },
    );
    return new Response(null, {
      status: 303,
      headers: {
        ...HEADERS,
        Location: `/admin/catalogue/import/${encodeURIComponent(importId)}?${query.toString()}`,
      },
    });
  }
  const status = result.ok ? 201 : (STATUS[result.reason] ?? 422);
  return Response.json(result, { status, headers: HEADERS });
}

export async function POST(
  request: Request,
  { params }: { readonly params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await requirePermission("media.upload");
  if (!sameOrigin(request)) {
    return new Response(null, { status: 403, headers: HEADERS });
  }
  const { id } = await params;
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > LIMIT) {
    await request.body?.cancel();
    return answer(request, id, { ok: false, reason: "too_large" });
  }
  const body = await readCapped(request, LIMIT);
  if (body === undefined) {
    return answer(request, id, { ok: false, reason: "too_large" });
  }
  let upload: UploadForm;
  try {
    upload = UploadFormSchema.parse(
      await new Response(body, {
        headers: { "content-type": request.headers.get("content-type") ?? "" },
      }).formData(),
    );
  } catch {
    return answer(request, id, { ok: false, reason: "empty" });
  }
  const file = upload.files["file"];
  if (file === undefined || file.size === 0) {
    return answer(request, id, { ok: false, reason: "empty" });
  }
  const result = await addImportPhoto(
    {
      userId: session.userId,
      requestId: await adminRequestId(),
      roles: session.roles,
    },
    id,
    file.name,
    BytesSchema.parse(await file.arrayBuffer()),
  );
  return answer(request, id, result);
}
