/**
 * The referral programme's fixed numbers (spec 050 §5.2 `src/config/referrals.ts`, §2.3, §13 Q15,
 * Q19; TASK-484).
 *
 * What lives in the database instead, editable in admin: the amounts per currency
 * (`referral_setting`) and the five programme integers (`referral_programme`). What lives here
 * is what a release changes: the cookie names, the code's alphabet and length, the minimum life
 * of restored credit, the VAT sign-off that gates the switch, and the landing rate numbers the
 * Cloudflare rule enforces (spec 040).
 *
 * No database is read here and none may be (`pnpm check:no-db`).
 */
import { z } from "zod";

import { TaxQuestionSchema } from "./finance";

/** Crockford base32 without I, L, O, U: what a code is made of (spec 050 §2.2). */
export const REFERRAL_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const REFERRAL_CODE_LENGTH = 8;
/** A code after upper-casing; the migration's `referral_code_code_check` is the same pattern. */
export const REFERRAL_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/u;

export const ReferralsConfigSchema = z
  .object({
    cookies: z
      .object({ code: z.literal("fo_ref"), note: z.literal("fo_ref_n") })
      .strict(),
    codeAlphabet: z.literal(REFERRAL_CODE_ALPHABET),
    codeLength: z.literal(REFERRAL_CODE_LENGTH),
    /** A restored grant is usable for at least this many days (§13 Q15). */
    restoreMinDays: z.number().int().positive(),
    taxQuestions: z.object({ referralVat: TaxQuestionSchema }).strict(),
    /** The edge rule on `/*\/invite/*` (spec 040): requests per IP per window. */
    landingRate: z
      .object({
        requests: z.number().int().positive(),
        windowMinutes: z.number().int().positive(),
      })
      .strict(),
  })
  .strict();
export type ReferralsConfig = z.infer<typeof ReferralsConfigSchema>;

/** The configuration, parsed at module load: a malformed entry fails the first import. */
export const REFERRALS_CONFIG: ReferralsConfig = ReferralsConfigSchema.parse({
  cookies: { code: "fo_ref", note: "fo_ref_n" },
  codeAlphabet: REFERRAL_CODE_ALPHABET,
  codeLength: REFERRAL_CODE_LENGTH,
  restoreMinDays: 30,
  // §13 Q19: the accountant's answer on the referrer's credit (§8 "VAT") gates the switch.
  taxQuestions: { referralVat: { state: "open" } },
  landingRate: { requests: 30, windowMinutes: 10 },
});
