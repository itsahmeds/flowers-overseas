/**
 * @purpose The business page's route, one file per locale segment (`corporate-flowers`, …)
 * @spec 048
 *
 * Spec 048 §2 (TASK-480) served the business page from the `[segment]` route, beside the
 * destinations hub, the occasions index and the info pages. A route's client modules are in the
 * script set of every page it serves, so the enquiry form's chunk was charged to all of them
 * (2 751 B of Lighthouse script transfer on the hub; TASK-566). The page now has a route file of
 * its own per locale segment, the sent page's pattern (`src/modules/business/ui/sent-route.tsx`),
 * and answers 404 for any locale whose path this is not. `[segment]` no longer lists the business
 * segment in its static params.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { BusinessPage, businessFormOpen } from "@/modules/business";
import { infoPageAlternatePaths } from "@/modules/content";
import { LanguageAlternates, routableLocaleCodes } from "@/modules/i18n";
import {
  type BreadcrumbLabel,
  JsonLd,
  deploymentDescriptor,
  infoPageJsonLd,
} from "@/modules/seo";

import { submitBusinessEnquiryAction } from "./business-actions";
import { ownsBusinessPath } from "./business-path";
import { infoPageRouteMetadata } from "./info-page-route";
import { localeStaticParams } from "./locale-static-params";

interface LocaleParams {
  readonly params: Promise<{ locale: string }>;
}

export interface BusinessRoute {
  readonly generateStaticParams: () => { locale: string }[];
  readonly generateMetadata: (props: LocaleParams) => Promise<Metadata>;
  readonly Page: (props: LocaleParams) => Promise<ReactElement>;
}

export function businessRoute(segment: string): BusinessRoute {
  const owns = (locale: string): boolean => ownsBusinessPath(locale, segment);
  return {
    generateStaticParams: () =>
      localeStaticParams(
        routableLocaleCodes()
          .filter(owns)
          .map((locale) => ({ locale })),
      ),
    async generateMetadata({ params }) {
      const { locale } = await params;
      if (!owns(locale)) notFound();
      return infoPageRouteMetadata("business", locale);
    },
    async Page({ params }) {
      const { locale } = await params;
      if (!owns(locale)) notFound();
      setRequestLocale(locale);
      const t = await getTranslations({ locale });
      const labels: BreadcrumbLabel = (key, values) =>
        (t as unknown as BreadcrumbLabel)(key, values);
      return (
        <>
          <BusinessPage
            locale={locale}
            formOpen={await businessFormOpen()}
            action={submitBusinessEnquiryAction}
            now={new Date()}
          />
          <LanguageAlternates paths={infoPageAlternatePaths("business")} />
          <JsonLd
            nodes={infoPageJsonLd(
              "business",
              locale,
              deploymentDescriptor(process.env),
              labels,
            )}
          />
        </>
      );
    },
  };
}
