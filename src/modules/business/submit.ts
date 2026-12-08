/**
 * `submitBusinessEnquiry`: one post of the business page's form, decided (spec 048 §2 "The enquiry
 * form", §5.2 "order of checks", §8 "Logs and PII", §11; AC-8 to AC-12, AC-14, AC-20; TASK-479).
 *
 * The checks, in §5.2's order: the form flag (off → `closed`, nothing written); the body bound
 * (→ `too_large`); the per-instance limiter (→ `limited`); the honeypot (→ `sent`, nothing written
 * or sent); the schema (→ `invalid` with field errors); the link rule (more than two URLs: stored as
 * `spam`, reason `links`, no alert, → `sent`); store; alert; → `sent`. A failed store answers
 * `failed` (the enquiry would be lost, so the visitor is told and given the phone); a failed alert
 * never loses the enquiry: the row is committed, the failure is a Sentry warning with a constant
 * signal and no field value.
 *
 * Nothing here reads a request header: no IP address, no user agent (spec 004 §8's rule). Log
 * lines carry counters, the locale and the volume band, never a field the visitor typed.
 */
import type { RateLimiter } from "@/lib/csp-report";
import type { Logger } from "@/lib/logger";

import { BUSINESS_ENQUIRY } from "@/config/business";

import {
  type BusinessEnquiryInput,
  type BusinessEntries,
  type BusinessErrorCode,
  type BusinessField,
  type BusinessInputContext,
  HONEYPOT_FIELD,
  businessEnquiryInputSchema,
  businessFieldErrors,
  entriesSize,
  keptAnswers,
  urlCount,
} from "./schemas.ts";

/** What is stored: the parsed answers, where they came from and the notice shown. */
export type BusinessEnquiry = Omit<BusinessEnquiryInput, "hp"> & {
  readonly locale: string;
  readonly privacyNoticeVersion: string;
  readonly status: "new" | "spam";
  readonly statusReason: "links" | null;
};

/** Stores one enquiry and answers its id. Throws when it could not. */
export interface BusinessEnquirySink {
  accept(enquiry: BusinessEnquiry): Promise<string>;
}

/** Tells the founder about one stored `new` enquiry. Throws when it could not. */
export interface BusinessEnquiryAlert {
  notify(enquiry: BusinessEnquiry, id: string): Promise<void>;
}

/** The constant signals a failure is reported under (Sentry's `signal` tag). */
export const BUSINESS_SIGNALS = Object.freeze({
  sinkFailed: "business_enquiry_sink_failed",
  alertFailed: "business_enquiry_alert_failed",
} as const);

export interface SubmitBusinessDeps extends BusinessInputContext {
  /** `business.enquiry_form`. */
  readonly formOpen: () => Promise<boolean>;
  readonly limiter: RateLimiter;
  readonly sink: BusinessEnquirySink;
  readonly alert: BusinessEnquiryAlert;
  readonly logger: Pick<Logger, "info" | "warn" | "error">;
  /** `captureWarning`: a constant signal, no field value. */
  readonly report: (signal: string) => void;
  readonly locale: string;
  readonly privacyNoticeVersion: string;
}

export type SubmitBusinessOutcome =
  | { readonly kind: "sent" }
  | { readonly kind: "closed" | "too_large" | "limited" | "failed" }
  | {
      readonly kind: "invalid";
      readonly values: BusinessEntries;
      readonly errors: Partial<Record<BusinessField, BusinessErrorCode>>;
    };

const LOG = "business enquiry";

export async function submitBusinessEnquiry(
  entries: BusinessEntries | null,
  deps: SubmitBusinessDeps,
): Promise<SubmitBusinessOutcome> {
  const log = deps.logger;
  const fields = { locale: deps.locale };

  if (!(await deps.formOpen())) return { kind: "closed" };
  if (
    entries === null ||
    entriesSize(entries) > BUSINESS_ENQUIRY.maxBodyBytes
  ) {
    log.info({ ...fields, business_enquiry_too_large: 1 }, LOG);
    return { kind: "too_large" };
  }
  if (!deps.limiter.allow()) {
    log.warn({ ...fields, business_enquiry_limited: 1 }, LOG);
    return { kind: "limited" };
  }
  const honeypot = entries[HONEYPOT_FIELD];
  if (honeypot !== undefined && honeypot !== "") {
    log.info({ ...fields, business_enquiry_honeypot: 1 }, LOG);
    return { kind: "sent" };
  }

  const parsed = businessEnquiryInputSchema(deps).safeParse(entries);
  if (!parsed.success) {
    log.info({ ...fields, business_enquiry_invalid: 1 }, LOG);
    return {
      kind: "invalid",
      values: keptAnswers(entries),
      errors: businessFieldErrors(parsed.error),
    };
  }

  const answers = parsed.data;
  const spam = urlCount(answers.message) > BUSINESS_ENQUIRY.maxUrls;
  const enquiry: BusinessEnquiry = {
    companyName: answers.companyName,
    contactName: answers.contactName,
    email: answers.email,
    phone: answers.phone,
    companyCountry: answers.companyCountry,
    destinations: answers.destinations,
    volumeBand: answers.volumeBand,
    needs: answers.needs,
    firstDate: answers.firstDate,
    message: answers.message,
    locale: deps.locale,
    privacyNoticeVersion: deps.privacyNoticeVersion,
    status: spam ? "spam" : "new",
    statusReason: spam ? "links" : null,
  };
  const counted = { ...fields, volume_band: enquiry.volumeBand };

  let id: string;
  try {
    id = await deps.sink.accept(enquiry);
  } catch {
    log.error({ ...counted, business_enquiry_sink_failed: 1 }, LOG);
    deps.report(BUSINESS_SIGNALS.sinkFailed);
    return { kind: "failed" };
  }
  if (spam) {
    log.info({ ...counted, business_enquiry_spam: 1 }, LOG);
    return { kind: "sent" };
  }
  log.info({ ...counted, business_enquiry_received: 1 }, LOG);

  try {
    await deps.alert.notify(enquiry, id);
  } catch {
    log.warn({ ...counted, business_enquiry_alert_failed: 1 }, LOG);
    deps.report(BUSINESS_SIGNALS.alertFailed);
  }
  return { kind: "sent" };
}
