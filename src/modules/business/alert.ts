/**
 * The founder alert (spec 048 §2 "The founder alert", §5.2, §13 Q3, Q7; AC-12; TASK-479).
 *
 * One email per stored `new` enquiry, through spec 012's one `Mailer`, tag
 * `business_enquiry_alert`, to `BUSINESS_ENQUIRIES_NOTIFY_EMAIL`, in English (the founder's
 * language): every field, as a table, and the link to the enquiry's admin page. The subject names
 * the company (the founder's own inbox); the contact's name, email and phone are in the body only.
 * Every value is HTML-escaped. No email goes to the enquirer (§13 Q3).
 *
 * The florist application alert's rule for the address: unset in `production`, the alert fails
 * (a Sentry warning, the enquiry stored); unset elsewhere, nothing is sent; malformed, it fails.
 */
import { createTranslator } from "next-intl";

import catalogue from "../../../messages/admin/en.json" with { type: "json" };

import { TRADING_NAME } from "@/config/company.data";
import { type EnvSource, appEnvironment } from "@/lib/env.schema";
import { businessEnquiriesNotifyEmail } from "@/lib/env.florists";
import { formatRegionName } from "@/modules/i18n";
import { type Mailer, getMailer } from "@/modules/notifications";

import type { BusinessEnquiry, BusinessEnquiryAlert } from "./submit.ts";

/** The founder's language. The alert's words are in the admin catalogue: only the founder reads them. */
const ALERT_LOCALE = "en";

const t = createTranslator({ locale: ALERT_LOCALE, messages: catalogue });

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function country(code: string): string {
  return /^[A-Z]{2}$/u.test(code) ? formatRegionName(code, ALERT_LOCALE) : code;
}

/** The admin detail page of one enquiry, on the deployment's own origin. */
export function enquiryAdminUrl(siteUrl: string, id: string): string {
  return `${siteUrl.replace(/\/+$/u, "")}/admin/business-enquiries/${id}`;
}

/** Subject, plain text and HTML of one alert. */
export function renderBusinessEnquiryAlert(
  enquiry: BusinessEnquiry,
  adminUrl: string,
): { subject: string; text: string; html: string } {
  const none = t("admin.business.alert.none");
  const rows: readonly (readonly [string, string])[] = [
    [t("admin.business.alert.field.company"), enquiry.companyName],
    [t("admin.business.alert.field.contact"), enquiry.contactName],
    [t("admin.business.alert.field.email"), enquiry.email],
    [t("admin.business.alert.field.phone"), enquiry.phone ?? none],
    [
      t("admin.business.alert.field.companyCountry"),
      country(enquiry.companyCountry),
    ],
    [
      t("admin.business.alert.field.destinations"),
      enquiry.destinations.map(country).join(", "),
    ],
    [t("admin.business.alert.field.volume"), enquiry.volumeBand],
    [
      t("admin.business.alert.field.needs"),
      enquiry.needs.length > 0 ? enquiry.needs.join(", ") : none,
    ],
    [t("admin.business.alert.field.firstDate"), enquiry.firstDate ?? none],
    [t("admin.business.alert.field.message"), enquiry.message ?? none],
    [t("admin.business.alert.field.locale"), enquiry.locale],
    [t("admin.business.alert.field.notice"), enquiry.privacyNoticeVersion],
  ];
  const subject = t("admin.business.alert.subject", {
    company: enquiry.companyName,
  });
  const intro = t("admin.business.alert.intro");
  const open = t("admin.business.alert.open");
  const text = [
    TRADING_NAME,
    "",
    intro,
    "",
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    `${open}: ${adminUrl}`,
    "",
  ].join("\n");
  const html = [
    `<!doctype html><html lang="${ALERT_LOCALE}"><body>`,
    `<p><strong>${escapeHtml(TRADING_NAME)}</strong></p>`,
    `<p>${escapeHtml(intro)}</p>`,
    "<table>",
    ...rows.map(
      ([label, value]) =>
        `<tr><th align="left" valign="top">${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`,
    ),
    "</table>",
    `<p><a href="${escapeHtml(adminUrl)}">${escapeHtml(open)}</a></p>`,
    "</body></html>",
  ].join("");
  return { subject, text, html };
}

/** The alert that emails `to` through `mailer`, linking to the admin page on `siteUrl`. */
export function mailerBusinessEnquiryAlert(options: {
  readonly to: string;
  readonly siteUrl: string;
  readonly mailer: () => Mailer;
}): BusinessEnquiryAlert {
  return {
    async notify(enquiry, id) {
      await options.mailer().send({
        tag: "business_enquiry_alert",
        to: options.to,
        ...renderBusinessEnquiryAlert(
          enquiry,
          enquiryAdminUrl(options.siteUrl, id),
        ),
      });
    },
  };
}

const failingAlert: BusinessEnquiryAlert = Object.freeze({
  notify: () =>
    Promise.reject(new Error("BUSINESS_ENQUIRIES_NOTIFY_EMAIL is not usable")),
});

const silentAlert: BusinessEnquiryAlert = Object.freeze({
  notify: () => Promise.resolve(),
});

/** The environment's alert: the address's, a failing one, or none outside production. */
export function businessEnquiryAlertFor(
  source: EnvSource,
  mailer: () => Mailer = getMailer,
): BusinessEnquiryAlert {
  let to: string | undefined;
  try {
    to = businessEnquiriesNotifyEmail(source);
  } catch {
    return failingAlert;
  }
  if (to !== undefined) {
    return mailerBusinessEnquiryAlert({
      to,
      siteUrl: source["NEXT_PUBLIC_SITE_URL"] ?? "",
      mailer,
    });
  }
  let environment: string;
  try {
    environment = appEnvironment(source);
  } catch {
    environment = "production";
  }
  return environment === "production" ? failingAlert : silentAlert;
}
