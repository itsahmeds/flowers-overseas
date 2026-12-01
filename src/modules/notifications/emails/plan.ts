/**
 * The monthly-flowers plan emails (spec 049 §2 "What the buyer sees", §7 `emails.plan.*`; AC-23;
 * artboards `email-plan-desktop` and `-mobile`; TASK-483).
 *
 * The plan link (`plan_link`), spec 018's lookup answer for a plan reference: one heading, one
 * sentence naming the reference, the button to the signed plan link, the link as plain text and
 * the note for someone who did not ask.
 *
 * S1 `plan-confirmed`: the plan confirmed on a durable medium (CRD Art. 8(7)): the thanks, the city
 * and the first date, every delivery date, what was paid with the per-delivery price, the plan's
 * terms (duration and no renewal, the cancel page) and the terms PDF attached. No refund wording
 * (AC-23): the plan's cancellation sentence speaks of refunds, so it travels in the PDF only. S2 `plan-delivery-moved`: one delivery's new date, with the public
 * holiday that moved it when there is one. Neither names a florist, an offer or an acceptance.
 *
 * S3 `plan_cancelled`: the cancellation confirmed on a durable medium (BGB §312k, CRD Art. 11a)
 * with the amount refunded and the deliveries that stop, and the plan link. In the buyer frame,
 * whose footer names the plan reference. It carries no personal data beyond the `To:` address: no
 * name, no recipient, no city. The only plan email that speaks of a refund (founder 2026-10-14).
 */
import type { LocaleCode } from "@/config/locales";

import { sentence } from "./buyer";
import { buyerFooterText, buyerFrame, emailTranslator } from "./copy";
import {
  type AttachmentRow,
  amountBox,
  button,
  displayAmount,
  emailDocument,
  facts,
  heading,
  hero,
  note,
  paragraph,
  pasteBlock,
  termsBlock,
  textLink,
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

export interface PlanConfirmedEmailInput {
  readonly locale: LocaleCode;
  readonly reference: string;
  /** `firstNameOf(buyer name)`. */
  readonly firstName: string;
  /** The destination city as the buyer typed it. */
  readonly city: string;
  /** Every delivery date, formatted, in order. */
  readonly dates: readonly string[];
  /** The total paid and one delivery's share, formatted. */
  readonly total: string;
  readonly perDelivery: string;
  /** The attached files' names (the terms PDF), shown in the terms block. */
  readonly attachments: readonly string[];
  /** The absolute plan link and the absolute cancel page link. */
  readonly link: string;
  readonly cancelUrl: string;
}

/** S1: subject, HTML part in the buyer frame, plain text. */
export function renderPlanConfirmedEmail(
  input: PlanConfirmedEmailInput,
): RenderedPlanEmail {
  const t = emailTranslator(input.locale);
  const n = input.dates.length;
  const [firstDate = ""] = input.dates;
  const subject = t("emails.plan.confirmed.subject", {
    reference: input.reference,
  });
  const title = t("emails.plan.confirmed.hero", {
    firstName: input.firstName,
  });
  const lede = t("emails.plan.confirmed.lede", {
    city: input.city,
    date: firstDate,
  });
  const datesHeading = t("emails.plan.confirmed.datesHeading", { n });
  const rows = input.dates.map((date, index) => ({
    label: t("emails.plan.confirmed.delivery", { k: index + 1 }),
    value: date,
  }));
  const paidNote = t("emails.plan.confirmed.paidNote", {
    n,
    perDelivery: input.perDelivery,
  });
  const action = t("emails.plan.seePlan");
  const termsHeading = t("emails.plan.confirmed.termsHeading");
  // The terms block names the duration and how to cancel; the refund rules travel in the terms
  // PDF, because AC-23 keeps every refund word out of S1 (founder rule, 2026-10-14).
  const duration = t("checkout.legal.plan.duration", { n });
  const cancelLabel = t("checkout.legal.plan.cancelLink");
  const attached =
    input.attachments.length === 0
      ? null
      : t("emails.plan.confirmed.termsAttached");
  const pdf = t("emails.buyer.label.pdf");
  const files: AttachmentRow[] = input.attachments.map((filename) => ({
    filename,
    kind: pdf,
  }));
  const html = emailDocument({
    locale: input.locale,
    subject,
    preheader: lede,
    frame: buyerFrame(t, input.reference),
    blocks: [
      hero(title, lede),
      heading(datesHeading),
      facts(rows),
      amountBox({
        label: sentence(
          t,
          "emails.plan.confirmed.paid",
          {},
          { amount: displayAmount(input.total) },
        ),
        amount: null,
        note: paidNote,
      }),
      button(action, input.link),
      termsBlock({
        heading: termsHeading,
        lines: [duration, ...(attached === null ? [] : [attached])],
        attachments: files,
      }),
      textLink(cancelLabel, input.cancelUrl, 12),
    ],
  });
  const textPart = [
    `${title}\n${lede}`,
    [datesHeading, ...rows.map((row) => `${row.label}: ${row.value}`)].join(
      "\n",
    ),
    `${t("emails.plan.confirmed.paid", { amount: input.total })} (${paidNote})`,
    `${action}:\n${input.link}`,
    [
      termsHeading,
      duration,
      `${cancelLabel}:\n${input.cancelUrl}`,
      ...(attached === null ? [] : [attached]),
    ].join("\n"),
    buyerFooterText(t, input.reference),
  ].join("\n\n");
  return { subject, html, text: `${textPart}\n` };
}

export interface PlanMovedEmailInput {
  readonly locale: LocaleCode;
  readonly reference: string;
  /** The month the delivery was planned in, formatted ("March"). */
  readonly month: string;
  /** The date planned and the new date, formatted. */
  readonly fromDate: string;
  readonly toDate: string;
  /** `system`: the planned day stopped being a delivery day; `agreed`: moved on request. */
  readonly cause: "system" | "agreed";
  /** The destination's name when the planned day is a public holiday there, else null. */
  readonly holidayCountry: string | null;
  readonly link: string;
}

/** S2: subject, HTML part in the buyer frame, plain text. */
export function renderPlanMovedEmail(
  input: PlanMovedEmailInput,
): RenderedPlanEmail {
  const t = emailTranslator(input.locale);
  const subject = t("emails.plan.moved.subject", {
    reference: input.reference,
  });
  const title = t("emails.plan.moved.heading");
  const body = t(
    input.cause === "system"
      ? "emails.plan.moved.body"
      : "emails.plan.moved.bodyAgreed",
    { month: input.month, fromDate: input.fromDate, date: input.toDate },
  );
  const holiday =
    input.holidayCountry === null
      ? null
      : t("emails.plan.moved.holiday", { country: input.holidayCountry });
  const action = t("emails.plan.seePlan");
  const html = emailDocument({
    locale: input.locale,
    subject,
    preheader: body,
    frame: buyerFrame(t, input.reference),
    blocks: [
      heading(title),
      paragraph("body", body),
      ...(holiday === null ? [] : [paragraph("body", holiday)]),
      button(action, input.link),
    ],
  });
  const textPart = [
    title,
    body,
    ...(holiday === null ? [] : [holiday]),
    `${action}:\n${input.link}`,
    buyerFooterText(t, input.reference),
  ].join("\n\n");
  return { subject, html, text: `${textPart}\n` };
}
