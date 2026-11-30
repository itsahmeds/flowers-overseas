/**
 * The monthly-flowers plan emails (spec 049 §2 "What the buyer sees", §7 `emails.plan.*`; AC-23;
 * artboards `email-plan-desktop` and `-mobile`; TASK-483).
 *
 * The plan link (`plan_link`), spec 018's lookup answer for a plan reference: one heading, one
 * sentence naming the reference, the button to the signed plan link, the link as plain text and
 * the note for someone who did not ask.
 *
 * S3 `plan_cancelled`: the cancellation confirmed on a durable medium (BGB §312k, CRD Art. 11a)
 * with the amount refunded and the deliveries that stop, and the plan link. In the buyer frame,
 * whose footer names the plan reference. It carries no personal data beyond the `To:` address: no
 * name, no recipient, no city. The only plan email that speaks of a refund (founder 2026-10-14).
 */
import type { LocaleCode } from "@/config/locales";

import { buyerFooterText, buyerFrame, emailTranslator } from "./copy";
import {
  button,
  emailDocument,
  heading,
  note,
  paragraph,
  pasteBlock,
} from "./layout";

export interface PlanCancelledEmailInput {
  readonly locale: LocaleCode;
  /** `FP-XXXX-XXXX`. */
  readonly reference: string;
  /** The refunded total, formatted. */
  readonly refunded: string;
  /** The cancelled deliveries' dates, formatted and joined. */
  readonly cancelledDates: string;
  /** The absolute `/{locale}/plan/{token}` link. */
  readonly link: string;
}

export interface RenderedPlanEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

/** S3: subject, HTML part in the buyer frame, plain text. */
export function renderPlanCancelledEmail(
  input: PlanCancelledEmailInput,
): RenderedPlanEmail {
  const t = emailTranslator(input.locale);
  const subject = t("emails.plan.cancelled.subject", {
    reference: input.reference,
  });
  const title = t("emails.plan.cancelled.heading");
  const body = t("emails.plan.cancelled.body", { amount: input.refunded });
  const dates =
    input.cancelledDates === ""
      ? null
      : t("emails.plan.cancelled.dates", { dates: input.cancelledDates });
  const action = t("emails.plan.seePlan");
  const html = emailDocument({
    locale: input.locale,
    subject,
    preheader: body,
    frame: buyerFrame(t, input.reference),
    blocks: [
      heading(title),
      paragraph("body", body),
      ...(dates === null ? [] : [paragraph("body", dates)]),
      button(action, input.link),
    ],
  });
  const textPart = [
    title,
    body,
    ...(dates === null ? [] : [dates]),
    `${action}:\n${input.link}`,
    buyerFooterText(t, input.reference),
  ].join("\n\n");
  return { subject, html, text: `${textPart}\n` };
}

export interface PlanLinkEmailInput {
  readonly locale: LocaleCode;
  readonly reference: string;
  readonly link: string;
}

/** The plan link: subject, HTML part in the buyer frame, plain text. */
export function renderPlanLinkEmail(
  input: PlanLinkEmailInput,
): RenderedPlanEmail {
  const t = emailTranslator(input.locale);
  const subject = t("emails.plan.link.subject", { reference: input.reference });
  const title = t("emails.plan.link.heading");
  const body = t("emails.plan.link.body", { reference: input.reference });
  const action = t("emails.plan.seePlan");
  const paste = t("emails.account.trackingLink.paste");
  const ignore = t("emails.account.trackingLink.ignore");
  const html = emailDocument({
    locale: input.locale,
    subject,
    preheader: body,
    frame: buyerFrame(t, input.reference),
    blocks: [
      heading(title),
      paragraph("body", body),
      button(action, input.link),
      note(paste),
      pasteBlock(input.link),
      note(ignore),
    ],
  });
  const textPart = [
    title,
    body,
    `${action}:\n${input.link}`,
    ignore,
    buyerFooterText(t, input.reference),
  ].join("\n\n");
  return { subject, html, text: `${textPart}\n` };
}
