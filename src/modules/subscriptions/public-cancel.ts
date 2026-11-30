/**
 * The public cancel page's decision (spec 049 §2 "Cancelling", §8; AC-20; TASK-483).
 *
 * Anyone can stop a plan without signing in: the plan reference and the buyer's email. **The
 * answer is the same receipt whatever happens**, so the route renders it from nothing this
 * function returns, after the response (`after()`), and nobody learns whether a plan exists or
 * which email bought it. This function decides and acts, and names its outcome for the log line:
 *
 *  - `silent`: the input does not parse, no plan has the reference, the email is not the plan's,
 *    or the plan is not `active` (nothing left to stop);
 *  - `cancelled`: the plan was cancelled exactly as from its status page (`cancelPlan(id, 'buyer',
 *    'confirm')`).
 *
 * The honeypot and the per-address limit are the route's (they decide the page shown, and neither
 * says anything about a plan). The two addresses are compared as SHA-256 digests of their
 * normalised forms with `timingSafeEqual`. Nothing here logs the reference, the address, the
 * reason or the plan id.
 */
import { createHash, timingSafeEqual } from "node:crypto";

import { sql } from "drizzle-orm";
import { z } from "zod";

import { normaliseEmail } from "@/lib/auth/tokens";
import { logger } from "@/lib/logger";
import { type EngineConnection, withExecutor } from "@/modules/orders";

import { type CancelDeps, cancelPlan } from "./cancel";
import { referencePrefix } from "./token";

/** The cancel form's fields (§2): a reference, an email and an optional reason. */
export const PlanCancelFormSchema = z
  .object({
    reference: z
      .string()
      .max(64)
      .transform((value) => referencePrefix(value.replace(/\s+/gu, "")))
      .pipe(z.string().regex(/^[0-9a-f]{8}$/u)),
    email: z.string().trim().pipe(z.email().max(254)),
    reason: z.string().max(1_000).optional(),
  })
  .strict();

export type PublicCancelOutcome = "cancelled" | "silent";

export interface PublicCancelDeps extends EngineConnection {
  readonly cancel: CancelDeps;
}

const PlanRow = z.object({
  id: z.uuid(),
  status: z.string(),
  email: z.string().nullable(),
});

function digest(email: string): Buffer {
  return createHash("sha256").update(normaliseEmail(email)).digest();
}

/** True when `typed` and `stored` name the same address. */
function sameAddress(typed: string, stored: string | null): boolean {
  return stored !== null && timingSafeEqual(digest(typed), digest(stored));
}

/** One submission of the cancel page. See the module note. */
export async function cancelByReference(
  input: unknown,
  deps: PublicCancelDeps,
): Promise<PublicCancelOutcome> {
  const outcome = await decide(input, deps);
  logger.info({ outcome }, "subscriptions.public_cancel");
  return outcome;
}

async function decide(
  input: unknown,
  deps: PublicCancelDeps,
): Promise<PublicCancelOutcome> {
  const parsed = PlanCancelFormSchema.safeParse(input);
  if (!parsed.success) return "silent";
  const rows = await withExecutor(
    deps,
    "subscriptions.public_cancel",
    (executor) =>
      executor.execute(sql`
        SELECT s.id, s.status, s.buyer_snapshot ->> 'email' AS email
        FROM subscription s
        WHERE substr(replace(s.id::text, '-', ''), 1, 8) = ${parsed.data.reference}`),
  );
  const plan = rows
    .map((row) => PlanRow.parse(row))
    .find(
      (row) =>
        row.status === "active" && sameAddress(parsed.data.email, row.email),
    );
  if (plan === undefined) return "silent";
  const result = await cancelPlan(plan.id, "buyer", "confirm", deps.cancel);
  return result?.step === "confirm" ? "cancelled" : "silent";
}
