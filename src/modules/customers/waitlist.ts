/**
 * The waitlist for a country we do not deliver to yet (spec 004 §14 A-founder-2026-10-24a item 3
 * "The waitlist", "Compliance (§8)"; AC-86; TASK-395).
 *
 *  - **The form** holds an address and one unticked box; nothing is stored without the tick
 *    (`parseWaitlistForm`). The row keeps the SHA-256 of the consent sentence the visitor saw, in
 *    their locale (`consentTextHash`), so what they agreed to is provable without keeping a copy.
 *  - **Double opt-in (Q-24j):** a new row is unconfirmed; the confirmation email carries a signed
 *    `waitlist` link with the row id and never the address (`waitlistLinkToken`), valid for
 *    `WAITLIST.confirmLinkDays`. Its stop link has no expiry. Confirming twice changes nothing.
 *  - **One live row per address and country** (the migration's partial unique index): a second
 *    signup of an unconfirmed address sends the confirmation again; a confirmed one sends nothing.
 *  - The sweeps are `src/jobs/retention.ts`'s three `waitlist_*` rules.
 *
 * Every write runs in the system role (`db/rls.ts`). Nothing here logs; callers log the row id and
 * the country only.
 */
import { createHash } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { WAITLIST } from "@/config/commerce";
import { sign, type SignedLinkOptions, verify } from "@/lib/signed-link";

import type { AccountExecutor, AccountRunner } from "./buyer-account";
import { normaliseEmail } from "./writers";

/** What a waitlist link does. */
export type WaitlistAct = "confirm" | "stop";

/** The form's outcome: an address to store, or the one reason it was refused. */
export type WaitlistEntry =
  | { readonly kind: "entry"; readonly email: string }
  | { readonly kind: "refused"; readonly reason: "consent" | "email" };

const EmailSchema = z.email().max(320);

/**
 * Reads the posted form: refused without the tick (`consent=yes`), then refused without a valid
 * address. The address is trimmed and lower-cased; nothing else is read.
 */
export function parseWaitlistForm(form: FormData | null): WaitlistEntry {
  if (form?.get("consent") !== "yes") {
    return { kind: "refused", reason: "consent" };
  }
  const raw = form.get("email");
  const email = EmailSchema.safeParse(
    typeof raw === "string" ? normaliseEmail(raw) : "",
  );
  return email.success
    ? { kind: "entry", email: email.data }
    : { kind: "refused", reason: "email" };
}

/** SHA-256 hex of the consent sentence as shown (NFC), the row's `consent_text_hash`. */
export function consentTextHash(text: string): string {
  return createHash("sha256")
    .update(text.normalize("NFC"), "utf8")
    .digest("hex");
}

const LinkPayload = z
  .object({ id: z.uuid(), act: z.enum(["confirm", "stop"]) })
  .strict();

/** A waitlist email's link token: the confirm link expires, the stop link does not. */
export function waitlistLinkToken(
  id: string,
  act: WaitlistAct,
  now: Date,
  options?: SignedLinkOptions,
): string {
  const expiresAt =
    act === "confirm"
      ? new Date(now.getTime() + WAITLIST.confirmLinkDays * 86_400_000)
      : undefined;
  return sign("waitlist", LinkPayload.parse({ id, act }), expiresAt, options);
}

/** The row a live `waitlist` token names for `act`, or `null` for every failure alike. */
export function openWaitlistLink(
  token: string | null,
  act: WaitlistAct,
  options?: SignedLinkOptions,
): string | null {
  if (token === null) return null;
  const verified = verify("waitlist", token, options);
  if (!verified.ok) return null;
  const payload = LinkPayload.safeParse(verified.payload);
  return payload.success && payload.data.act === act ? payload.data.id : null;
}

const StoredRow = z.object({ id: z.uuid(), confirmed: z.boolean() });
const CountryRow = z.object({ country_iso2: z.string(), locale: z.string() });

/** Where a confirmed or stopped row belongs: its country and the locale it was made in. */
export type WaitlistPlace = { readonly iso2: string; readonly locale: string };

/**
 * Stores a signup, or finds the live one for the same address and country. `confirmed` tells the
 * caller whether a confirmation email is still owed.
 */
export async function storeWaitlistSignup(
  db: AccountExecutor,
  input: {
    readonly email: string;
    readonly iso2: string;
    readonly locale: string;
    readonly consentTextHash: string;
  },
): Promise<z.infer<typeof StoredRow>> {
  const [row] = await db.execute(sql`
    INSERT INTO public.waitlist_signup (email, country_iso2, locale, consent_text_hash)
    VALUES (${input.email}, ${input.iso2}, ${input.locale}, ${input.consentTextHash})
    ON CONFLICT (lower(email), country_iso2) WHERE unsubscribed_at IS NULL
    DO UPDATE SET email = public.waitlist_signup.email
    RETURNING id, confirmed_at IS NOT NULL AS confirmed`);
  return StoredRow.parse(row);
}

/** Sets `column` on a live row once, and answers its place, or `null` for no such live row. */
async function stamp(
  db: AccountExecutor,
  id: string,
  column: "confirmed_at" | "unsubscribed_at",
  now: Date,
): Promise<WaitlistPlace | null> {
  const [row] = await db.execute(sql`
    UPDATE public.waitlist_signup
    SET ${sql.identifier(column)} = coalesce(${sql.identifier(column)}, ${now.toISOString()}::timestamptz)
    WHERE id = ${z.uuid().parse(id)}::uuid AND unsubscribed_at IS NULL
    RETURNING country_iso2, locale`);
  const parsed = CountryRow.safeParse(row);
  return parsed.success
    ? { iso2: parsed.data.country_iso2, locale: parsed.data.locale }
    : null;
}

/** The confirm link: `confirmed_at` set once (Q-24j). */
export function confirmWaitlistSignup(
  db: AccountExecutor,
  id: string,
  now: Date,
): Promise<WaitlistPlace | null> {
  return stamp(db, id, "confirmed_at", now);
}

/** The stop link: `unsubscribed_at` set; the 7-day sweep deletes the row. */
export function stopWaitlistSignup(
  db: AccountExecutor,
  id: string,
  now: Date,
): Promise<WaitlistPlace | null> {
  return stamp(db, id, "unsubscribed_at", now);
}

/** The two links of a confirmation email. */
export interface WaitlistLinks {
  readonly confirm: string;
  readonly stop: string;
}

/**
 * One accepted submit: store the row and, while it is unconfirmed, send the confirmation email
 * with its two tokens. Answers the row id (the one thing a log line may carry).
 */
export async function joinWaitlist(
  input: {
    readonly email: string;
    readonly iso2: string;
    readonly locale: string;
    readonly consentText: string;
  },
  deps: {
    readonly system: AccountRunner;
    readonly now: Date;
    readonly send: (email: string, tokens: WaitlistLinks) => Promise<void>;
  },
): Promise<string> {
  const stored = await deps.system((db) =>
    storeWaitlistSignup(db, {
      email: input.email,
      iso2: input.iso2,
      locale: input.locale,
      consentTextHash: consentTextHash(input.consentText),
    }),
  );
  if (!stored.confirmed) {
    await deps.send(input.email, {
      confirm: waitlistLinkToken(stored.id, "confirm", deps.now),
      stop: waitlistLinkToken(stored.id, "stop", deps.now),
    });
  }
  return stored.id;
}
