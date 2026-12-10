/**
 * `/{locale}/{countrySlug}/{plan}`: monthly flowers to one destination (spec 049 §2, §5.3, §6;
 * AC-1, AC-2, AC-4; artboards `plan-page-desktop` and `plan-page-mobile`; TASK-482).
 *
 * The product page's template: the plan product's photograph beside the buy column (eyebrow, H1,
 * lead, size, length, first date, the price line, Continue, every delivery date), then where it
 * is going. Every string is a message key; every amount is `formatMoney()` of a `PlanPrice` value;
 * every date is `formatDate()` with weekday and month name. A destination that does not take
 * plans yet (`preview`) renders the page without Continue ("open soon").
 */
import { useTranslations } from "next-intl";
import type { ReactElement, ReactNode } from "react";

import type { PlanLength } from "@/config/plans";
import { type PlanPageView, priceCell } from "@/modules/catalog";
import { formatDate, formatMoney } from "@/modules/i18n";

import { PAGE_FRAME } from "../primitives/layout.tsx";
import { Display, Eyebrow } from "../primitives/typography.tsx";

import { Gallery } from "./Gallery.tsx";
import { type PlanBuyCell, PlanBuyForm } from "./PlanBuyForm.tsx";
import { tierLabel } from "./TierSelector.tsx";

export interface PlanPageProps {
  readonly view: PlanPageView;
  /** Spec 010's start route. */
  readonly action: string;
  readonly breadcrumb: ReactNode;
  readonly changeDestinationHref: string;
}

/** Midday UTC on a calendar date: formatted in UTC it is that date everywhere. */
function instantOf(date: string): Date {
  return new Date(`${date}T12:00:00Z`);
}

export function PlanPage({
  view,
  action,
  breadcrumb,
  changeDestinationHref,
}: PlanPageProps): ReactElement {
  const t = useTranslations();
  const { model, product, locale } = view;
  const country = t(product.country.nameKey as Parameters<typeof t>[0]);
  const inCountry = t(product.country.inKey as Parameters<typeof t>[0]);
  const money = (amountMinor: number): string =>
    formatMoney({ amountMinor, currency: model.currency }, locale);
  const day = (date: string, style: "weekdayDayMonth" | "deliveryDate") =>
    formatDate(instantOf(date), locale, style, "UTC");
  const tiers = product.tiers.filter((tier) =>
    model.tiers.some((plan) => plan.tierKey === tier.tierKey),
  );

  const cells: Record<string, PlanBuyCell> = {};
  for (const cell of model.prices) {
    cells[`${cell.tierKey}:${String(cell.deliveries)}`] = {
      totalMinor: cell.totalMinor,
      total: money(cell.totalMinor),
      line: t("plan.price.line", {
        total: money(cell.totalMinor),
        n: cell.deliveries,
        perDelivery: money(cell.perDeliveryMinor),
      }),
      button: t("plan.continue", { amount: money(cell.totalMinor) }),
    };
  }
  const schedules: Record<string, { heading: string; dates: string[] }> = {};
  for (const cell of model.schedules) {
    schedules[`${cell.firstDate}:${String(cell.deliveries)}`] = {
      heading: t("plan.schedule.heading", { n: cell.deliveries }),
      dates: cell.dates.map((date) => day(date, "weekdayDayMonth")),
    };
  }
  const reason = (key: string | undefined): string | undefined =>
    key === undefined
      ? undefined
      : t(key as Parameters<typeof t>[0], { inCountry, time: "", city: "" });
  const live = product.delivery.state === "live";
  const eachOf = (tierKey: string, deliveries: PlanLength): string => {
    const cell = priceCell(model, tierKey, deliveries);
    return cell === undefined ? "" : money(cell.perDeliveryMinor);
  };

  return (
    <main className={PAGE_FRAME} data-fo-plan={view.countryIso} id="main">
      <div className="grid gap-y-[24px] lg:grid-cols-12 lg:gap-x-[clamp(24px,2.22vw,32px)]">
        <div className="lg:col-span-full">{breadcrumb}</div>
        <div className="max-md:-mx-(--gutter-s) lg:col-[1/8] lg:self-start">
          <Gallery
            gallery={product.gallery}
            locale={locale}
            priority
            productName={product.product.name}
          />
        </div>
        <section
          aria-labelledby="plan-h1"
          className="grid content-start gap-[18px] lg:sticky lg:top-[106px] lg:col-[9/13] lg:self-start"
        >
          <Eyebrow className="m-0">{t("plan.eyebrow", { country })}</Eyebrow>
          <Display as="h1" className="m-0" id="plan-h1">
            {t("plan.h1", { country })}
          </Display>
          <p className="text-ink-muted m-0">{t("plan.lead")}</p>
          <PlanBuyForm
            action={action}
            cells={cells}
            {...(live ? {} : { closedNotice: t("plan.openSoon", { country }) })}
            firstDates={model.firstDates.map((date) => ({
              date: date.date,
              weekday: day(date.date, "deliveryDate").split(" ")[0] ?? "",
              day: String(Number(date.date.slice(8))),
              label: day(date.date, "weekdayDayMonth"),
              selectable: date.selectable,
              ...(date.reasonKey === undefined
                ? {}
                : { reason: reason(date.reasonKey) ?? "" }),
            }))}
            hidden={{
              locale,
              countryIso: view.countryIso,
              sku: product.product.sku,
              kind: "subscription",
              expectedCurrency: model.currency,
            }}
            included={t("plan.price.included")}
            legends={{
              size: t("product.tier.legend"),
              length: t("plan.length.legend"),
              firstDate: t("plan.firstDate.legend"),
            }}
            lengths={model.lengths.map((deliveries) => ({
              deliveries,
              label: t("plan.length.option", { n: deliveries }),
            }))}
            schedules={schedules}
            selection={model.selection}
            tiers={tiers.map((tier) => ({
              tierKey: tier.tierKey,
              label: tierLabel(t, tier),
              each: eachOf(tier.tierKey, model.selection.deliveries),
            }))}
          />
          <p className="text-ink-muted border-rule m-0 border-t pt-[16px] text-sm">
            {t("product.destination.label")}{" "}
            <b className="text-ink">{country}</b>
            {" · "}
            <a
              className="text-link hover:text-link-strong font-bold underline underline-offset-4"
              href={changeDestinationHref}
            >
              {t("product.destination.change")}
            </a>
          </p>
        </section>
      </div>
    </main>
  );
}
