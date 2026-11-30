/**
 * `/{locale}/plan/cancel`: stop monthly flowers without signing in (spec 049 §2 "Cancelling",
 * §5.3, §8; AC-20; artboards `plan-cancel-desktop` and `-mobile`; TASK-483). The plan reference,
 * the email, an optional reason, a honeypot and one button. Static HTML posting to a server
 * action; complete without JavaScript; `noindex, nofollow`.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { isLocaleCode } from "@/config/locales";
import { routableLocale } from "@/modules/i18n";
import { transactionalMetadata } from "@/modules/seo";
import {
  FIELD,
  FIELD_LABEL,
  INPUT,
  buttonClass,
} from "@/modules/ui/checkout/styles";
import { PAGE_FRAME } from "@/modules/ui/primitives/layout";

import { submitPlanCancel } from "./actions";
import { PLAN_CANCEL_HONEYPOT } from "./public-cancel";

interface CancelParams {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: CancelParams): Promise<Metadata> {
  const locale = routableLocale((await params).locale);
  if (locale === undefined) return {};
  const t = await getTranslations({ locale: locale.code, namespace: "planCancel" });
  return transactionalMetadata("planCancel", t("title"));
}

export default async function PlanCancelRoute({
  params,
}: CancelParams): Promise<ReactElement> {
  const locale = routableLocale((await params).locale)?.code;
  if (locale === undefined || !isLocaleCode(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale });
  return (
    <main className={PAGE_FRAME} data-fo-plan-cancel="form" id="main">
      <div className="grid max-w-[640px] gap-[16px] pt-[32px] pb-[56px] md:pt-[56px]">
        <h1 className="display text-3xl-fluid m-0 leading-[1.12]">
          {t("planCancel.title")}
        </h1>
        <p className="text-ink-2 m-0 max-w-[52ch]">{t("planCancel.intro")}</p>
        <form
          action={submitPlanCancel.bind(null, locale)}
          className="bg-card grid gap-[14px] rounded-(--radius-letter) px-[18px] pt-[22px] pb-[24px] shadow-(--shadow-letter) md:gap-[18px] md:px-[34px] md:pt-[30px] md:pb-[32px]"
        >
          <div className={FIELD}>
            <label className={FIELD_LABEL} htmlFor="plan-reference">
              {t("planCancel.reference")}
            </label>
            <input
              aria-describedby="plan-reference-hint"
              autoCapitalize="characters"
              autoComplete="off"
              className={INPUT}
              id="plan-reference"
              maxLength={16}
              name="reference"
              pattern="\s*[Ff][Pp]-?[0-9A-Fa-f]{4}-?[0-9A-Fa-f]{4}\s*"
              required
              spellCheck={false}
              type="text"
            />
            <p className="text-ink-2 m-0 text-sm" id="plan-reference-hint">
              {t("planCancel.referenceHint")}
            </p>
          </div>
          <div className={FIELD}>
            <label className={FIELD_LABEL} htmlFor="plan-email">
              {t("planCancel.email")}
            </label>
            <input
              autoComplete="email"
              className={INPUT}
              id="plan-email"
              inputMode="email"
              maxLength={254}
              name="email"
              required
              type="email"
            />
          </div>
          <div className={FIELD}>
            <label className={FIELD_LABEL} htmlFor="plan-reason">
              {t("planCancel.reason")}{" "}
              <span className="text-ink-2 font-normal">
                {t("planCancel.optional")}
              </span>
            </label>
            <textarea
              className={INPUT}
              id="plan-reason"
              maxLength={1000}
              name="reason"
              rows={3}
            />
          </div>
          <div aria-hidden="true" className="sr-only">
            <label htmlFor="plan-hp">{t("planCancel.honeypot")}</label>
            <input
              autoComplete="off"
              id="plan-hp"
              name={PLAN_CANCEL_HONEYPOT}
              tabIndex={-1}
              type="text"
            />
          </div>
          <div>
            <button className={buttonClass("primary", "md")} type="submit">
              {t("planCancel.button")}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
