/**
 * Finding a plan by its reference and the buyer's email, and spec 018's lookup for a plan (spec
 * 049 §2 "What the buyer sees", "Cancelling"; AC-20, AC-22; TASK-483).
 *
 * `findPlanByReference` is the one match both the public cancel page and the tracking lookup use:
 * the reference names the plan id's first eight hex digits, and the typed address must equal the
 * buyer snapshot's, compared as SHA-256 digests of the normalised forms with `timingSafeEqual`.
 * Two plans sharing a prefix are told apart by the address.
 *
 * `lookupPlan` is spec 018's lookup answer for a plan reference: when the pair matches a paid
 * plan whose link still opens, the plan link goes to the buyer's own address. Its outcome is for
 * the log line only; the page answers the same whatever happened. Nothing here logs the
 * reference, the address, the plan id or the link.
 */
import { createHash, timingSafeEqual } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import type { LocaleCode } from "@/config/locales";
import { normaliseEmail } from "@/lib/auth/tokens";
import { logger } from "@/lib/logger";
import {
  type OrderExecutor,
  type TrackingLookupOutcome,
  withExecutor,
} from "@/modules/orders";

import {
  PLAN_REFERENCE_PATTERN,
  type PlanTokenOptions,
  planLinkFor,
  resolvePlanToken,
  referencePrefix,
} from "./token";

/** The typed pair: a plan reference (any case, spaces ignored) and an email. */
export const PlanReferenceInputSchema = z.object({
  reference: z
    .string()
    .max(64)
    .transform((value) => value.replace(/\s+/gu, "").toUpperCase())
    .pipe(z.string().regex(PLAN_REFERENCE_PATTERN)),
  email: z.string().trim().pipe(z.email().max(254)),
});
export type PlanReferenceInput = z.infer<typeof PlanReferenceInputSchema>;

const PlanRow = z.object({
  id: z.uuid(),
  status: z.string(),
  locale_code: z.string(),
  email: z.string().nullable(),
});
export type PlanMatch = z.infer<typeof PlanRow>;

function digest(email: string): Buffer {
  return createHash("sha256").update(normaliseEmail(email)).digest();
}

function sameAddress(typed: string, stored: string | null): boolean {
  return stored !== null && timingSafeEqual(digest(typed), digest(stored));
}

/** The plan the pair names, or `undefined`. */
export async function findPlanByReference(
  executor: OrderExecutor,
  input: PlanReferenceInput,
): Promise<PlanMatch | undefined> {
  const prefix = referencePrefix(input.reference);
  if (prefix === null) return undefined;
  const rows = await executor.execute(sql`
    SELECT s.id, s.status, s.locale_code, s.buyer_snapshot ->> 'email' AS email
    FROM subscription s
    WHERE substr(replace(s.id::text, '-', ''), 1, 8) = ${prefix}`);
  return rows
    .map((row) => PlanRow.parse(row))
    .find((row) => sameAddress(input.email, row.email));
}

/** The plan link as the lookup hands it to the sender. */
export interface PlanLinkMail {
  readonly to: string;
  readonly locale: LocaleCode;
  readonly reference: string;
  readonly link: string;
}

export interface PlanLookupDeps extends PlanTokenOptions {
  /** Claims one lookup for the typed address (spec 018's limit, shared with orders). */
  readonly claim: (email: string) => Promise<boolean>;
  readonly send: (mail: PlanLinkMail) => Promise<void>;
}

/** Statuses whose plan link a buyer may be sent: a paid plan, running, done or cancelled. */
const LINKED = new Set(["active", "completed", "cancelled"]);

/** True when `reference` is shaped like a plan reference (the lookup's dispatch). */
export function isPlanReference(reference: unknown): boolean {
  return (
    typeof reference === "string" &&
    PLAN_REFERENCE_PATTERN.test(reference.replace(/\s+/gu, "").toUpperCase())
  );
}

/** One lookup of a plan reference: decides whether the plan link goes out, and sends it. */
export async function lookupPlan(
  input: unknown,
  locale: LocaleCode,
  deps: PlanLookupDeps,
): Promise<TrackingLookupOutcome> {
  const outcome = await decide(input, locale, deps);
  logger.info({ outcome }, "subscriptions.lookup");
  return outcome;
}

async function decide(
  input: unknown,
  locale: LocaleCode,
  deps: PlanLookupDeps,
): Promise<TrackingLookupOutcome> {
  const parsed = PlanReferenceInputSchema.safeParse(input);
  if (!parsed.success) return "silent";
  if (!(await deps.claim(parsed.data.email))) return "limited";
  const plan = await withExecutor(deps, "subscriptions.lookup", (executor) =>
    findPlanByReference(executor, parsed.data),
  );
  if (plan === undefined || plan.email === null || !LINKED.has(plan.status)) {
    return "silent";
  }
  const link = await planLinkFor(plan.id, locale, deps);
  const opens = await resolvePlanToken(link.split("/plan/")[1] ?? "", deps);
  if (!opens.ok || opens.subscriptionId !== plan.id) return "silent";
  await deps.send({
    to: plan.email,
    locale,
    reference: parsed.data.reference,
    link,
  });
  return "sent";
}
