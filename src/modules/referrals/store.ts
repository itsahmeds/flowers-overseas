/**
 * Reads and writes of the programme, its amounts and its codes (spec 050 §5.1, §5.2 "Code and
 * link", "Schemas"; AC-1, AC-2, AC-4; TASK-484). Every function runs in the caller's transaction
 * through an `OrderExecutor`; rows are parsed with zod at the boundary.
 */
import { randomBytes } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import type { OrderExecutor } from "@/modules/orders";

import {
  type RandomBytes,
  generateReferralCode,
  normaliseReferralCode,
} from "./rules";

const Int = z.coerce.number().int();

const ProgrammeRow = z.object({
  credit_valid_months: Int,
  max_rewards_per_referrer: Int,
  max_credit_share_bp: Int,
  cookie_days: Int,
  max_friend_uses_per_code_day: Int,
});

/** `referral_programme`'s one row. */
export interface ReferralProgramme {
  readonly creditValidMonths: number;
  readonly maxRewardsPerReferrer: number;
  readonly maxCreditShareBp: number;
  readonly cookieDays: number;
  readonly maxFriendUsesPerCodeDay: number;
}

export async function loadProgramme(
  executor: OrderExecutor,
): Promise<ReferralProgramme> {
  const [row] = await executor.execute(sql`
    SELECT credit_valid_months, max_rewards_per_referrer, max_credit_share_bp, cookie_days,
           max_friend_uses_per_code_day
      FROM referral_programme WHERE id`);
  const parsed = ProgrammeRow.parse(row);
  return {
    creditValidMonths: parsed.credit_valid_months,
    maxRewardsPerReferrer: parsed.max_rewards_per_referrer,
    maxCreditShareBp: parsed.max_credit_share_bp,
    cookieDays: parsed.cookie_days,
    maxFriendUsesPerCodeDay: parsed.max_friend_uses_per_code_day,
  };
}

/** One currency's amounts, integer minor units. */
export interface ReferralSetting {
  readonly currency: string;
  readonly rewardMinor: number;
  readonly minOrderMinor: number;
}

const SettingRow = z.object({
  currency_code: z.string(),
  reward_minor: Int,
  min_order_minor: Int,
});

export async function loadSetting(
  executor: OrderExecutor,
  currency: string,
): Promise<ReferralSetting | null> {
  const [row] = await executor.execute(sql`
    SELECT currency_code, reward_minor, min_order_minor FROM referral_setting
     WHERE currency_code = ${currency}`);
  if (row === undefined) return null;
  const parsed = SettingRow.parse(row);
  return {
    currency: parsed.currency_code,
    rewardMinor: parsed.reward_minor,
    minOrderMinor: parsed.min_order_minor,
  };
}

/** A code as checkout and the landing read it. */
export interface ReferralCodeRow {
  readonly id: string;
  readonly code: string;
  readonly customerId: string;
  readonly currency: string;
  readonly active: boolean;
}

const CodeRow = z.object({
  id: z.uuid(),
  code: z.string(),
  customer_id: z.uuid(),
  currency_code: z.string(),
  status: z.enum(["active", "disabled"]),
});

function codeOf(row: unknown): ReferralCodeRow {
  const parsed = CodeRow.parse(row);
  return {
    id: parsed.id,
    code: parsed.code,
    customerId: parsed.customer_id,
    currency: parsed.currency_code,
    active: parsed.status === "active",
  };
}

/** The code by its id (the draft's `referral_code_id`), or null. */
export async function codeById(
  executor: OrderExecutor,
  id: string,
): Promise<ReferralCodeRow | null> {
  const [row] = await executor.execute(sql`
    SELECT id, code, customer_id, currency_code, status FROM referral_code WHERE id = ${id}`);
  return row === undefined ? null : codeOf(row);
}

/**
 * What a typed or linked value names (§5.2 `resolveReferralCode`): null for a value that cannot
 * be a code (no query is made) and for an unknown code. A disabled code is returned, inactive.
 */
export async function resolveReferralCode(
  executor: OrderExecutor,
  text: string,
): Promise<ReferralCodeRow | null> {
  const code = normaliseReferralCode(text);
  if (code === null) return null;
  const [row] = await executor.execute(sql`
    SELECT id, code, customer_id, currency_code, status FROM referral_code WHERE code = ${code}`);
  return row === undefined ? null : codeOf(row);
}

/** Thrown when five generated codes in a row were taken (§5.2: practically never). */
export class ReferralCodeExhaustedError extends Error {
  readonly code = "REFERRAL_CODE_EXHAUSTED";
  constructor() {
    super("REFERRAL_CODE_EXHAUSTED");
    this.name = "ReferralCodeExhaustedError";
  }
}

const CODE_ATTEMPTS = 5;

/**
 * The customer's one code, made on first call (§5.2 "Code and link"): `INSERT … ON CONFLICT DO
 * NOTHING`, then read. A concurrent first call that won the insert is read back; a clash on the
 * code itself leaves no row for the customer, so a new code is drawn, at most five times. A
 * redacted customer gets none (null).
 */
export async function ensureReferralCode(
  executor: OrderExecutor,
  customerId: string,
  currency: string,
  random: RandomBytes = randomBytes,
): Promise<ReferralCodeRow | null> {
  const [customer] = await executor.execute(sql`
    SELECT redacted FROM customer WHERE id = ${customerId}`);
  if (customer === undefined || customer["redacted"] === true) return null;
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
    await executor.execute(sql`
      INSERT INTO referral_code (customer_id, code, currency_code)
      VALUES (${customerId}, ${generateReferralCode(random)}, ${currency})
      ON CONFLICT DO NOTHING`);
    const [row] = await executor.execute(sql`
      SELECT id, code, customer_id, currency_code, status FROM referral_code
       WHERE customer_id = ${customerId}`);
    if (row !== undefined) return codeOf(row);
  }
  throw new ReferralCodeExhaustedError();
}
