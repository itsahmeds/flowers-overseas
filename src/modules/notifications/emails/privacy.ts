/**
 * T15 `privacy_verify` and T17 `privacy_export_ready` (spec 018 §5.2 "Emails", AC-29, AC-31;
 * `docs/design/wireframes/email-account-*`; TASK-345).
 *
 * T15 goes only to an address we hold, after the guest asked on `/{locale}/account/privacy-request`:
 * one heading, one sentence, the button to the choice of download or delete (the link carries only
 * `t`, never the address), the link again as text, the note for someone who did not ask. T17 says
 * the file is ready and until when, with the signed download link. Neither carries an order
 * detail, a name or any partner or florist wording.
 */
import type { LocaleCode } from "@/config/locales";
import { formatDate } from "@/modules/i18n";

import { accountFooterText, accountFrame, emailTranslator } from "./copy";
import {
  button,
  emailDocument,
  heading,
  note,
  paragraph,
  pasteBlock,
} from "./layout";

export interface RenderedPrivacyEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

/** The words of one privacy email, each read by its literal key (so `i18n:check` sees them). */
interface PrivacyEmailWords {
  readonly subject: string;
  readonly preheader: string;
  readonly body: string;
  readonly button: string;
  readonly paste: string;
  readonly ignore: string;
}

function render(
  locale: LocaleCode,
  words: PrivacyEmailWords,
  link: string,
  frame: ReturnType<typeof accountFrame>,
  footer: string,
): RenderedPrivacyEmail {
  const html = emailDocument({
    locale,
    subject: words.subject,
    preheader: words.preheader,
    frame,
    blocks: [
      heading(words.subject),
      paragraph("body", words.body),
      button(words.button, link),
      note(words.paste),
      pasteBlock(link),
      note(words.ignore),
    ],
  });
  const text = [
    words.subject,
    words.body,
    `${words.button}:\n${link}`,
    words.ignore,
    footer,
  ].join("\n\n");
  return { subject: words.subject, html, text: `${text}\n` };
}

const VERIFY_WHY = "emails.account.privacyVerify.why";
const EXPORT_WHY = "emails.account.privacyExport.why";

/** T15: the guest's verified link, valid for 24 hours (AC-31). */
export function renderPrivacyVerifyEmail(input: {
  readonly locale: LocaleCode;
  readonly link: string;
}): RenderedPrivacyEmail {
  const t = emailTranslator(input.locale);
  return render(
    input.locale,
    {
      subject: t("emails.account.privacyVerify.subject"),
      preheader: t("emails.account.privacyVerify.preheader"),
      body: t("emails.account.privacyVerify.body"),
      button: t("emails.account.privacyVerify.button"),
      paste: t("emails.account.privacyVerify.paste"),
      ignore: t("emails.account.privacyVerify.ignore"),
    },
    input.link,
    accountFrame(t, VERIFY_WHY),
    accountFooterText(t, VERIFY_WHY),
  );
}

/** T17: the export is ready; the link works until `expiresAt` (AC-29). */
export function renderPrivacyExportReadyEmail(input: {
  readonly locale: LocaleCode;
  readonly link: string;
  readonly expiresAt: Date;
}): RenderedPrivacyEmail {
  const t = emailTranslator(input.locale);
  return render(
    input.locale,
    {
      subject: t("emails.account.privacyExport.subject"),
      preheader: t("emails.account.privacyExport.preheader"),
      body: t("emails.account.privacyExport.body", {
        date: formatDate(input.expiresAt, input.locale, "dayMonth", "UTC"),
      }),
      button: t("emails.account.privacyExport.button"),
      paste: t("emails.account.privacyExport.paste"),
      ignore: t("emails.account.privacyExport.ignore"),
    },
    input.link,
    accountFrame(t, EXPORT_WHY),
    accountFooterText(t, EXPORT_WHY),
  );
}
