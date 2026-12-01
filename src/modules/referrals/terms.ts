/**
 * The amounts table of the referral programme terms (spec 050 §5.2 "Spec 041", §5.4; AC-40,
 * AC-44; TASK-487).
 *
 * The terms are an ISR legal page; the table is read from `referral_setting` (and the three
 * programme rules from `referral_programme`) when the page
 * renders, and a settings save invalidates `referrals:settings`, so the page follows within the
 * revalidation that save fires. No build role may read referral data (§5.1 RLS: `system` and
 * `admin` only), so while `next build` prerenders, and wherever no runtime database is
 * configured, there is no table: the page prints its `unavailable` line until the first
 * revalidation at runtime.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { ReferralSetting } from "./store";

/** What the terms print: the amounts per currency and three programme rules. */
export interface ReferralTermsFigures {
  readonly rows: readonly ReferralSetting[];
  readonly creditValidMonths: number;
  readonly maxRewardsPerReferrer: number;
  readonly maxCreditShareBp: number;
}

/** Next's `PHASE_PRODUCTION_BUILD`, the value of `NEXT_PHASE` while `next build` runs. */
const BUILD_PHASE = "phase-production-build";

const Int = z.coerce.number().int();
const Row = z.object({
  currency_code: z.string(),
  reward_minor: Int,
  min_order_minor: Int,
  credit_valid_months: Int,
  max_rewards_per_referrer: Int,
  max_credit_share_bp: Int,
});

/** The figures in currency order, or `undefined` where none can be read (the file header). */
export async function referralTermsAmounts(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<ReferralTermsFigures | undefined> {
  if (environment["NEXT_PHASE"] === BUILD_PHASE) return undefined;
  if ((environment["DATABASE_URL"] ?? "") === "") return undefined;
  const { withSystemContext } = await import("@/lib/db");
  const rows = await withSystemContext("referrals.terms", (db) =>
    db.execute(sql`
      SELECT s.currency_code, s.reward_minor, s.min_order_minor, p.credit_valid_months,
             p.max_rewards_per_referrer, p.max_credit_share_bp
        FROM referral_setting s CROSS JOIN referral_programme p
       ORDER BY s.currency_code`),
  );
  const parsed = [...rows].map((raw) => Row.parse(raw));
  const [first] = parsed;
  if (first === undefined) return undefined;
  return {
    rows: parsed.map((row) => ({
      currency: row.currency_code,
      rewardMinor: row.reward_minor,
      minOrderMinor: row.min_order_minor,
    })),
    creditValidMonths: first.credit_valid_months,
    maxRewardsPerReferrer: first.max_rewards_per_referrer,
    maxCreditShareBp: first.max_credit_share_bp,
  };
}
