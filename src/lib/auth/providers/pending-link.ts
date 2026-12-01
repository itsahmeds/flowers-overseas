/**
 * The pending provider link (spec 018 §14 A-founder-2026-10-25a S.3 item 4, S.7; AC-65;
 * TASK-414): an email the provider did not vouch for waits, for one hour, for the emailed link to
 * be confirmed in the browser that started it. The row holds the SHA-256 of the cookie and of the
 * normalised email; the cookie holds 32 random bytes.
 *
 * `consumePendingLink` runs inside the email confirm's `afterSignIn` transaction: the same
 * browser (the cookie's hash) and the same email (its hash) insert the `accounts` row and delete
 * the pending row. A browser without the cookie signs in and links nothing.
 */
import { createHash } from "node:crypto";

import { and, eq, gt } from "drizzle-orm";

import { accounts, authPendingLink } from "../../../../db/schema/auth";
import { logger } from "../../logger";

import type { AuthRunner } from "../adapter";
import { type SetCookie, readCookie } from "../surface";
import { hashIdentifier } from "../tokens";

/** How long a pending link and its cookie live: one hour. */
export const PENDING_LINK_MAX_AGE_SECONDS = 60 * 60;

/** The cookie: `Path=/`, `SameSite=Lax`, `Secure`, `HttpOnly`, one hour. */
export const PENDING_LINK_COOKIE = "__Secure-fo-buyer.pending-link";

/** The cookie that clears a pending link. */
export const CLEARED_PENDING_LINK: SetCookie = {
  name: PENDING_LINK_COOKIE,
  value: "",
  path: "/",
  maxAge: 0,
  sameSite: "Lax",
};

export const sha256 = (value: string): string =>
  createHash("sha256").update(value).digest("hex");

/** Whether the request carries a pending-link cookie. */
export function hasPendingLink(cookieHeader: string | null): boolean {
  return (readCookie(cookieHeader, PENDING_LINK_COOKIE) ?? "") !== "";
}

/** Links the pending provider when the cookie and the email hash match. Answers whether it did. */
export async function consumePendingLink(
  run: AuthRunner,
  userId: string,
  email: string,
  cookieHeader: string | null,
  now: Date,
): Promise<boolean> {
  const cookie = readCookie(cookieHeader, PENDING_LINK_COOKIE);
  if (cookie === undefined || cookie === "") return false;
  const [pending] = await run((db) =>
    db
      .delete(authPendingLink)
      .where(
        and(
          eq(authPendingLink.cookieHash, sha256(cookie)),
          gt(authPendingLink.expiresAt, now),
          eq(authPendingLink.identifierHash, hashIdentifier(email)),
        ),
      )
      .returning({
        provider: authPendingLink.provider,
        providerAccountId: authPendingLink.providerAccountId,
      }),
  );
  if (pending === undefined) return false;
  await run((db) =>
    db
      .insert(accounts)
      .values({
        userId,
        type: "oidc",
        provider: pending.provider,
        providerAccountId: pending.providerAccountId,
      })
      .onConflictDoNothing(),
  );
  logger.info(
    { provider: pending.provider, outcome: "pending_confirmed" },
    "auth.buyer.provider_link",
  );
  return true;
}
