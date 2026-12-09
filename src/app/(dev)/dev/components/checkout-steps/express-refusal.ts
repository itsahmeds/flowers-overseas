/**
 * The express post of `/dev/components/checkout-steps` (spec 013 §14 A-founder-2026-10-25a X.4,
 * AC-62; TASK-424): answers every wallet's confirm with X.4's price refusal, so step 3's refused
 * state (the notice that takes focus, the panel waiting for "Continue at") can be audited and
 * photographed without a draft or Stripe. It writes nothing and reads nothing; with `ENABLE_DEV_UI` off it refuses as `unavailable`, as a step
 * without the methods does.
 */
"use server";

import { devUiEnabled } from "@/lib/env.schema";
import type { ExpressPayOutcome } from "@/modules/checkout";

import { EXPRESS_PRICE_CHANGE } from "../checkout-steps";

export async function refuseExpressFixture(): Promise<ExpressPayOutcome> {
  if (!devUiEnabled(process.env)) {
    return { outcome: "refused", reason: "unavailable" };
  }
  return {
    outcome: "refused",
    reason: "price_changed",
    ...EXPRESS_PRICE_CHANGE,
  };
}
