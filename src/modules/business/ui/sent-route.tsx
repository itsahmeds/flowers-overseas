/**
 * The sent page's route logic (spec 048 §2, §5.4, §6; AC-6, AC-8; TASK-480), shared by its three
 * route files (`corporate-flowers/sent`, `blumen-fuer-firmen/gesendet`, `kwiaty-dla-firm/wyslano`),
 * spec 011's pattern (`src/modules/partners/ui/apply/route.tsx` says why a leaf like this has route
 * files of its own). The registry still owns every slug: a route answers 404 for any locale whose
 * path is not its own, or where the business page does not exist.
 *
 * SSG, `noindex,nofollow`, no canonical, no hreflang, no JSON-LD, never in a sitemap and linked
 * from nowhere: the form's 303 is the only way in.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { infoPageExists, infoPagePath } from "@/modules/content";
import { routableLocaleCodes } from "@/modules/i18n";
import { TRANSACTIONAL_ROBOTS_META } from "@/modules/seo";

import { BusinessSentPage } from "./BusinessSentPage.tsx";

interface LocaleParams {
  readonly params: Promise<{ locale: string }>;
}

export interface BusinessSentRoute {
  readonly generateStaticParams: () => { locale: string }[];
  readonly generateMetadata: (props: LocaleParams) => Promise<Metadata>;
  readonly Page: (props: LocaleParams) => Promise<ReactElement>;
}

/** `segments` is the folder path below `/{locale}` the route file sits at. */
export function businessSentRoute(
  segments: readonly string[],
): BusinessSentRoute {
  const owns = (locale: string): boolean =>
    infoPageExists("business-sent", locale) &&
    infoPagePath("business-sent", locale) ===
      `/${[locale, ...segments].join("/")}`;
  return {
    generateStaticParams: () =>
      routableLocaleCodes()
        .filter(owns)
        .map((locale) => ({ locale })),
    async generateMetadata({ params }) {
      const { locale } = await params;
      if (!owns(locale)) notFound();
      const t = await getTranslations({ locale });
      return {
        title: t("business.sent.h1"),
        robots: TRANSACTIONAL_ROBOTS_META,
      };
    },
    async Page({ params }) {
      const { locale } = await params;
      if (!owns(locale)) notFound();
      setRequestLocale(locale);
      return <BusinessSentPage locale={locale} />;
    },
  };
}
