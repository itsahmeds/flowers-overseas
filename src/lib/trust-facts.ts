/**
 * The facts the trust points' predicates read at render (spec 004 §14 A-founder-2026-10-24a item
 * 11, AC-116 (b) and (c); TASK-394): the committed order transition table, and whether real
 * payments are live.
 *
 * **Live payments** need both halves: spec 013's `payments.stripe` flag on **and** the
 * environment's Stripe mode live (a live secret key in `production`, the key spec 013 AC-40
 * reads). Off, in test mode, or with only the backup processor configured (no Stripe key at all)
 * the answer is `false`, so "Secure payment", whose sentence names Stripe, is never shown untrue.
 * The flag is read only when the key is live, so a build or a preview with no live key never asks
 * the database; a flag read that fails counts as off (a claim fails closed) and says so at `warn`.
 *
 * Turning the flag off purges every page carrying the points: `payments.stripe` dirties the
 * `trust` entity (`src/config/feature-flags.ts`), whose tag `src/lib/cache.ts` resolves to every
 * home and product page.
 */
import { TRANSITIONS } from "@/config/order-machine";
import type { TrustFacts } from "@/config/trust";

import { appEnvironment, LIVE_STRIPE_KEY_PREFIXES } from "./env.schema.ts";
import { isEnabled } from "./flags.ts";
import { logger } from "./logger.ts";

type EnvSource = Readonly<Record<string, string | undefined>>;

/** The global flag that turns Stripe payments on (spec 013 §12). */
export const STRIPE_PAYMENTS_FLAG = "payments.stripe";

/** Is the environment's Stripe mode live: a live secret key, in production? */
export function stripeLiveMode(source: EnvSource): boolean {
  const key = source["STRIPE_SECRET_KEY"]?.trim() ?? "";
  return (
    appEnvironment(source) === "production" &&
    LIVE_STRIPE_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
  );
}

/** Are real payments live: Stripe's live mode and the `payments.stripe` flag on? */
export async function livePayments(
  source: EnvSource = process.env,
  stripeFlagOn: () => Promise<boolean> = () => isEnabled(STRIPE_PAYMENTS_FLAG),
): Promise<boolean> {
  if (!stripeLiveMode(source)) return false;
  try {
    return await stripeFlagOn();
  } catch {
    logger.warn(
      { event: "trust.payments_flag_unread", flag: STRIPE_PAYMENTS_FLAG },
      "payments flag unread; the secure payment point is not shown",
    );
    return false;
  }
}

/** The facts as committed and configured, for one render. */
export async function trustFacts(): Promise<TrustFacts> {
  return { transitions: TRANSITIONS, livePayments: await livePayments() };
}
