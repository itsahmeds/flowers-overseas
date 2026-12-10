/**
 * @purpose /admin/referrals actions: amounts, programme, switch, void a referral, disable a code (050 AC-2, AC-3, AC-38, AC-48)
 * @spec 050
 *
 * Thin (`plan/01` §5): `requirePermission("referrals.manage")` is the first statement of every
 * action, then one admin-context transaction carrying its audit action (spec 012's trigger writes
 * the audit row; the void's typed reason is the audit reason), then a redirect naming the outcome
 * by code. The URL carries codes and field names only, never a code value or a typed reason.
 */
"use server";

import { redirect } from "next/navigation";

import { isCurrencyCode } from "@/config/currencies";
import { FormFieldsSchema } from "@/lib/boundary";
import { invalidate, REFERRAL_SETTINGS_CACHE_TAG } from "@/lib/cache";
import {
  adminRequestId,
  amountTextToMinor,
  percentTextToBp,
  requirePermission,
  toggleFlag,
} from "@/modules/admin";
import { financeRunner } from "@/modules/admin/finance";
import {
  AdminDisableCodeSchema,
  AdminVoidReferralSchema,
  adminDisableCode,
  adminVoidReferral,
  type AdminReferralResult,
  creditShareTooHigh,
  type SaveResult,
  saveReferralProgramme,
  saveReferralSettings,
} from "@/modules/referrals";

const PATH = "/admin/referrals";
const FLAG = "referrals.enabled";

function text(formData: FormData, key: string): string {
  const value = FormFieldsSchema.parse(formData)[key];
  return typeof value === "string" ? value.trim() : "";
}

function outcome(params: Readonly<Record<string, string>>): never {
  redirect(`${PATH}?${new URLSearchParams(params).toString()}`);
}

/**
 * A save's redirect: on success the terms page's amounts are refreshed first (spec 050 AC-40); a
 * stale form and a refused field each name their outcome, `field` naming which one.
 */
async function afterSave(result: SaveResult, field?: string): Promise<never> {
  if (result.ok) {
    await invalidate([REFERRAL_SETTINGS_CACHE_TAG]);
    outcome({ result: "saved" });
  }
  const fields = Object.keys(result.fieldErrors);
  if (fields.includes("updatedAt")) outcome({ result: "stale" });
  outcome({ result: "field", field: field ?? fields[0] ?? "form" });
}

/** A money field as minor units, or `NaN` (refused by the schema) where it is not an amount. */
function minor(formData: FormData, key: string, currency: string): number {
  if (!isCurrencyCode(currency)) return Number.NaN;
  const amountMinor = amountTextToMinor(
    (FormFieldsSchema.parse(formData)[key] ?? "").trim(),
    currency,
  );
  return amountMinor === null || amountMinor < 0 ? Number.NaN : amountMinor;
}

function whole(formData: FormData, key: string): number {
  const value = (FormFieldsSchema.parse(formData)[key] ?? "").trim();
  return /^\d{1,6}$/u.test(value) ? Number(value) : Number.NaN;
}

async function actor(
  userId: string,
  action: string,
  reason?: string,
): Promise<{
  readonly userId: string;
  readonly requestId: string;
  readonly action: string;
  readonly reason?: string;
}> {
  return {
    userId,
    requestId: await adminRequestId(),
    action,
    ...(reason === undefined ? {} : { reason }),
  };
}

export async function saveReferralSettingsAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("referrals.manage");
  const currency = text(formData, "currency");
  const result = await financeRunner(
    await actor(session.userId, "referrals.settings_save"),
    (executor) =>
      saveReferralSettings(
        executor,
        {
          currency,
          rewardMinor: minor(formData, "reward", currency),
          minOrderMinor: minor(formData, "minimum", currency),
          updatedAt: text(formData, "updatedAt"),
        },
        session.userId,
      ),
  );
  await afterSave(result);
}

export async function saveReferralProgrammeAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("referrals.manage");
  const share = percentTextToBp(text(formData, "maxCreditShare"));
  const result = await financeRunner(
    await actor(session.userId, "referrals.programme_save"),
    (executor) =>
      saveReferralProgramme(
        executor,
        {
          creditValidMonths: whole(formData, "creditValidMonths"),
          maxRewardsPerReferrer: whole(formData, "maxRewardsPerReferrer"),
          maxCreditShareBp: share < 0 ? Number.NaN : share,
          cookieDays: whole(formData, "cookieDays"),
          maxFriendUsesPerCodeDay: whole(formData, "maxFriendUsesPerCodeDay"),
          updatedAt: text(formData, "updatedAt"),
        },
        session.userId,
      ),
  );
  // A share above the cap names its own reason (spec 050 AC-48); any other refusal the form's.
  await afterSave(
    result,
    creditShareTooHigh(result) ? "maxCreditShareBp" : "programme",
  );
}

/** The switch: spec 012's audited, high-risk toggle of `referrals.enabled`, typed key included. */
export async function toggleReferralsAction(formData: FormData): Promise<void> {
  const session = await requirePermission("referrals.manage");
  const result = await toggleFlag(
    {
      userId: session.userId,
      requestId: await adminRequestId(),
      roles: session.roles,
    },
    {
      key: FLAG,
      scopeKind: "global",
      scopeRef: "*",
      enabled: text(formData, "enabled"),
      version: text(formData, "version"),
      confirmKey: text(formData, "confirmKey"),
    },
  );
  if (result.ok) {
    outcome({
      result: result.changed ? (result.enabled ? "on" : "off") : "unchanged",
    });
  }
  outcome({
    result: "toggle",
    reason: result.reason,
    ...(result.missing === undefined
      ? {}
      : { missing: result.missing.join(",") }),
  });
}

function afterCommand(result: AdminReferralResult, done: string): never {
  return result.ok
    ? outcome({ result: done })
    : outcome({ result: result.reason });
}

export async function voidReferralAction(formData: FormData): Promise<void> {
  const session = await requirePermission("referrals.manage");
  const parsed = AdminVoidReferralSchema.safeParse({
    referralId: text(formData, "referralId"),
    reason: text(formData, "reason"),
    updatedAt: text(formData, "updatedAt"),
  });
  if (!parsed.success) {
    outcome({
      result: parsed.error.issues.some((issue) => issue.path[0] === "reason")
        ? "reason"
        : "not_found",
    });
  }
  const input = parsed.data;
  const result = await financeRunner(
    await actor(session.userId, "referrals.void", input.reason),
    (executor) => adminVoidReferral(executor, input, new Date()),
  );
  afterCommand(result, "voided");
}

export async function disableReferralCodeAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("referrals.manage");
  const parsed = AdminDisableCodeSchema.safeParse({
    codeId: text(formData, "codeId"),
    reason: text(formData, "reason"),
  });
  if (!parsed.success) outcome({ result: "not_found" });
  const input = parsed.data;
  const result = await financeRunner(
    await actor(session.userId, "referrals.disable_code"),
    (executor) => adminDisableCode(executor, input),
  );
  afterCommand(result, "disabled");
}
