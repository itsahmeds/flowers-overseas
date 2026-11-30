/**
 * `/{locale}/plan/cancel/limited`: too many submissions for one address in an hour (spec 049 §2
 * "Cancelling", spec 048 §2's limiter; AC-20; TASK-483). Says so and gives the phone.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { COMPANY, whatsappHref } from "@/config/company";
import { isLocaleCode } from "@/config/locales";
import { routableLocale } from "@/modules/i18n";
import { transactionalMetadata } from "@/modules/seo";
import { PAGE_FRAME } from "@/modules/ui/primitives/layout";

interface LimitedParams {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: LimitedParams): Promise<Metadata> {
  const locale = routableLocale((await params).locale);
  if (locale === undefined) return {};
  const t = await getTranslations({ locale: locale.code, namespace: "planCancel" });
  return transactionalMetadata("planCancel", t("title"));
}

export default async function PlanCancelLimitedRoute({
  params,
}: LimitedParams): Promise<ReactElement> {
  const locale = routableLocale((await params).locale)?.code;
  if (locale === undefined || !isLocaleCode(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "planCancel" });
  return (
    <main className={PAGE_FRAME} data-fo-plan-cancel="limited" id="main">
      <div className="grid max-w-[640px] gap-[16px] pt-[32px] pb-[56px] md:pt-[56px]">
        <h1 className="display text-3xl-fluid m-0 leading-[1.12]">{t("title")}</h1>
        <p className="text-ink-2 m-0 max-w-[52ch]" role="alert">
          {t("limited")}{" "}
          <a
            className="text-link font-bold underline underline-offset-4"
            href={whatsappHref(COMPANY.contact)}
          >
            {COMPANY.contact.phoneDisplay}
          </a>
        </p>
      </div>
    </main>
  );
}
