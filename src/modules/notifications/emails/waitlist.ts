/**
 * `waitlist_confirm`, the waitlist's double opt-in email (spec 004 §14 A-founder-2026-10-24a item
 * 3 "The waitlist", Q-24j; AC-86; TASK-395).
 *
 * In the locale of the page the form was in. One heading, one sentence naming the country, the
 * button to the confirm link (it carries only the signed token, never the address), the link
 * again as text, the note for someone who did not ask, and the account frame whose foot says why
 * the address received it and links "Unsubscribe" (the stop link). No partner or florist wording.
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
import { footerLink } from "./occasion-reminder";

export interface WaitlistConfirmEmailInput {
  readonly locale: LocaleCode;
  /** The country's name in `locale`. */
  readonly country: string;
  /** The absolute confirm and stop links. */
  readonly confirmLink: string;
  readonly stopLink: string;
}

export interface RenderedWaitlistEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

const WHY_KEY = "emails.waitlist.confirm.why";

/** Subject, HTML part in the account frame with the stop link, plain text. */
export function renderWaitlistConfirmEmail(
  input: WaitlistConfirmEmailInput,
): RenderedWaitlistEmail {
  const t = emailTranslator(input.locale);
  const country = { country: input.country };
  const subject = t("emails.waitlist.confirm.subject");
  const body = t("emails.waitlist.confirm.body", country);
  const action = t("emails.waitlist.confirm.button");
  const paste = t("emails.waitlist.confirm.paste");
  const ignore = t("emails.waitlist.confirm.ignore");
  const stop = t("emails.waitlist.confirm.stop");
  const frame = accountFrame(t, WHY_KEY);
  const html = emailDocument({
    locale: input.locale,
    subject,
    preheader: t("emails.waitlist.confirm.preheader", country),
    frame: {
      ...frame,
      footer: [...frame.footer, { html: footerLink(stop, input.stopLink) }],
    },
    blocks: [
      heading(subject),
      paragraph("body", body),
      button(action, input.confirmLink),
      note(paste),
      pasteBlock(input.confirmLink),
      note(ignore),
    ],
  });
  const textPart = [
    subject,
    body,
    `${action}:\n${input.confirmLink}`,
    ignore,
    accountFooterText(t, WHY_KEY),
    `${stop}: ${input.stopLink}`,
  ].join("\n\n");
  return { subject, html, text: `${textPart}\n` };
}
