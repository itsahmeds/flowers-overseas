/**
 * The programme as data, and the switch readiness (spec 050 §2.1, §5.2 "Switch readiness",
 * "Schemas"; AC-1, AC-2, AC-3; TASK-484).
 *
 *  - `saveReferralSettings` writes one currency's amounts (a registry currency without a row is
 *    added when the form posts `updatedAt: 'none'`); `saveReferralProgramme` the five
 *    programme integers. Each parses its input (`ReferralSettingsSaveSchema`,
 *    `ReferralProgrammeSaveSchema`, whose share stops at `MAX_CREDIT_SHARE_BP`, AC-48), refuses a
 *    stale `updatedAt` and an unknown currency with a field error, and writes nothing on a
 *    refusal. They run in the caller's admin transaction
 *    (`requirePermission('referrals.manage')` first, spec 012's audit trigger records the row).
 *    Referrals already placed keep their snapshotted amounts (AC-2).
 *  - `referralSwitchReadiness` names what is missing before `referrals.enabled` may turn on: a
 *    setting for every currency of the registry, the `referral` programme terms in force and
 *    reviewed in every launch locale, and the accountant's VAT answer (§13 Q19).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { CURRENCY_CODES, isCurrencyCode } from "@/config/currencies";
import { type LocaleCode, launchLocales } from "@/config/locales";
import {
  MAX_CREDIT_SHARE_BP,
  REFERRALS_CONFIG,
  type ReferralsConfig,
} from "@/config/referrals";
import { logger } from "@/lib/logger";
import { legalDocumentView } from "@/modules/content";
import type { OrderExecutor } from "@/modules/orders";

const UpdatedAt = z.iso.datetime({ offset: true });
/** What a form posts for a currency that has no amounts yet (the admin's "Set"). */
export const NO_SETTING_ROW = "none";

export const ReferralSettingsSaveSchema = z
  .object({
    currency: z.string().regex(/^[A-Z]{3}$/u),
    rewardMinor: z.number().int().positive(),
    minOrderMinor: z.number().int(),
    updatedAt: z.union([UpdatedAt, z.literal(NO_SETTING_ROW)]),
  })
  .strict()
  .refine((input) => input.minOrderMinor > input.rewardMinor, {
    error: "the minimum order must be more than the reward",
    path: ["minOrderMinor"],
  });
export type ReferralSettingsSave = z.infer<typeof ReferralSettingsSaveSchema>;

/**
 * The field message of a share above `MAX_CREDIT_SHARE_BP`: an admin message key (spec 050 §14
 * A-orchestrator-2026-12-10j, AC-48), named by the page, never shown as text.
 */
export const CREDIT_SHARE_TOO_HIGH = "admin.referrals.creditShareTooHigh";

export const ReferralProgrammeSaveSchema = z
  .object({
    creditValidMonths: z.number().int().min(1).max(24),
    maxRewardsPerReferrer: z.number().int().min(0).max(100),
    maxCreditShareBp: z
      .number()
      .int()
      .min(1)
      .max(MAX_CREDIT_SHARE_BP, { error: CREDIT_SHARE_TOO_HIGH }),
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

/** Whether a refused programme save was refused for a share above `MAX_CREDIT_SHARE_BP`. */
export function creditShareTooHigh(result: SaveResult): boolean {
  return (
    !result.ok &&
    result.fieldErrors["maxCreditShareBp"] === CREDIT_SHARE_TOO_HIGH
  );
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
    if (!isCurrencyCode(save.currency)) {
      return { ok: false, fieldErrors: { currency: "no such currency" } };
    }
    if (save.updatedAt !== NO_SETTING_ROW) return STALE;
    const inserted = await executor.execute(sql`
      INSERT INTO referral_setting (currency_code, reward_minor, min_order_minor, updated_by)
      VALUES (${save.currency}, ${save.rewardMinor}, ${save.minOrderMinor}, ${actorUserId})
      ON CONFLICT (currency_code) DO NOTHING RETURNING currency_code`);
    if (inserted.length === 0) return STALE;
    logger.info(
      { currency: save.currency, actor_id: actorUserId },
      "referrals.settings_saved",
    );
    return { ok: true };
  }
  if (
    save.updatedAt === NO_SETTING_ROW ||
    !sameInstant(row["updated_at"], save.updatedAt)
  ) {
    return STALE;
  }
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
  /** Spec 041: the `referral` programme terms are in force and reviewed in `locale`. */
  readonly termsPublished: (locale: LocaleCode) => boolean;
  readonly config: ReferralsConfig;
}

/**
 * The committed `content/legal/{locale}/referral.md` is in force, its copy reviewed and its text
 * signed by the lawyer (§13 Q19). A draft, an unreviewed translation or a missing file is not.
 */
export function referralTermsPublished(locale: LocaleCode): boolean {
  const view = legalDocumentView("referral", locale);
  return (
    view !== undefined && view.inForce && view.reviewed && view.lawyerReviewed
  );
}

const DEFAULT_SOURCES: ReadinessSources = {
  currencies: CURRENCY_CODES,
  locales: launchLocales,
  termsPublished: referralTermsPublished,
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

/** One currency's amounts as the admin form shows them; `null` amounts where none is set. */
export interface ReferralSettingView {
  readonly currency: string;
  readonly rewardMinor: number | null;
  readonly minOrderMinor: number | null;
  /** The optimistic lock the form posts back; `null` where no row exists. */
  readonly updatedAt: string | null;
}

export interface ReferralSettingsView {
  readonly settings: readonly ReferralSettingView[];
  readonly programme: {
    readonly creditValidMonths: number;
    readonly maxRewardsPerReferrer: number;
    readonly maxCreditShareBp: number;
    readonly cookieDays: number;
    readonly maxFriendUsesPerCodeDay: number;
    readonly updatedAt: string;
  };
}

const Int = z.coerce.number().int();
const Instant = z.coerce.date().transform((date) => date.toISOString());

const SettingViewRow = z.object({
  currency_code: z.string(),
  reward_minor: Int,
  min_order_minor: Int,
  updated_at: Instant,
});

const ProgrammeViewRow = z.object({
  credit_valid_months: Int,
  max_rewards_per_referrer: Int,
  max_credit_share_bp: Int,
  cookie_days: Int,
  max_friend_uses_per_code_day: Int,
  updated_at: Instant,
});

/** Every registry currency's amounts (`null` where unset) and the programme integers. */
export async function referralSettingsView(
  executor: OrderExecutor,
  currencies: readonly string[] = CURRENCY_CODES,
): Promise<ReferralSettingsView> {
  const rows = await executor.execute(sql`
    SELECT currency_code, reward_minor, min_order_minor,
           date_trunc('milliseconds', updated_at) AS updated_at
      FROM referral_setting`);
  const [programme] = await executor.execute(sql`
    SELECT credit_valid_months, max_rewards_per_referrer, max_credit_share_bp, cookie_days,
           max_friend_uses_per_code_day, date_trunc('milliseconds', updated_at) AS updated_at
      FROM referral_programme WHERE id`);
  const set = new Map(
    rows.map((raw) => {
      const row = SettingViewRow.parse(raw);
      return [row.currency_code, row] as const;
    }),
  );
  const p = ProgrammeViewRow.parse(programme);
  return {
    settings: currencies.map((currency) => {
      const row = set.get(currency);
      return {
        currency,
        rewardMinor: row?.reward_minor ?? null,
        minOrderMinor: row?.min_order_minor ?? null,
        updatedAt: row?.updated_at ?? null,
      };
    }),
    programme: {
      creditValidMonths: p.credit_valid_months,
      maxRewardsPerReferrer: p.max_rewards_per_referrer,
      maxCreditShareBp: p.max_credit_share_bp,
      cookieDays: p.cookie_days,
      maxFriendUsesPerCodeDay: p.max_friend_uses_per_code_day,
      updatedAt: p.updated_at,
    },
  };
}
