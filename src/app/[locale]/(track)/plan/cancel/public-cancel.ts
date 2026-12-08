/**
 * The public cancel page's seams (spec 049 §2 "Cancelling"; AC-20; TASK-483): the paths, the
 * per-address limit and the work run after the answer. The route stays thin.
 *
 * Order of a submission: the **honeypot** first (a filled field gets the receipt and nothing
 * else), then the **limit** (5 submissions per typed address per hour, spec 012's
 * `auth_email_send` counter under its own `plan_cancel` scope; no IP is read), then the receipt,
 * with the match and the cancel run by `after()`, so the answer and its timing are the same for a
 * matching and a non-matching pair.
 */
import type { LocaleCode } from "@/config/locales";
import { claimSend } from "@/lib/auth/send-limit";
import { logger } from "@/lib/logger";
import { captureWarning } from "@/lib/sentry";
import { localePath } from "@/modules/i18n";
import { adminRefundDeps } from "@/modules/payments";
import { sendPlanCancelled } from "@/lib/plan-emails";
import { cancelByReference } from "@/modules/subscriptions";

/** Submissions per typed address per hour. */
export const PLAN_CANCEL_LIMIT = 5;
export const PLAN_CANCEL_SCOPE = "plan_cancel";
/** The honeypot's field name, the florist application's (spec 048 §2). */
export const PLAN_CANCEL_HONEYPOT = "hp";

export function cancelPagePath(
  locale: LocaleCode,
  leaf?: "done" | "limited",
): string {
  return leaf === undefined
    ? localePath(locale, "home", "plan", "cancel")
    : localePath(locale, "home", "plan", "cancel", leaf);
}

/** Claims one submission for the typed address; `false` when it is over its limit. */
export function claimCancel(email: string): Promise<boolean> {
  return claimSend(email, {
    limit: PLAN_CANCEL_LIMIT,
    scope: PLAN_CANCEL_SCOPE,
  });
}

/** Matches and cancels, after the answer. A server with no payment provider cancels nothing. */
export async function runPublicCancel(input: {
  readonly reference: unknown;
  readonly email: unknown;
}): Promise<void> {
  try {
    const refunds = adminRefundDeps();
    if (refunds === null) {
      logger.warn({}, "subscriptions.public_cancel_no_provider");
      return;
    }
    await cancelByReference(input, {
      cancel: { refunds, notifyCancelled: sendPlanCancelled },
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "unknown";
    logger.error({ error: name }, "subscriptions.public_cancel_failed");
    captureWarning("subscriptions.public_cancel_failed");
  }
}
