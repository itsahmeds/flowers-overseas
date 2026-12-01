/**
 * @purpose GET: Google's sign-in callback, no-referrer, a redirect without the query (AC-66)
 * @spec 018
 *
 * Spec 018 §14 A-founder-2026-10-25a S.2, S.3 (TASK-414). `state`, PKCE and `nonce` protect it;
 * the work is `buyerProviderCallback`.
 */
import { buyerProviderCallback } from "@/lib/auth/providers/sign-in";

export const dynamic = "force-dynamic";

export function GET(request: Request): Promise<Response> {
  return buyerProviderCallback(request, "google");
}
