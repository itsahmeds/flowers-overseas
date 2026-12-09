/**
 * Spec 049's plan page, head and body, once, for the depth-3 route (§5.3, §5.4, §6; AC-1, AC-3;
 * TASK-482).
 *
 * The `subscriptions.open` flag decides 200 or 404 at render (`planOpen()`, unreadable counts as
 * off), so a build with no database prebuilds a 404 and a flip, which purges `catalog:{iso}`,
 * brings the page back within the purge. Indexable only with the destination `live`, the flag on
 * and the locale's plan prose reviewed (`pageIndexability()` with page type `plan`); no plan prose
 * is authored yet, so every plan page is `noindex,follow` and carries no `Offer`.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { CHECKOUT_START_PATH } from "@/config/checkout-entry";
import { PLAN_PRODUCT_SKU } from "@/config/plans";
import {
  type ListingCrumb,
  ListingBreadcrumb,
  type LocalePathResolution,
  type PlanPageView,
  localeChildParams,
  planPageView,
  planAlternatePaths,
  productChooserHref,
  resolveLocalePath,
} from "@/modules/catalog";
// By path, not through the index: see the note where the index leaves it out (TASK-429).
import { PlanPage } from "@/modules/ui/product/PlanPage";
import { LanguageAlternates } from "@/modules/i18n";
import {
  canonicalFor,
  deploymentDescriptor,
  pageIndexability,
  pageMetadata,
} from "@/modules/seo";
import { planOpen } from "@/lib/plan-open";

import { planChildOf } from "./plan-path";

export type PlanMatch = Extract<LocalePathResolution, { kind: "plan" }>;

/** The view, or the 404 a closed destination answers. */
async function openPlanView(match: PlanMatch): Promise<PlanPageView> {
  if (!(await planOpen(match.iso2))) notFound();
  const view = await planPageView(match.locale, match.iso2, new Date());
  if (view === undefined) notFound();
  return view;
}

export async function planRouteMetadata(match: PlanMatch): Promise<Metadata> {
  const view = await openPlanView(match);
  const deployment = deploymentDescriptor(process.env);
  const t = await getTranslations({ locale: match.locale });
  const country = t(view.product.country.nameKey as Parameters<typeof t>[0]);
  const verdict = pageIndexability(
    {
      pageType: "plan",
      locale: match.locale,
      exists: true,
      // No `content/pages/{locale}/plan.md` is authored yet (spec 049 §6).
      reviewed: false,
      operational: view.product.delivery.state === "live",
    },
    deployment,
  );
  return pageMetadata({
    title: t("plan.seoTitle", { country }),
    description: t("plan.lead"),
    directive: verdict.directive,
    canonical: canonicalFor(match.locale, view.path, {
      baseUrl: deployment.siteUrl,
    }),
  });
}

/** The trail: the product page's, its last crumb replaced by "Monthly flowers". */
function planCrumbs(view: PlanPageView): readonly ListingCrumb[] {
  return [
    ...view.product.breadcrumb.slice(0, -1),
    { labelKey: "plan.breadcrumb", current: true },
  ];
}

export async function PlanRoute({
  match,
}: {
  readonly match: PlanMatch;
}): Promise<ReactElement> {
  const view = await openPlanView(match);
  setRequestLocale(match.locale);
  return (
    <>
      <PlanPage
        action={CHECKOUT_START_PATH}
        breadcrumb={<ListingBreadcrumb crumbs={planCrumbs(view)} />}
        changeDestinationHref={productChooserHref(
          match.locale,
          PLAN_PRODUCT_SKU,
          match.iso2,
        )}
        view={view}
      />
      <LanguageAlternates paths={await planAlternatePaths(match.iso2)} />
    </>
  );
}

interface PlanParams {
  readonly params: Promise<{ locale: string; segment: string }>;
}

export interface PlanSegmentRoute {
  readonly generateStaticParams: () => Promise<
    { locale: string; segment: string }[]
  >;
  readonly generateMetadata: (props: PlanParams) => Promise<Metadata>;
  readonly Page: (props: PlanParams) => Promise<ReactElement>;
}

/**
 * The plan page on a route of its own, one folder per locale's plan segment under `[segment]`
 * (TASK-566). Served by `[segment]/[child]` until then, which put the buy form's chunk in the
 * script set of every corridor and country page that route serves. 404 for any path whose
 * resolver answer is not a plan page.
 */
export function planSegmentRoute(child: string): PlanSegmentRoute {
  const matchOf = async (params: PlanParams["params"]): Promise<PlanMatch> => {
    const { locale, segment } = await params;
    const match = await resolveLocalePath(locale, [segment, child]);
    if (match.kind !== "plan") notFound();
    return match;
  };
  return {
    async generateStaticParams() {
      return (await localeChildParams())
        .filter(
          (param) =>
            param.child === child && planChildOf(param.locale) === child,
        )
        .map(({ locale, segment }) => ({ locale, segment }));
    },
    async generateMetadata({ params }) {
      return planRouteMetadata(await matchOf(params));
    },
    async Page({ params }) {
      return <PlanRoute match={await matchOf(params)} />;
    },
  };
}
