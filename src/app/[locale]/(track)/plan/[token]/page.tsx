/**
 * `/{locale}/plan/{token}`: one monthly-flowers plan for its buyer (spec 049 §2 "What the buyer
 * sees", §5.3; AC-17, AC-18, AC-21; artboards `plan-status-desktop` and `-mobile`; TASK-483).
 *
 * SSR on every request, `noindex, nofollow` by meta and header, `no-store`, no client JS. A bad
 * MAC, a stale version or a link more than 90 days past the plan's end answers 404, as does an
 * unpaid plan that expired (no contract was formed). `?cancel=review` shows what stops and the
 * refund before the one confirm button; `?cancel=done` shows S3's sentence.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { countryConfig, isCountryIso2 } from "@/config/countries";
import { isLocaleCode } from "@/config/locales";
import { SearchParamsSchema } from "@/lib/boundary";
import { listTiers } from "@/modules/catalog";
import { routableLocale } from "@/modules/i18n";
import { tracking } from "@/modules/orders";
import { transactionalMetadata } from "@/modules/seo";
import { planStatusView } from "@/modules/subscriptions";

import { tokenPath } from "../../track/[token]/track-hrefs";

import { confirmPlanCancel } from "./actions";
import { CancelStateSchema, cancelReviewFor, planForToken } from "./plan-status";
import { PlanStatusPage } from "./PlanStatusPage";

export const dynamic = "force-dynamic";

interface PlanParams {
  params: Promise<{ locale: string; token: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({
  params,
}: PlanParams): Promise<Metadata> {
  const { locale: requested } = await params;
  const locale = routableLocale(requested);
  if (locale === undefined) return {};
  const t = await getTranslations({
    locale: locale.code,
    namespace: "planStatus",
  });
  return transactionalMetadata("planStatus", t("metaTitle"));
}

export default async function PlanStatusRoute({
  params,
  searchParams,
}: PlanParams): Promise<ReactElement> {
  const { locale: requested, token } = await params;
  const locale = routableLocale(requested)?.code;
  if (locale === undefined || !isLocaleCode(locale)) notFound();
  setRequestLocale(locale);
  const subscriptionId = await planForToken(token);
  if (subscriptionId === null) notFound();
  const view = await planStatusView(subscriptionId);
  if (view === null || view.status === "expired") notFound();
  const state = CancelStateSchema.catch(undefined).parse(
    SearchParamsSchema.parse(await searchParams)["cancel"],
  );
  const review =
    state === "review" && view.status === "active"
      ? await cancelReviewFor(subscriptionId)
      : null;
  const trackingHrefs = Object.fromEntries(
    await Promise.all(
      view.deliveries.flatMap((delivery) =>
        delivery.orderId === undefined
          ? []
          : [
              tracking
                .linkFor(delivery.orderId, locale)
                .then((href) => [delivery.orderId ?? "", href] as const),
            ],
      ),
    ),
  );
  if (!isCountryIso2(view.countryIso)) notFound();
  const t = await getTranslations({ locale });
  const say = t as unknown as (
    key: string,
    values?: Record<string, string | number>,
  ) => string;
  const tier = (await listTiers(view.sku)).find(
    (candidate) => candidate.tierKey === view.tierKey,
  );
  const size =
    tier === undefined
      ? ""
      : say(tier.labelKey, tier.stems === null ? {} : { count: tier.stems });
  const path = tokenPath(locale, "plan", token);
  return (
    <PlanStatusPage
      cancelAction={confirmPlanCancel.bind(null, locale, token)}
      cancelHref={`${path}?cancel=review`}
      country={say(countryConfig(view.countryIso).nameKey)}
      size={size}
      done={state === "done" && view.status === "cancelled"}
      locale={locale}
      review={review}
      trackingHrefs={trackingHrefs}
      view={view}
    />
  );
}
