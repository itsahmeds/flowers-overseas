/**
 * Auth.js's Google and Apple OpenID Connect providers for the buyer surface (spec 018 §14
 * A-founder-2026-10-25a S.2; AC-64; TASK-414). The only place a provider is configured.
 *
 *  - Scopes exactly `openid email profile` (Google) and `name email` (Apple); authorisation code
 *    flow with PKCE `S256`, `state` and `nonce`; Apple answers with `response_mode=form_post`.
 *  - Endpoints are written out, so neither start nor callback fetches a discovery document: the
 *    only requests to a provider are the browser's redirect and the code exchange.
 *  - `profile()` keeps `sub`, the email and the name; the picture is never read (`image` null).
 *  - `allowDangerousEmailAccountLinking` lets Auth.js link a provider to an existing user by email,
 *    and only ever after the surface's `signIn` decision has found that email trusted (S.3 item
 *    3): an untrusted email never reaches the link.
 */
import Apple from "@auth/core/providers/apple";
import Google from "@auth/core/providers/google";
import type { Provider } from "@auth/core/providers";

import type {
  AppleProviderConfig,
  GoogleProviderConfig,
} from "../../env.auth";
import { appleClientSecret } from "./apple-secret";
import { AppleUserFieldSchema, ProviderClaimsSchema } from "./claims";

export const GOOGLE_ENDPOINTS = {
  issuer: "https://accounts.google.com",
  authorization: "https://accounts.google.com/o/oauth2/v2/auth",
  token: "https://oauth2.googleapis.com/token",
} as const;

export const APPLE_ENDPOINTS = {
  issuer: "https://appleid.apple.com",
  authorization: "https://appleid.apple.com/auth/authorize",
  token: "https://appleid.apple.com/auth/token",
} as const;

/** The scopes, exactly (S.2). */
export const GOOGLE_SCOPE = "openid email profile";
export const APPLE_SCOPE = "name email";

const CHECKS: ("pkce" | "state" | "nonce")[] = ["pkce", "state", "nonce"];

/** What Auth.js keeps of a profile: the `sub`, the email, the name; never the picture. */
interface ProviderUser {
  id: string;
  email: string | null;
  name: string | null;
  image: null;
}

function userOf(claims: unknown, name: string | null): ProviderUser {
  const parsed = ProviderClaimsSchema.parse(claims);
  return {
    id: parsed.sub,
    email: parsed.email ?? null,
    name,
    image: null,
  };
}

/** Apple's `user` form field (first authorisation only), as one name, or null. */
export function appleName(user: unknown): string | null {
  const parsed = AppleUserFieldSchema.safeParse(user);
  if (!parsed.success) return null;
  const name = [parsed.data.name?.firstName, parsed.data.name?.lastName]
    .filter((part): part is string => typeof part === "string")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(" ");
  return name === "" ? null : name;
}

export function googleProvider(config: GoogleProviderConfig): Provider {
  return Google({
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    issuer: GOOGLE_ENDPOINTS.issuer,
    authorization: {
      url: GOOGLE_ENDPOINTS.authorization,
      params: { scope: GOOGLE_SCOPE },
    },
    token: GOOGLE_ENDPOINTS.token,
    checks: CHECKS,
    allowDangerousEmailAccountLinking: true,
    profile: (claims) => {
      const parsed = ProviderClaimsSchema.parse(claims);
      return userOf(claims, parsed.name?.trim() || null);
    },
  });
}

export function appleProvider(
  config: AppleProviderConfig,
  now?: () => Date,
): Provider {
  return Apple({
    clientId: config.clientId,
    clientSecret: appleClientSecret(config, now),
    issuer: APPLE_ENDPOINTS.issuer,
    authorization: {
      url: APPLE_ENDPOINTS.authorization,
      params: { scope: APPLE_SCOPE, response_mode: "form_post" },
    },
    token: APPLE_ENDPOINTS.token,
    checks: CHECKS,
    allowDangerousEmailAccountLinking: true,
    profile: (claims) =>
      userOf(claims, appleName((claims as { user?: unknown }).user)),
  });
}
