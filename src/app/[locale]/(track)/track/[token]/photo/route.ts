/**
 * @purpose Tracking photo proxy
 * @spec 018
 *
 * `GET /{locale}/track/{token}/photo` (spec 018 §5.3, AC-6, AC-12; TASK-338): the buyer's delivery
 * photo through a token-checked proxy, so the private bucket is never named in a page and the
 * page's CSP needs only `img-src 'self'` (§5.4). The work is `photoResponse()`.
 *
 * The private bucket's storage is spec 006's R2 adapter, read per request by
 * `trackingPhotoStorage()` (TASK-584); where the private bucket is not configured it is
 * `undefined` and every request answers 404, which is also what a missing photo answers.
 */
import { photoResponse, trackingPhotoStorage } from "../tracking-routes";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string; token: string }> },
): Promise<Response> {
  const { token } = await params;
  return photoResponse(token, { storage: trackingPhotoStorage() });
}
