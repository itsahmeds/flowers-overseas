/**
 * T19 `account_add_email`, the link that adds an address to a buyer account (spec 018 §14
 * A-founder-2026-10-25a S.4, S.9 `emails.account.addEmail.*`; AC-68; TASK-416).
 *
 * Sent to the address being added, in the locale of the page it was asked from. One heading, one
 * sentence, the button to `/{locale}/account/emails/confirm?t=…` (the link carries only `t`,
 * never an address), the link again as plain text, T14's note for someone who did not ask, and
 * the buyer footer. It names no account address and no order.
 */
import type { LocaleCode } from "@/config/locales";

import { accountFooterText, accountFrame, emailTranslator } from "./copy";
import {
  button,
  emailDocument,
  heading,
  note,
  paragraph,
  pasteBlock,
} from "./layout";

export interface AccountAddEmailInput {
  readonly locale: LocaleCode;
  /** The absolute confirm link. */
  readonly link: string;
}

const WHY_KEY = "emails.account.addEmail.why";

/** T19: subject, HTML part in the buyer frame, plain text. */
export function renderAccountAddEmail(input: AccountAddEmailInput): {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
} {
  const t = emailTranslator(input.locale);
  const subject = t("emails.account.addEmail.subject");
  const body = t("emails.account.addEmail.body");
  const action = t("emails.account.addEmail.button");
  const paste = t("emails.account.signIn.paste");
  const ignore = t("emails.account.signIn.ignore");
  const html = emailDocument({
    locale: input.locale,
    subject,
    preheader: t("emails.account.signIn.preheader"),
    frame: accountFrame(t, WHY_KEY),
    blocks: [
      heading(subject),
      paragraph("body", body),
      button(action, input.link),
      note(paste),
      pasteBlock(input.link),
      note(ignore),
    ],
  });
  const textPart = [
    subject,
    body,
    `${action}:\n${input.link}`,
    ignore,
    accountFooterText(t, WHY_KEY),
  ].join("\n\n");
  return { subject, html, text: `${textPart}\n` };
}
