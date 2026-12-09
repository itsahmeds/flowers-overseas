/**
 * @purpose GET /admin/api/media/[id]/thumb: a photo's small WebP thumbnail for the admin blog cover field (044 AC-18)
 * @spec 044
 *
 * TASK-568. The blog editor's cover field and its picker show a photo in a 168 px box, so they
 * read this scaled-down copy of the stored original (`mediaThumbnail`, shortest side 336 px)
 * instead of the full-size original. The same guard and headers as `../original/route.ts`:
 * `media.review` first, private, never cached, never indexed.
 */
import { ADMIN_CACHE_HEADER, ADMIN_ROBOTS_HEADER } from "@/lib/admin-headers";
import {
  adminRequestId,
  mediaThumbnail,
  requirePermission,
} from "@/modules/admin";

export const dynamic = "force-dynamic";

const HEADERS = {
  [ADMIN_CACHE_HEADER.key]: ADMIN_CACHE_HEADER.value,
  [ADMIN_ROBOTS_HEADER.key]: ADMIN_ROBOTS_HEADER.value,
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await requirePermission("media.review");
  const thumb = await mediaThumbnail(
    {
      userId: session.userId,
      requestId: await adminRequestId(),
      roles: session.roles,
    },
    (await params).id,
  );
  if (thumb === undefined) {
    return new Response(null, { status: 404, headers: HEADERS });
  }
  return new Response(new Uint8Array(thumb), {
    status: 200,
    headers: {
      ...HEADERS,
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
