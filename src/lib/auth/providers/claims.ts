/**
 * The ID token claims we read, and the trust rule over them (spec 018 §14 A-founder-2026-10-25a
 * S.2 "What we read", S.3 item 2; AC-65; TASK-414). Zod at the boundary: whatever else a provider
 * sends is dropped here.
 */
import { z } from "zod";

import type { OAuthProviderId } from "../schema";

/** `sub`, `email`, `email_verified`, `hd` (Google), `is_private_email` (Apple), `name` (Google). */
export const ProviderClaimsSchema = z.object({
  sub: z.string().min(1).max(255),
  email: z.string().max(320).optional(),
  email_verified: z.union([z.boolean(), z.string()]).optional(),
  hd: z.string().max(255).optional(),
  is_private_email: z.union([z.boolean(), z.string()]).optional(),
  name: z.string().max(200).optional(),
});
export type ProviderClaims = z.infer<typeof ProviderClaimsSchema>;

/** Apple's `user` form field on the first authorisation. */
export const AppleUserFieldSchema = z.object({
  name: z
    .object({
      firstName: z.string().max(100).optional(),
      lastName: z.string().max(100).optional(),
    })
    .optional(),
});

/** Google is authoritative for these addresses (S.3 item 2). */
const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/**
 * Whether the provider vouches for the email (S.3 item 2). Google: `email_verified === true` and
 * either a Gmail address or `hd` equal to the email's domain; any other verified address only
 * records a check Google made when the account was opened. Apple: `email_verified` `true` or
 * `"true"`. Anything else is untrusted.
 */
export function isTrustedEmail(
  provider: OAuthProviderId,
  claims: ProviderClaims,
): boolean {
  const email = claims.email?.trim().toLowerCase();
  if (email === undefined || !email.includes("@")) return false;
  if (provider === "apple") {
    return claims.email_verified === true || claims.email_verified === "true";
  }
  if (claims.email_verified !== true) return false;
  const domain = email.slice(email.lastIndexOf("@") + 1);
  return (
    GMAIL_DOMAINS.has(domain) ||
    (claims.hd !== undefined && claims.hd.toLowerCase() === domain)
  );
}
