/**
 * The referral programme's pure rules (spec 050 §5.2 "Pure"; AC-4, AC-14, AC-15, AC-27, AC-33,
 * AC-34; TASK-484, TASK-485). No I/O: every function here is a value in, a value out, and money
 * is integer minor units (no float touches an amount).
 */
import {
  REFERRAL_CODE_ALPHABET,
  REFERRAL_CODE_LENGTH,
  REFERRAL_CODE_PATTERN,
} from "@/config/referrals";

/** A source of random bytes (`crypto.randomBytes` in production; a fixed buffer in tests). */
export type RandomBytes = (size: number) => Uint8Array;

/**
 * An opaque 8-character code: each character is one random byte modulo 32 (256 is a multiple of
 * 32, so every character is equally likely). Nothing is derived from a name or an email.
 */
export function generateReferralCode(random: RandomBytes): string {
  const bytes = random(REFERRAL_CODE_LENGTH);
  let code = "";
  for (let index = 0; index < REFERRAL_CODE_LENGTH; index += 1) {
    code += REFERRAL_CODE_ALPHABET[(bytes[index] ?? 0) % 32];
  }
  return code;
}

/** A typed or linked code, upper-cased and trimmed, when it can be a code; null otherwise. */
export function normaliseReferralCode(text: string): string | null {
  const code = text.trim().toUpperCase();
  return REFERRAL_CODE_PATTERN.test(code) ? code : null;
}

/**
 * The email folded for "new customer" and "not the referrer": lower case, trimmed, no `+tag`, no
 * dots in a Gmail local part, `googlemail.com` read as `gmail.com`. The database's
 * `email_match_key(text)` (`0056`) is the same function; both are tested on the same cases.
 */
export function emailMatchKey(email: string): string {
  const folded = email.trim().toLowerCase();
  const at = folded.lastIndexOf("@");
  if (at < 0) return folded;
  let local = folded.slice(0, at).split("+")[0] ?? "";
  let domain = folded.slice(at + 1);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    local = local.replaceAll(".", "");
    domain = "gmail.com";
  }
  return `${local}@${domain}`;
}

/** `instant`'s UTC calendar date plus `months`, clamped to the target month's last day. */
export function addMonthsUtc(instant: Date, months: number): Date {
  const year = instant.getUTCFullYear();
  const month = instant.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(year, month, Math.min(instant.getUTCDate(), lastDay)),
  );
}

/**
 * A grant's use-by date and expiry (§5.2 `order.delivered`): the use-by date is
 * `addMonthsUtc(grantedAt, months)`; the credit expires at the start of the UTC day after it. So a
 * grant on 31 August 2026 is usable through 28 February 2027 and expires 2027-03-01T00:00:00Z.
 */
export function creditExpiry(
  grantedAt: Date,
  months: number,
): { readonly useBy: Date; readonly expiresAt: Date } {
  const useBy = addMonthsUtc(grantedAt, months);
  const expiresAt = new Date(useBy.getTime() + 86_400_000);
  return { useBy, expiresAt };
}

/**
 * Whether a referral still earns its reward (§5.2 "The outbox consumer"): what the friend kept
 * paying plus the friend's reduction is at least the minimum order.
 */
export function qualifies(input: {
  readonly keptMinor: number;
  readonly reductionMinor: number;
  readonly minOrderMinor: number;
}): boolean {
  return input.keptMinor + input.reductionMinor >= input.minOrderMinor;
}

/**
 * The store credit a purchase takes (§5.2 `storeCreditSource`, §13 Q3): the least of what is
 * available, `floor(total × shareBp ÷ 10 000)` and `total − minChargeMinor`, never below 0.
 * `total` is the purchase after any offer.
 */
export function creditApplicable(input: {
  readonly availableMinor: number;
  readonly totalMinor: number;
  readonly shareBp: number;
  readonly minChargeMinor: number;
}): number {
  const share = Math.floor((input.totalMinor * input.shareBp) / 10_000);
  return Math.max(
    0,
    Math.min(
      input.availableMinor,
      share,
      input.totalMinor - input.minChargeMinor,
    ),
  );
}

/** Why the friend's offer does not apply (§5.2 `friendEligibility`). */
export type FriendIneligibility =
  | "programme_off"
  | "code_inactive"
  | "below_minimum"
  | "not_first_order"
  | "is_referrer"
  | "code_velocity";

export interface FriendContext {
  readonly programmeOn: boolean;
  readonly codeActive: boolean;
  readonly listTotalMinor: number;
  readonly minOrderMinor: number;
  readonly hasEarlierPaidOrder: boolean;
  readonly isReferrer: boolean;
  readonly usesLast24h: number;
  readonly maxUsesPerDay: number;
}

export type FriendEligibility =
  | { readonly eligible: true }
  | {
      readonly eligible: false;
      readonly reason: FriendIneligibility;
      /** `below_minimum`: how much more the basket needs. */
      readonly shortMinor?: number;
    };

/** The friend's offer applies, or the first reason it does not, in §5.2's order. */
export function friendEligibility(context: FriendContext): FriendEligibility {
  if (!context.programmeOn) return { eligible: false, reason: "programme_off" };
  if (!context.codeActive) return { eligible: false, reason: "code_inactive" };
  if (context.listTotalMinor < context.minOrderMinor) {
    return {
      eligible: false,
      reason: "below_minimum",
      shortMinor: context.minOrderMinor - context.listTotalMinor,
    };
  }
  if (context.isReferrer) return { eligible: false, reason: "is_referrer" };
  if (context.hasEarlierPaidOrder) {
    return { eligible: false, reason: "not_first_order" };
  }
  if (context.usesLast24h >= context.maxUsesPerDay) {
    return { eligible: false, reason: "code_velocity" };
  }
  return { eligible: true };
}
