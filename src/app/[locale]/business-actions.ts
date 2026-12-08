/**
 * The business form's server action (spec 048 §2 "The enquiry form", §5.2; AC-8 to AC-12, AC-14;
 * TASK-480).
 *
 * Thin, as `plan/01` §5 asks of `app/`: the business page binds the page's locale
 * (`submitBusinessEnquiryAction.bind(null, locale)`) and hands it to the form island's
 * `useActionState`, which works with JavaScript off. Everything that decides is
 * `submitBusinessEnquiry` (`src/modules/business/submit.ts`); this file wires the seams into it
 * and turns `sent` into the redirect, a `303` to the sent page with no query string. Next's server
 * actions keep their own `Origin` check. Nothing here reads a request header.
 *
 * @purpose The business form's server action: one row, one founder alert, a 303 to the sent page
 * @spec 048
 */
"use server";

import { redirect } from "next/navigation";

import { BUSINESS_ENQUIRY } from "@/config/business";
import { activeCountries } from "@/config/countries";
import { BoundLocaleSchema, FormAttemptSchema } from "@/lib/boundary";
import { createRateLimiter } from "@/lib/csp-report";
import { logger } from "@/lib/logger";
import { captureWarning } from "@/lib/sentry";
import {
  type BusinessFormState,
  businessEnquiryAlertFor,
  businessEntries,
  businessFormOpen,
  businessNoticeVersion,
  companyCountryCodes,
  dbBusinessEnquirySink,
  INITIAL_BUSINESS_STATE,
  keptAnswers,
  refusedState,
  submitBusinessEnquiry,
} from "@/modules/business";
import { infoPageExists, infoPagePath } from "@/modules/content";
import { routableLocale } from "@/modules/i18n";

/** One window per running instance: global on Railway's single replica (ADR-0018). */
const limiter = createRateLimiter(
  BUSINESS_ENQUIRY.rateLimit,
  BUSINESS_ENQUIRY.rateWindowMs,
);

export async function submitBusinessEnquiryAction(
  boundLocale: string,
  previous: BusinessFormState,
  form: FormData,
): Promise<BusinessFormState> {
  const locale = BoundLocaleSchema.parse(boundLocale);
  const prior: BusinessFormState = {
    ...INITIAL_BUSINESS_STATE,
    attempt: FormAttemptSchema.parse(previous),
  };
  if (
    routableLocale(locale) === undefined ||
    !infoPageExists("business", locale)
  ) {
    return prior;
  }
  const entries = businessEntries(form);
  const outcome = await submitBusinessEnquiry(entries, {
    formOpen: () => businessFormOpen(),
    limiter,
    sink: dbBusinessEnquirySink(),
    alert: businessEnquiryAlertFor(process.env),
    logger,
    report: (signal) => {
      captureWarning(signal);
    },
    locale,
    privacyNoticeVersion: businessNoticeVersion(locale),
    destinations: activeCountries().map((country) => country.iso2),
    companyCountries: companyCountryCodes(),
    now: new Date(),
  });
  if (outcome.kind === "sent") redirect(infoPagePath("business-sent", locale));
  return refusedState(prior, outcome, keptAnswers(entries ?? {}));
}
