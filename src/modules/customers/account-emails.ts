/**
 * The account's emails and sign-in methods (spec 018 §14 A-founder-2026-10-25a S.3 item 9, S.4,
 * S.10; AC-68, AC-69; TASK-416).
 *
 *  - One primary `customer` per `users` row (its address is the account's) and at most three
 *    added ones, each linked by `customer.user_id` (C.4 as amended by S.4).
 *  - `requestAddEmail` refuses the sign-in address, an address already added, a fourth one and an
 *    address under `invalid`, writing nothing; otherwise it writes one `buyer_email_claim` (the
 *    SHA-256 of a 32-byte token, one hour) and hands the token back for T19.
 *  - `readEmailClaim` consumes nothing (the `GET` of the link); `confirmEmailClaim` is the `POST`:
 *    the requester's session only, single use, within the hour, in the caller's one transaction.
 *    It links an unlinked non-redacted customer of the address, or creates one holding only the
 *    address and the user, or answers `taken` and changes nothing.
 *  - The link stamps `customer.user_linked_at` ("Added {date}"); a link made before that column
 *    existed has none and shows no date.
 *  - `removeAddedEmail` sets an added customer's `user_id` and its link time to null and nothing
 *    else; the primary is never removed. `disconnectProvider` deletes one `accounts` row; the email link remains.
 *
 * Every function runs in the `system` context the caller opens, for the user the server resolved
 * from the session; `accounts` and `buyer_email_claim` are `system` only. Nothing here logs; the
 * callers log outcomes with no address.
 */
import { createHash, randomBytes } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import type { AccountExecutor } from "./buyer-account";
import { normaliseEmail } from "./writers";

/** S.4: at most this many added addresses per account. */
export const ADDED_EMAIL_LIMIT = 3;
/** S.4: a claim's link works for one hour. */
export const EMAIL_CLAIM_MS = 60 * 60 * 1000;
/** Apple's "Hide My Email" relay domain (S.4). */
export const APPLE_RELAY_DOMAIN = "privaterelay.appleid.com";

export const SignInProviderSchema = z.enum(["google", "apple"]);
export type SignInProvider = z.infer<typeof SignInProviderSchema>;

/** The add form's one field: an address of at most 254 characters, normalised. */
export const AddEmailInputSchema = z
  .object({ email: z.string().trim().toLowerCase().pipe(z.email().max(254)) })
  .strict();

/** The claim token in the link: 32 random bytes as base64url, nothing else. */
export const EmailClaimTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/u);

/** Whether an address is an Apple relay (S.4: the account home's card). */
export function isRelayAddress(email: string): boolean {
  return normaliseEmail(email).endsWith(`@${APPLE_RELAY_DOMAIN}`);
}

/** Whether an address is under the reserved `invalid` top-level domain (C.4). */
function underInvalid(email: string): boolean {
  if (!email.includes("@")) return false;
  const domain = email.slice(email.lastIndexOf("@") + 1);
  return domain === "invalid" || domain.endsWith(".invalid");
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function at(date: Date): ReturnType<typeof sql> {
  return sql`${date.toISOString()}::timestamptz`;
}

export interface AddedEmail {
  readonly customerId: string;
  readonly email: string;
  /** When the address joined the account; `null` for a link older than the column. */
  readonly linkedAt: Date | null;
}

export interface LinkedProvider {
  readonly provider: SignInProvider;
  readonly linkedAt: Date;
}

export interface AccountEmails {
  /** The sign-in address (`users.email`). */
  readonly primary: string;
  readonly added: readonly AddedEmail[];
  readonly providers: readonly LinkedProvider[];
}

const UserRow = z.object({ email: z.string() });
const AddedRow = z
  .object({
    id: z.uuid(),
    email_normalised: z.string(),
    user_linked_at: z.coerce.date().nullable(),
  })
  .transform((row) => ({
    customerId: row.id,
    email: row.email_normalised,
    linkedAt: row.user_linked_at,
  }));
const ProviderRow = z
  .object({ provider: SignInProviderSchema, linked_at: z.coerce.date() })
  .transform((row) => ({ provider: row.provider, linkedAt: row.linked_at }));

/** The account's sign-in address (`users.email`), normalised, or `null`. */
export async function signInAddress(
  db: AccountExecutor,
  userId: string,
): Promise<string | null> {
  const [row] = await db.execute(
    sql`SELECT email FROM public.users WHERE id = ${userId}::uuid`,
  );
  const parsed = UserRow.safeParse(row);
  return parsed.success ? normaliseEmail(parsed.data.email) : null;
}

async function addedEmails(
  db: AccountExecutor,
  userId: string,
  primary: string,
): Promise<AddedEmail[]> {
  const rows = await db.execute(sql`
    SELECT id, email_normalised, user_linked_at FROM public.customer
    WHERE user_id = ${userId}::uuid AND NOT redacted
      AND lower(email_normalised) <> ${primary}
    ORDER BY created_at, id`);
  return rows.map((row) => AddedRow.parse(row));
}

/** "Your emails" and "How you sign in": the sign-in address, the added ones, the providers. */
export async function readAccountEmails(
  db: AccountExecutor,
  userId: string,
): Promise<AccountEmails | null> {
  const user = z.uuid().parse(userId);
  const primary = await signInAddress(db, user);
  if (primary === null) return null;
  const providers = await db.execute(sql`
    SELECT provider, linked_at FROM public.accounts
    WHERE user_id = ${user}::uuid AND provider IN ('google', 'apple')
    ORDER BY linked_at, provider`);
  return {
    primary,
    added: await addedEmails(db, user, primary),
    providers: providers.map((row) => ProviderRow.parse(row)),
  };
}

export type AddEmailRefusal =
  "malformed" | "primary" | "already_added" | "limit" | "invalid";

export type AddEmailOutcome =
  | { readonly ok: true; readonly email: string; readonly token: string }
  | { readonly ok: false; readonly reason: AddEmailRefusal };

/**
 * `addEmail`'s work (AC-68): a refusal writes nothing; otherwise one claim, and the token for
 * T19's link. The caller sends T19 through the core's mailer and limits.
 */
export async function requestAddEmail(
  db: AccountExecutor,
  input: { readonly userId: string; readonly email: unknown },
  now: Date,
): Promise<AddEmailOutcome> {
  const user = z.uuid().parse(input.userId);
  // C.4: an address under `invalid` is refused by name, before its shape (`x@invalid` has no dot).
  if (
    typeof input.email === "string" &&
    underInvalid(normaliseEmail(input.email))
  ) {
    return { ok: false, reason: "invalid" };
  }
  const parsed = AddEmailInputSchema.safeParse({ email: input.email });
  if (!parsed.success) return { ok: false, reason: "malformed" };
  const email = parsed.data.email;
  const primary = await signInAddress(db, user);
  if (primary === null) return { ok: false, reason: "malformed" };
  if (email === primary) return { ok: false, reason: "primary" };
  const added = await addedEmails(db, user, primary);
  if (added.some((entry) => normaliseEmail(entry.email) === email)) {
    return { ok: false, reason: "already_added" };
  }
  if (added.length >= ADDED_EMAIL_LIMIT) return { ok: false, reason: "limit" };
  const token = randomBytes(32).toString("base64url");
  await db.execute(sql`
    INSERT INTO public.buyer_email_claim (user_id, email_normalised, token_hash, created_at,
                                          expires_at)
    VALUES (${user}::uuid, ${email}, ${tokenHash(token)}, ${at(now)},
            ${at(new Date(now.getTime() + EMAIL_CLAIM_MS))})`);
  return { ok: true, email, token };
}

const ClaimRow = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  email_normalised: z.string(),
});

async function liveClaim(
  db: AccountExecutor,
  token: string,
  now: Date,
  lock: boolean,
) {
  const parsed = EmailClaimTokenSchema.safeParse(token);
  if (!parsed.success) return null;
  const [row] = await db.execute(sql`
    SELECT id, user_id, email_normalised FROM public.buyer_email_claim
    WHERE token_hash = ${tokenHash(parsed.data)} AND used_at IS NULL
      AND expires_at > ${at(now)}
    ${lock ? sql`FOR UPDATE` : sql``}`);
  return row === undefined ? null : ClaimRow.parse(row);
}

export type EmailClaimView =
  | { readonly state: "invalid" }
  | { readonly state: "sign_in" }
  | {
      readonly state: "confirm";
      readonly primary: string;
      readonly email: string;
    };

/**
 * The `GET` of T19's link (AC-68): consumes nothing. A live claim with the requester's session is
 * the confirm form; with no session or another user's, `sign_in`; a used, expired or unknown
 * token is `invalid`.
 */
export async function readEmailClaim(
  db: AccountExecutor,
  token: string,
  userId: string | null,
  now: Date,
): Promise<EmailClaimView> {
  const claim = await liveClaim(db, token, now, false);
  if (claim === null) return { state: "invalid" };
  if (userId === null || claim.user_id !== userId) return { state: "sign_in" };
  const primary = await signInAddress(db, claim.user_id);
  if (primary === null) return { state: "invalid" };
  return { state: "confirm", primary, email: claim.email_normalised };
}

export type ConfirmEmailOutcome =
  "added" | "taken" | "limit" | "sign_in" | "invalid";

const OwnerRow = z.object({ id: z.uuid(), user_id: z.uuid().nullable() });

/**
 * The `POST` (AC-68), in the caller's one transaction: only the requester's session, once, within
 * the hour. Links the non-redacted unlinked customer of the address, or creates one with only the
 * address and the user; an address that is another account's (its customer or its sign-in
 * address) is `taken` and nothing changes. A refusal leaves the claim usable.
 */
export async function confirmEmailClaim(
  db: AccountExecutor,
  token: string,
  userId: string,
  now: Date,
): Promise<ConfirmEmailOutcome> {
  const user = z.uuid().parse(userId);
  const claim = await liveClaim(db, token, now, true);
  if (claim === null) return "invalid";
  if (claim.user_id !== user) return "sign_in";
  const primary = await signInAddress(db, user);
  if (primary === null) return "invalid";
  const email = normaliseEmail(claim.email_normalised);
  const [other] = await db.execute(sql`
    SELECT 1 AS one FROM public.users
    WHERE lower(email) = ${email} AND id <> ${user}::uuid`);
  if (other !== undefined) return "taken";
  const [found] = await db.execute(sql`
    SELECT id, user_id FROM public.customer
    WHERE lower(email_normalised) = ${email} AND NOT redacted
    FOR UPDATE`);
  const owner = found === undefined ? null : OwnerRow.parse(found);
  if (owner !== null && owner.user_id !== null && owner.user_id !== user) {
    return "taken";
  }
  if (owner?.user_id !== user) {
    if ((await addedEmails(db, user, primary)).length >= ADDED_EMAIL_LIMIT) {
      return "limit";
    }
    await db.execute(
      owner === null
        ? sql`INSERT INTO public.customer (email_normalised, user_id, user_linked_at)
              VALUES (${email}, ${user}::uuid, ${at(now)})`
        : sql`UPDATE public.customer SET user_id = ${user}::uuid, user_linked_at = ${at(now)}
              WHERE id = ${owner.id}::uuid`,
    );
  }
  await db.execute(sql`
    UPDATE public.buyer_email_claim SET used_at = ${at(now)}
    WHERE id = ${claim.id}::uuid`);
  return "added";
}

/**
 * "Remove" (S.4): the added customer's `user_id` and link time become null and nothing else
 * changes; its orders leave the account. The primary is never removed. Answers whether a row changed.
 */
export async function removeAddedEmail(
  db: AccountExecutor,
  userId: string,
  customerId: string,
): Promise<boolean> {
  const user = z.uuid().parse(userId);
  const rows = await db.execute(sql`
    UPDATE public.customer c SET user_id = NULL, user_linked_at = NULL
    FROM public.users u
    WHERE c.id = ${z.uuid().parse(customerId)}::uuid AND c.user_id = ${user}::uuid
      AND u.id = ${user}::uuid AND lower(c.email_normalised) <> lower(u.email)
    RETURNING c.id`);
  return rows.length === 1;
}

/** "Disconnect" (S.3 item 9): that provider's `accounts` row goes; the email link remains. */
export async function disconnectProvider(
  db: AccountExecutor,
  userId: string,
  provider: SignInProvider,
): Promise<boolean> {
  const rows = await db.execute(sql`
    DELETE FROM public.accounts
    WHERE user_id = ${z.uuid().parse(userId)}::uuid
      AND provider = ${SignInProviderSchema.parse(provider)}
    RETURNING provider`);
  return rows.length > 0;
}
