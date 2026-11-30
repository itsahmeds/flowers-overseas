/**
 * The plan status page's body (spec 049 §5.3; AC-17, AC-18, AC-21; artboards `plan-status-*`;
 * TASK-483): the reference, the plan in one line, what was paid and refunded, every delivery with
 * its date, its state and its tracking link, then the cancel control, its review or its done
 * sentence, and help. No recipient field is rendered: the view carries none but the city.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { COMPANY, whatsappHref } from "@/config/company";
import type { LocaleCode } from "@/config/locales";
import { formatDate, formatMoney } from "@/modules/i18n";
import type { BuyerStep } from "@/modules/orders";
import type { CancelReview, PlanStatusView } from "@/modules/subscriptions";
import { PAGE_FRAME } from "@/modules/ui";

export interface PlanStatusPageProps {
  readonly view: PlanStatusView;
  readonly locale: LocaleCode;
  /** The destination's name and the plan's size, already in this locale. */
  readonly country: string;
  readonly size: string;
  /** Each materialised delivery's tracking link, by order id. */
  readonly trackingHrefs: Readonly<Record<string, string>>;
  readonly review: CancelReview | null;
  readonly done: boolean;
  readonly cancelHref: string;
  readonly cancelAction: () => Promise<void>;
}

/** The tracking page's headline key for each buyer step. */
const STEP_KEYS: Readonly<Record<BuyerStep, string>> = {
  placed: "tracking.headline.placed",
  confirmed: "tracking.headline.confirmed",
  being_made: "tracking.headline.beingMade",
  on_its_way: "tracking.headline.onItsWay",
  delivered: "tracking.headline.delivered",
  closed: "tracking.headline.closed",
  cancelled: "tracking.headline.cancelled",
};

/** Midday UTC on a calendar date: formatted in UTC it is that date everywhere. */
function calendarDay(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

const BUTTON =
  "inline-grid min-h-[48px] cursor-pointer place-items-center rounded-full px-[20px] text-center font-bold";

export function PlanStatusPage({
  view,
  locale,
  country,
  size,
  trackingHrefs,
  review,
  done,
  cancelHref,
  cancelAction,
}: PlanStatusPageProps): ReactElement {
  const t = useTranslations();
  const say = t as unknown as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const money = (amountMinor: number): string =>
    formatMoney({ amountMinor, currency: view.paid.currency }, locale);
  const day = (date: string): string =>
    formatDate(calendarDay(date), locale, "weekdayDayMonth", "UTC");
  const longDay = (instant: Date): string =>
    formatDate(instant, locale, "longDate", "UTC");
  const refunded = view.refunds.reduce(
    (sum, refund) => sum + refund.amountMinor,
    0,
  );
  const reviewSeqs = new Set(
    review?.deliveries.map((delivery) => delivery.seq) ?? [],
  );

  return (
    <main className={PAGE_FRAME} data-fo-plan-status={view.status} id="main">
      <div className="grid max-w-[720px] gap-[24px] py-[28px]">
        <header className="grid gap-[8px]">
          <p className="eyebrow m-0">
            {t("planStatus.eyebrow", { reference: view.reference })}
          </p>
          <h1 className="display text-3xl-fluid m-0 leading-[1.05]">
            {view.status === "cancelled"
              ? t("tracking.headline.cancelled")
              : view.status === "completed"
                ? t("planStatus.completed")
                : t("plan.h1", { country })}
          </h1>
          <p className="text-ink-2 m-0">
            {view.city === null
              ? t("planStatus.summary", { size, n: view.deliveryCount })
              : t("planStatus.summaryCity", {
                  size,
                  n: view.deliveryCount,
                  city: view.city,
                })}
          </p>
          {view.paidAt === null ? (
            <p className="text-ink-2 m-0">{t("tracking.headline.placed")}</p>
          ) : (
            <p className="text-ink-2 m-0">
              {t("planStatus.paid", {
                amount: money(view.paid.amountMinor),
                date: longDay(view.paidAt),
              })}
            </p>
          )}
          {view.refunds.map((refund) => (
            <p
              className="text-ink m-0 font-bold"
              key={refund.succeededAt.toISOString()}
            >
              {t("planStatus.refunded", {
                amount: money(refund.amountMinor),
                date: longDay(refund.succeededAt),
              })}
            </p>
          ))}
        </header>

        {done ? (
          <p className="bg-sage-wash rounded-field m-0 px-[18px] py-[14px]" role="status">
            {t("planStatus.done", { amount: money(refunded) })}
          </p>
        ) : null}

        <section aria-labelledby="plan-deliveries" className="grid gap-[12px]">
          <h2 className="display text-h3 m-0" id="plan-deliveries">
            {t("planStatus.deliveries")}
          </h2>
          <ol className="m-0 grid list-none gap-[12px] p-0">
            {view.deliveries.map((delivery) => {
              const href =
                delivery.orderId === undefined
                  ? undefined
                  : trackingHrefs[delivery.orderId];
              return (
                <li
                  className="border-rule grid gap-[2px] border-b border-solid pb-[12px]"
                  data-fo-plan-delivery={delivery.seq}
                  key={delivery.seq}
                >
                  <span className="text-ink font-bold">{day(delivery.date)}</span>
                  {delivery.movedFrom === undefined ? null : (
                    <span className="text-ink-2 text-sm">
                      {t("planStatus.movedFrom", { date: day(delivery.movedFrom) })}
                    </span>
                  )}
                  <span className="text-ink-2">
                    {delivery.state === "scheduled"
                      ? t("planStatus.scheduled")
                      : say(STEP_KEYS[delivery.state])}
                    {review?.stillArriving.includes(delivery.seq) === true
                      ? ` · ${t("planStatus.review.stillArriving")}`
                      : null}
                  </span>
                  {href === undefined ? null : (
                    <a
                      className="text-link hover:text-link-strong font-bold underline underline-offset-4"
                      href={href}
                    >
                      {t("planStatus.track")}
                    </a>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        {view.status !== "active" ? null : review === null ? (
          <section className="grid gap-[10px]">
            <p className="text-ink-2 m-0">{t("planStatus.cancelIntro")}</p>
            <a
              className={`${BUTTON} bg-card text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)] justify-self-start`}
              href={cancelHref}
            >
              {t("planCancel.title")}
            </a>
          </section>
        ) : (
          <section aria-labelledby="plan-cancel" className="grid gap-[12px]">
            <h2 className="display text-h3 m-0" id="plan-cancel" tabIndex={-1}>
              {t("planCancel.title")}
            </h2>
            {review.deliveries.length === 0 ? (
              <p className="m-0">{t("planStatus.review.nothing")}</p>
            ) : (
              <>
                <p className="m-0 font-bold">{t("planStatus.review.stops")}</p>
                <ul className="m-0 grid gap-[4px] ps-[20px]">
                  {view.deliveries
                    .filter((delivery) => reviewSeqs.has(delivery.seq))
                    .map((delivery) => (
                      <li key={delivery.seq}>{day(delivery.date)}</li>
                    ))}
                </ul>
                <p className="m-0 font-bold">
                  {t("planStatus.review.refund", {
                    amount: money(review.amountMinor),
                  })}
                </p>
                <form action={cancelAction}>
                  <button
                    className={`${BUTTON} bg-accent text-on-accent hover:bg-accent-strong`}
                    type="submit"
                  >
                    {t("planCancel.button")}
                  </button>
                </form>
              </>
            )}
            <a
              className="text-link hover:text-link-strong font-bold underline underline-offset-4"
              href={cancelHref.replace(/\?.*$/u, "")}
            >
              {t("planStatus.review.keep")}
            </a>
          </section>
        )}

        <section className="grid gap-[6px]">
          <h2 className="display text-h3 m-0">{t("tracking.help.title")}</h2>
          <a
            className="font-display text-md text-link underline underline-offset-[5px]"
            href={whatsappHref(COMPANY.contact)}
          >
            {t("tracking.help.whatsapp", { phone: COMPANY.contact.phoneDisplay })}
          </a>
          <p className="text-ink-2 m-0 text-sm">{t("tracking.help.hours")}</p>
        </section>
      </div>
    </main>
  );
}
