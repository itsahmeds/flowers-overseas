/**
 * The plan emails the web process sends (spec 049 §2 "What the buyer sees"; AC-17, AC-20, AC-23;
 * TASK-483): S3 after a cancel has committed. Wired in `lib/` because the email renderers are
 * imported by `app/`, `lib/` and the jobs only, never by a module barrel an indexable page reaches.
 *
 * `cancelPlan` calls `notifyCancelled` once, after its transaction committed and only for the
 * `confirm` that moved the plan to `cancelled`, so a replay or a second click sends nothing. The
 * mode rule is spec 016's: a `live` plan always, a `test` plan only outside production. The email
 * goes to the buyer snapshot's address in the plan's locale; nothing here logs it.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import { isLocaleCode } from "@/config/locales";
import { appEnvironment } from "@/lib/env.schema";
import { formatDate, formatList, formatMoney } from "@/modules/i18n";
import { getMailer } from "@/modules/notifications";
import { renderPlanCancelledEmail } from "@/modules/notifications/emails";
import { type EngineConnection, withExecutor } from "@/modules/orders";
import { planLinkFor, planReference } from "@/modules/subscriptions";

/** What a confirmed cancel hands the notifier. */
export interface CancelledPlan {
  readonly dates: readonly string[];
  readonly refundedMinor: number;
  readonly currency: string;
}

const PlanRow = z.object({
  mode: z.enum(["test", "live"]),
  locale_code: z.string().refine(isLocaleCode),
  email: z.email(),
});

/** S3 for one cancelled plan. */
export async function sendPlanCancelled(
  subscriptionId: string,
  cancelled: CancelledPlan,
  options: EngineConnection = {},
): Promise<void> {
  const plan = PlanRow.parse(
    (
      await withExecutor(options, "subscriptions.notify", (executor) =>
        executor.execute(sql`
          SELECT mode, locale_code, buyer_snapshot ->> 'email' AS email
          FROM subscription WHERE id = ${subscriptionId}`),
      )
    )[0],
  );
  if (plan.mode !== "live" && appEnvironment(process.env) === "production") {
    return;
  }
  const locale = plan.locale_code;
  if (!isLocaleCode(locale) || !isCurrencyCode(cancelled.currency)) return;
  const currency: CurrencyCode = cancelled.currency;
  const rendered = renderPlanCancelledEmail({
    locale,
    reference: planReference(subscriptionId),
    refunded: formatMoney(
      { amountMinor: cancelled.refundedMinor, currency },
      locale,
    ),
    cancelledDates: formatList(
      cancelled.dates.map((date) =>
        formatDate(
          new Date(`${date}T12:00:00Z`),
          locale,
          "weekdayDayMonth",
          "UTC",
        ),
      ),
      locale,
    ),
    link: await planLinkFor(subscriptionId, locale, options),
  });
  await getMailer().send({
    tag: "plan_cancelled",
    to: plan.email,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
  });
}
