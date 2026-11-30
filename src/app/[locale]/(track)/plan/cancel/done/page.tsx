/**
 * `/{locale}/plan/cancel/done`: the cancel page's receipt (spec 049 §2 "Cancelling"; AC-20;
 * TASK-483). The same page for a matching and a non-matching pair, time-stamped at render (UTC),
 * no query string, `no-store`, `noindex, nofollow`; focus lands on the heading.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { isLocaleCode } from "@/config/locales";
import { formatDate, routableLocale } from "@/modules/i18n";
import { transactionalMetadata } from "@/modules/seo";
import { PAGE_FRAME } from "@/modules/ui/primitives/layout";

export const dynamic = "force-dynamic";

interface ReceiptParams {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: ReceiptParams): Promise<Metadata> {
  const locale = routableLocale((await params).locale);
  if (locale === undefined) return {};
  const t = await getTranslations({ locale: locale.code, namespace: "planCancel" });
  return transactionalMetadata("planCancel", t("title"));
}

export default async function PlanCancelReceiptRoute({
  params,
}: ReceiptParams): Promise<ReactElement> {
  const locale = routableLocale((await params).locale)?.code;
  if (locale === undefined || !isLocaleCode(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "planCancel" });
  const now = new Date();
  return (
    <main className={PAGE_FRAME} data-fo-plan-cancel="receipt" id="main">
      <div className="grid max-w-[640px] gap-[16px] pt-[32px] pb-[56px] md:pt-[56px]">
        <h1 className="display text-3xl-fluid m-0 leading-[1.12]" tabIndex={-1}>
          {t("title")}
        </h1>
        <p className="text-ink-2 m-0 max-w-[52ch]" role="status">
          {t("receipt", {
            date: formatDate(now, locale, "longDate", "UTC"),
            time: formatDate(now, locale, "time", "UTC"),
          })}
        </p>
      </div>
    </main>
  );
}
