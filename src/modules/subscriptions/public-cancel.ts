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
 * says anything about a plan). The match is `findPlanByReference`'s, the lookup's too. Nothing
 * here logs the reference, the address, the reason or the plan id.
 */
import { logger } from "@/lib/logger";
import { type EngineConnection, withExecutor } from "@/modules/orders";

import { type CancelDeps, cancelPlan } from "./cancel";
import { PlanReferenceInputSchema, findPlanByReference } from "./lookup";

export type PublicCancelOutcome = "cancelled" | "silent";

export interface PublicCancelDeps extends EngineConnection {
  readonly cancel: CancelDeps;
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
  const parsed = PlanReferenceInputSchema.safeParse(input);
  if (!parsed.success) return "silent";
  const plan = await withExecutor(
    deps,
    "subscriptions.public_cancel",
    (executor) => findPlanByReference(executor, parsed.data),
  );
  if (plan?.status !== "active") return "silent";
  const result = await cancelPlan(plan.id, "buyer", "confirm", deps.cancel);
  return result?.step === "confirm" ? "cancelled" : "silent";
}
