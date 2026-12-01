/**
 * The plan emails (spec 049 §2 "What the buyer sees"; AC-11, AC-16, AC-17, AC-20, AC-23, AC-24;
 * TASK-483): S3 after a cancel has committed, and S1 and S2 from the `subscription.notify` sweep. Wired in `lib/` because the email renderers are
 * imported by `app/`, `lib/` and the jobs only, never by a module barrel an indexable page reaches.
 *
 * `cancelPlan` calls `notifyCancelled` once, after its transaction committed and only for the
 * `confirm` that moved the plan to `cancelled`, so a replay or a second click sends nothing. The
 * mode rule is spec 016's: a `live` plan always, a `test` plan only outside production. The email
 * goes to the buyer snapshot's address in the plan's locale; nothing here logs it.
 *
 * S1 and S2 follow `subscription.paid` and `delivery.rescheduled`, which are written inside other
 * transactions (spec 013's reconcile, materialisation, an admin move). They are queued **after the
 * commit** by the events themselves: `sendDuePlanEmails` (the minute tick's `subscription.notify`)
 * reads committed events of the last `PLAN_EMAIL_LOOKBACK_DAYS` with no sent email, and sends each
 * in its own transaction under spec 016's ledger: one `notification_delivery` row keyed
 * `subscription_event:{eventId}` (template, `buyer`), inserted `queued` and locked, the send under
 * the idempotency key `{source_key}:{template}:buyer`, then `sent`. A row already sent is skipped,
 * so a re-run or a concurrent sweep sends nothing twice; a failed send rolls its row back and the
 * next minute retries it. S1 attaches the terms PDF of the plan's `terms_version`; a live plan
 * whose PDF is not configured is not sent (`TERMS_PDF_MISSING`), as B1. Logs carry ids, the
 * template and the outcome only.
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { CountryIso2 } from "@/config/countries";
import { type CurrencyCode, isCurrencyCode } from "@/config/currencies";
import { type LocaleCode, isLocaleCode } from "@/config/locales";
import { termsPdfFor } from "@/config/notifications";
import { mailerConfig } from "@/lib/env.auth";
import { appEnvironment } from "@/lib/env.schema";
import { logger } from "@/lib/logger";
import { isClosedHoliday } from "@/modules/geo";
import {
  formatDate,
  formatList,
  formatMoney,
  formatRegionName,
  localePath,
} from "@/modules/i18n";
import {
  type MailAttachment,
  type Mailer,
  MailerError,
  getMailer,
} from "@/modules/notifications";
import {
  type RenderedPlanEmail,
  TermsPdfMissing,
  firstNameOf,
  renderPlanCancelledEmail,
  renderPlanConfirmedEmail,
  renderPlanMovedEmail,
} from "@/modules/notifications/emails";
import {
  type EngineConnection,
  type OrderExecutor,
  withExecutor,
} from "@/modules/orders";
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

/* ------------------------------------------------------------------------ */
/* S1 and S2: the post-commit sweep                                          */
/* ------------------------------------------------------------------------ */

/** How long an unsent S1 or S2 is still worth sending. */
export const PLAN_EMAIL_LOOKBACK_DAYS = 7;

/** The event each email follows, and its `notification_delivery.template_key`. */
export const PLAN_EMAIL_TEMPLATES = {
  "subscription.paid": "plan-confirmed",
  "delivery.rescheduled": "plan-delivery-moved",
} as const;
type PlanEmailEvent = keyof typeof PLAN_EMAIL_TEMPLATES;

/** At most this many events per run; the next minute takes the rest. */
const BATCH = 50;

type Transaction = <T>(
  fn: (executor: OrderExecutor) => Promise<T>,
) => Promise<T>;

export interface PlanEmailDeps {
  /** One transaction per email; a fresh `system` one by default. */
  readonly transaction?: Transaction;
  readonly mailer?: () => Mailer;
  readonly provider?: () => "resend" | "capture";
  /** Spec 016's mode rule: test plans are mailed only outside production. */
  readonly sendTestPlans?: boolean;
  readonly origin?: string;
  /** The terms PDF of a version for a locale (`src/config/notifications.ts` by default). */
  readonly termsPdf?: (
    termsVersion: string,
    locale: LocaleCode,
  ) => { readonly filename: string; readonly url: string } | null;
  readonly now?: () => Date;
}

const DueEvent = z.object({
  id: z.uuid(),
  subscription_id: z.uuid(),
  type: z.enum(["subscription.paid", "delivery.rescheduled"]),
});
type Due = z.infer<typeof DueEvent>;

const sourceKeyOf = (eventId: string): string =>
  `subscription_event:${eventId}`;

/** The committed S1 and S2 events with no sent email, oldest first. */
export async function duePlanEmails(
  executor: OrderExecutor,
  now: Date,
  sendTestPlans: boolean,
): Promise<Due[]> {
  const since = new Date(now.getTime() - PLAN_EMAIL_LOOKBACK_DAYS * 86_400_000);
  const rows = await executor.execute(sql`
    SELECT e.id, e.subscription_id, e.type
    FROM subscription_event e JOIN subscription s ON s.id = e.subscription_id
    WHERE e.type IN ('subscription.paid', 'delivery.rescheduled')
      AND e.occurred_at >= ${since.toISOString()}::timestamptz
      AND (s.mode = 'live' OR ${sendTestPlans})
      AND NOT EXISTS (
        SELECT 1 FROM notification_delivery n
        WHERE n.source_key = 'subscription_event:' || e.id::text AND n.recipient_ref = 'buyer'
          AND n.status <> 'queued')
    ORDER BY e.occurred_at, e.id
    LIMIT ${BATCH}`);
  return rows.map((row) => DueEvent.parse(row));
}

const PlanFacts = z.object({
  mode: z.enum(["test", "live"]),
  locale_code: z.string().refine(isLocaleCode),
  email: z.email(),
  name: z.string().min(1),
  city: z.string().min(1),
  iso2: z.string().length(2),
  total_minor: z.coerce.number().int().positive(),
  per_delivery_minor: z.coerce.number().int().positive(),
  currency_code: z.string().refine(isCurrencyCode),
  terms_version: z.string().nullable(),
});
type Facts = z.infer<typeof PlanFacts> & { readonly locale: LocaleCode };

async function planFacts(
  executor: OrderExecutor,
  subscriptionId: string,
): Promise<Facts> {
  const [row] = await executor.execute(sql`
    SELECT s.mode, s.locale_code, s.buyer_snapshot ->> 'email' AS email,
           s.buyer_snapshot ->> 'name' AS name, s.recipient_snapshot ->> 'city' AS city, c.iso2,
           s.total_minor, s.per_delivery_minor, s.currency_code, s.terms_version
    FROM subscription s JOIN country c ON c.id = s.destination_country_id
    WHERE s.id = ${subscriptionId}`);
  const facts = PlanFacts.parse(row);
  return { ...facts, locale: facts.locale_code as LocaleCode };
}

const day = (
  date: string,
  locale: LocaleCode,
  style: "weekdayDayMonth" | "monthName",
) => formatDate(new Date(`${date}T12:00:00Z`), locale, style, "UTC");

interface Composed {
  readonly tag: "plan_confirmed" | "plan_moved";
  readonly rendered: RenderedPlanEmail;
  readonly attachments: readonly MailAttachment[];
}

/** S1 for a paid plan: every delivery not cancelled, the money and the terms PDF. */
async function composeConfirmed(
  executor: OrderExecutor,
  subscriptionId: string,
  facts: Facts,
  deps: PlanEmailDeps,
): Promise<Composed> {
  const dates = (
    await executor.execute(sql`
      SELECT scheduled_date::text AS date FROM subscription_delivery
      WHERE subscription_id = ${subscriptionId} AND status <> 'cancelled'
      ORDER BY seq`)
  ).map((row) => z.iso.date().parse(row["date"]));
  const pdf =
    facts.terms_version === null
      ? null
      : (deps.termsPdf ?? termsPdfFor)(facts.terms_version, facts.locale);
  if (pdf === null && facts.mode === "live") throw new TermsPdfMissing();
  const currency = facts.currency_code as CurrencyCode;
  const money = (amountMinor: number) =>
    formatMoney({ amountMinor, currency }, facts.locale);
  const origin = originOf(deps);
  return {
    tag: "plan_confirmed",
    rendered: renderPlanConfirmedEmail({
      locale: facts.locale,
      reference: planReference(subscriptionId),
      firstName: firstNameOf(facts.name),
      city: facts.city,
      dates: dates.map((date) => day(date, facts.locale, "weekdayDayMonth")),
      total: money(facts.total_minor),
      perDelivery: money(facts.per_delivery_minor),
      attachments: pdf === null ? [] : [pdf.filename],
      link: await planLinkFor(subscriptionId, facts.locale, {
        executor,
        origin,
      }),
      cancelUrl: `${origin}${localePath(facts.locale, "home", "plan", "cancel")}`,
    }),
    attachments:
      pdf === null
        ? []
        : [
            {
              filename: pdf.filename,
              path: pdf.url,
              contentType: "application/pdf",
            },
          ],
  };
}

const MovedEvent = z.object({
  actor: z.string(),
  payload: z.object({ from_date: z.iso.date(), to_date: z.iso.date() }).loose(),
});

/** S2 for one move: who moved it decides the sentence; a holiday on the planned day is named. */
async function composeMoved(
  executor: OrderExecutor,
  eventId: string,
  subscriptionId: string,
  facts: Facts,
  deps: PlanEmailDeps,
): Promise<Composed> {
  const [row] = await executor.execute(sql`
    SELECT actor, payload FROM subscription_event WHERE id = ${eventId}`);
  const event = MovedEvent.parse(row);
  const from = event.payload.from_date;
  const holiday = isClosedHoliday(facts.iso2 as CountryIso2, from);
  return {
    tag: "plan_moved",
    rendered: renderPlanMovedEmail({
      locale: facts.locale,
      reference: planReference(subscriptionId),
      month: day(from, facts.locale, "monthName"),
      fromDate: day(from, facts.locale, "weekdayDayMonth"),
      toDate: day(event.payload.to_date, facts.locale, "weekdayDayMonth"),
      cause: event.actor.startsWith("admin:") ? "agreed" : "system",
      holidayCountry: holiday
        ? formatRegionName(facts.iso2, facts.locale)
        : null,
      link: await planLinkFor(subscriptionId, facts.locale, {
        executor,
        origin: originOf(deps),
      }),
    }),
    attachments: [],
  };
}

function originOf(deps: PlanEmailDeps): string {
  return z
    .url()
    .parse(
      deps.origin ??
        process.env["NEXT_PUBLIC_SITE_URL"] ??
        "http://localhost:3000",
    )
    .replace(/\/+$/u, "");
}

/** Claims the ledger row (`queued`, locked) and answers whether it still needs sending. */
async function claim(
  executor: OrderExecutor,
  due: Due,
  template: string,
  locale: LocaleCode,
  provider: "resend" | "capture",
): Promise<{ readonly id: string; readonly queued: boolean }> {
  const sourceKey = sourceKeyOf(due.id);
  await executor.execute(sql`
    INSERT INTO notification_delivery (source_key, template_key, audience, recipient_ref,
                                       locale_code, provider, status, status_at)
    VALUES (${sourceKey}, ${template}, 'buyer', 'buyer', ${locale}, ${provider}, 'queued', now())
    ON CONFLICT (source_key, template_key, recipient_ref) DO NOTHING`);
  const [row] = await executor.execute(sql`
    SELECT id, status FROM notification_delivery
    WHERE source_key = ${sourceKey} AND template_key = ${template} AND recipient_ref = 'buyer'
    FOR UPDATE`);
  const claimed = z.object({ id: z.uuid(), status: z.string() }).parse(row);
  return { id: claimed.id, queued: claimed.status === "queued" };
}

/** One event's email in `executor`'s transaction: `sent` or `skipped` (already sent). */
async function sendPlanEmail(
  executor: OrderExecutor,
  due: Due,
  deps: PlanEmailDeps,
): Promise<"sent" | "skipped"> {
  const template = PLAN_EMAIL_TEMPLATES[due.type as PlanEmailEvent];
  const facts = await planFacts(executor, due.subscription_id);
  const provider = (deps.provider ?? (() => mailerConfig(process.env).kind))();
  const row = await claim(executor, due, template, facts.locale, provider);
  if (!row.queued) return "skipped";
  const composed =
    due.type === "subscription.paid"
      ? await composeConfirmed(executor, due.subscription_id, facts, deps)
      : await composeMoved(executor, due.id, due.subscription_id, facts, deps);
  const sourceKey = sourceKeyOf(due.id);
  let providerRef: string | null;
  try {
    providerRef = (
      await (deps.mailer ?? getMailer)().send({
        tag: composed.tag,
        to: facts.email,
        subject: composed.rendered.subject,
        text: composed.rendered.text,
        html: composed.rendered.html,
        idempotencyKey: `${sourceKey}:${template}:buyer`,
        ...(composed.attachments.length === 0
          ? {}
          : { attachments: [...composed.attachments] }),
      })
    ).providerRef;
  } catch (error) {
    // The key was used with another body inside Resend's window: the first send was accepted.
    if (!(
      error instanceof MailerError &&
      error.code === "invalid_idempotent_request"
    )) {
      throw error;
    }
    providerRef = null;
  }
  await executor.execute(sql`
    UPDATE notification_delivery
    SET status = 'sent', provider_message_id = ${providerRef}, status_at = now()
    WHERE id = ${row.id}`);
  return "sent";
}

export interface PlanEmailCounts {
  readonly sent: number;
  readonly skipped: number;
  readonly failed: number;
}

/** The `subscription.notify` sweep (the file header). */
export async function sendDuePlanEmails(
  deps: PlanEmailDeps = {},
): Promise<PlanEmailCounts> {
  const transaction: Transaction =
    deps.transaction ??
    ((fn) => withExecutor(undefined, "subscriptions.notify", fn));
  const now = (deps.now ?? (() => new Date()))();
  const sendTestPlans =
    deps.sendTestPlans ?? appEnvironment(process.env) !== "production";
  const due = await transaction((executor) =>
    duePlanEmails(executor, now, sendTestPlans),
  );
  const counts = { sent: 0, skipped: 0, failed: 0 };
  for (const event of due) {
    const fields = {
      subscription_id: event.subscription_id,
      event_id: event.id,
      template_key: PLAN_EMAIL_TEMPLATES[event.type as PlanEmailEvent],
    };
    try {
      const outcome = await transaction((executor) =>
        sendPlanEmail(executor, event, deps),
      );
      counts[outcome] += 1;
      logger.info({ ...fields, outcome }, "plan_email");
    } catch (error) {
      counts.failed += 1;
      logger.warn(
        {
          ...fields,
          outcome: "failed",
          error: error instanceof Error ? error.name : "unknown",
        },
        "plan_email_failed",
      );
    }
  }
  return counts;
}
