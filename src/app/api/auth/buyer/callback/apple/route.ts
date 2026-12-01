/**
 * @purpose POST: Apple's form_post sign-in callback, no-referrer, a redirect without the query (AC-66)
 * @spec 018
 *
 * Spec 018 §14 A-founder-2026-10-25a S.2, S.3 (TASK-414). A cross-site `POST` from
 * `appleid.apple.com`, so no Origin check of ours: `state`, PKCE and `nonce` protect it, and its
 * transient cookies are `SameSite=None`. The work is `buyerProviderCallback`.
 */
import { buyerProviderCallback } from "@/lib/auth/providers/sign-in";

export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return buyerProviderCallback(request, "apple");
}
