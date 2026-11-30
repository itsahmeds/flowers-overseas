/**
 * The programme as data, and the switch readiness (spec 050 §2.1, §5.2 "Switch readiness",
 * "Schemas"; AC-1, AC-2, AC-3; TASK-484).
 *
 *  - `saveReferralSettings` writes one currency's amounts; `saveReferralProgramme` the five
 *    programme integers. Each parses its input (`ReferralSettingsSaveSchema`,
 *    `ReferralProgrammeSaveSchema`), refuses a stale `updatedAt` and an unknown currency with a
 *    field error, and writes nothing on a refusal. They run in the caller's admin transaction
 *    (`requirePermission('referrals.manage')` first, spec 012's audit trigger records the row).
 *    Referrals already placed keep their snapshotted amounts (AC-2).
 *  - `referralSwitchReadiness` names what is missing before `referrals.enabled` may turn on: a
 *    setting for every currency of the registry, the `referral` programme terms in force and
 *    reviewed in every launch locale, and the accountant's VAT answer (§13 Q19).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { CURRENCY_CODES } from "@/config/currencies";
import { type LocaleCode, launchLocales } from "@/config/locales";
import { REFERRALS_CONFIG, type ReferralsConfig } from "@/config/referrals";
import { logger } from "@/lib/logger";
import type { OrderExecutor } from "@/modules/orders";

const UpdatedAt = z.iso.datetime({ offset: true });

export const ReferralSettingsSaveSchema = z
  .object({
    currency: z.string().regex(/^[A-Z]{3}$/u),
    rewardMinor: z.number().int().positive(),
    minOrderMinor: z.number().int(),
    updatedAt: UpdatedAt,
  })
  .strict()
  .refine((input) => input.minOrderMinor > input.rewardMinor, {
    error: "the minimum order must be more than the reward",
    path: ["minOrderMinor"],
  });
export type ReferralSettingsSave = z.infer<typeof ReferralSettingsSaveSchema>;

export const ReferralProgrammeSaveSchema = z
  .object({
    creditValidMonths: z.number().int().min(1).max(24),
    maxRewardsPerReferrer: z.number().int().min(0).max(100),
    maxCreditShareBp: z.number().int().min(1).max(10_000),
    cookieDays: z.number().int().min(1).max(90),
    maxFriendUsesPerCodeDay: z.number().int().min(1).max(1000),
    updatedAt: UpdatedAt,
  })
  .strict();
export type ReferralProgrammeSave = z.infer<typeof ReferralProgrammeSaveSchema>;

export type SaveResult =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly fieldErrors: Readonly<Record<string, string>>;
    };

function fieldErrorsOf(error: z.ZodError): SaveResult {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fieldErrors[key] ??= issue.message;
  }
  return { ok: false, fieldErrors };
}

/** Whether the stored `updated_at` is the instant the form was opened at. */
function sameInstant(stored: unknown, seen: string): boolean {
  const parsed = z.coerce.date().safeParse(stored);
  return parsed.success && parsed.data.getTime() === new Date(seen).getTime();
}

const STALE: SaveResult = {
  ok: false,
  fieldErrors: { updatedAt: "changed since you opened the page" },
};

/** Writes one currency's amounts (the file header). */
export async function saveReferralSettings(
  executor: OrderExecutor,
  input: unknown,
  actorUserId: string | null,
): Promise<SaveResult> {
  const parsed = ReferralSettingsSaveSchema.safeParse(input);
  if (!parsed.success) return fieldErrorsOf(parsed.error);
  const save = parsed.data;
  const [row] = await executor.execute(sql`
    SELECT date_trunc('milliseconds', updated_at) AS updated_at FROM referral_setting
     WHERE currency_code = ${save.currency} FOR UPDATE`);
  if (row === undefined) {
    return { ok: false, fieldErrors: { currency: "no such currency" } };
  }
  if (!sameInstant(row["updated_at"], save.updatedAt)) return STALE;
  await executor.execute(sql`
    UPDATE referral_setting
       SET reward_minor = ${save.rewardMinor}, min_order_minor = ${save.minOrderMinor},
           updated_by = ${actorUserId}, updated_at = now()
     WHERE currency_code = ${save.currency}`);
  logger.info(
    { currency: save.currency, actor_id: actorUserId },
    "referrals.settings_saved",
  );
  return { ok: true };
}

/** Writes the five programme integers (the file header). */
export async function saveReferralProgramme(
  executor: OrderExecutor,
  input: unknown,
  actorUserId: string | null,
): Promise<SaveResult> {
  const parsed = ReferralProgrammeSaveSchema.safeParse(input);
  if (!parsed.success) return fieldErrorsOf(parsed.error);
  const save = parsed.data;
  const [row] = await executor.execute(sql`
    SELECT date_trunc('milliseconds', updated_at) AS updated_at FROM referral_programme
     WHERE id FOR UPDATE`);
  if (
    new Date(String(row?.["updated_at"])).getTime() !==
    new Date(save.updatedAt).getTime()
  ) {
    return STALE;
  }
  await executor.execute(sql`
    UPDATE referral_programme
       SET credit_valid_months = ${save.creditValidMonths},
           max_rewards_per_referrer = ${save.maxRewardsPerReferrer},
           max_credit_share_bp = ${save.maxCreditShareBp},
           cookie_days = ${save.cookieDays},
           max_friend_uses_per_code_day = ${save.maxFriendUsesPerCodeDay},
           updated_by = ${actorUserId}, updated_at = now()
     WHERE id`);
  logger.info({ actor_id: actorUserId }, "referrals.programme_saved");
  return { ok: true };
}

/** What is missing before the switch may turn on (§5.2 "Switch readiness"). */
export type ReadinessGap =
  "settings_currency" | "terms_unpublished" | "tax_question_open";

export interface SwitchReadiness {
  readonly ready: boolean;
  readonly missing: readonly ReadinessGap[];
  /** Shown beside the switch: the founder's "about 20 real orders" is a judgement, not a gate. */
  readonly deliveredLiveOrders: number;
}

/** Where readiness reads what is not in the database; tests replace each. */
export interface ReadinessSources {
  readonly currencies: readonly string[];
  readonly locales: readonly LocaleCode[];
  /**
   * Spec 041: the `referral` programme terms are in force and lawyer-reviewed in `locale`. No
   * such document exists yet (TASK-487 writes it and replaces this source with the corpus
   * reader), so until then the switch stays refused.
   */
  readonly termsPublished: (locale: LocaleCode) => boolean;
  readonly config: ReferralsConfig;
}

const DEFAULT_SOURCES: ReadinessSources = {
  currencies: CURRENCY_CODES,
  locales: launchLocales,
  termsPublished: () => false,
  config: REFERRALS_CONFIG,
};

export async function referralSwitchReadiness(
  executor: OrderExecutor,
  overrides: Partial<ReadinessSources> = {},
): Promise<SwitchReadiness> {
  const sources = { ...DEFAULT_SOURCES, ...overrides };
  const rows = await executor.execute(
    sql`SELECT currency_code FROM referral_setting`,
  );
  const set = new Set(rows.map((row) => String(row["currency_code"])));
  const [delivered] = await executor.execute(sql`
    SELECT count(DISTINCT o.id) AS n FROM "order" o
     WHERE o.mode = 'live'
       AND EXISTS (SELECT 1 FROM order_event e WHERE e.order_id = o.id AND e.to_status = 'delivered')`);
  const missing: ReadinessGap[] = [];
  if (!sources.currencies.every((code) => set.has(code))) {
    missing.push("settings_currency");
  }
  if (!sources.locales.every((locale) => sources.termsPublished(locale))) {
    missing.push("terms_unpublished");
  }
  if (sources.config.taxQuestions.referralVat.state === "open") {
    missing.push("tax_question_open");
  }
  return {
    ready: missing.length === 0,
    missing,
    deliveredLiveOrders: Number(delivered?.["n"] ?? 0),
  };
}
