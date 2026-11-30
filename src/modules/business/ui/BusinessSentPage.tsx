/**
 * The sent page (spec 048 §2, §5.3 "Sent page"; AC-8; artboards `business-sent-desktop.dc.html`
 * and `-mobile`; TASK-480): thanks, what happens next, the phone and WhatsApp line and a link back
 * to the shop. One state, no form data echoed, `noindex`, linked from nowhere (the form's 303
 * lands here). No reply-time sentence until the founder approves one (§13 Q2).
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { COMPANY, whatsappHref } from "@/config/company";
import { localePath } from "@/modules/i18n";
import { Button } from "@/modules/ui";

export function BusinessSentPage({
  locale,
}: {
  readonly locale: string;
}): ReactElement {
  const t = useTranslations();
  const contact = COMPANY.contact;
  const number =
    "link font-display inline-flex min-h-(--target-min) items-center whitespace-nowrap text-[21px]";
  return (
    <main
      id="main"
      className="mx-auto grid w-full max-w-[calc(var(--container-page)+2*var(--gutter))] justify-items-start gap-[18px] px-(--gutter-s) pt-[40px] pb-(--section-fluid) md:px-(--gutter) md:pt-[72px]"
      data-fo-business-sent
    >
      <h1 className="font-display md:text-title-fluid m-0 max-w-[22ch] text-[36px] leading-(--line-height-display) font-normal tracking-[-0.02em]">
        {t("business.sent.h1")}
      </h1>
      <p className="text-lede-fluid text-ink-2 m-0 max-w-[56ch] leading-[1.5]">
        {t("business.sent.body")}
      </p>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-[14px] gap-y-[4px]">
        <dt className="text-ink-3 text-xs font-bold tracking-(--tracking-label) uppercase">
          {t("infoPages.contact.phone")}
        </dt>
        <dd className="m-0">
          <a className={number} href={`tel:${contact.phoneE164}`}>
            {contact.phoneDisplay}
          </a>
        </dd>
        {contact.whatsapp ? (
          <>
            <dt className="text-ink-3 text-xs font-bold tracking-(--tracking-label) uppercase">
              {t("company.support.whatsapp")}
            </dt>
            <dd className="m-0">
              <a className={number} href={whatsappHref(contact)}>
                {contact.phoneDisplay}
              </a>
            </dd>
          </>
        ) : null}
      </dl>
      <Button href={localePath(locale, "home")} variant="secondary">
        {t("business.sent.shop")}
      </Button>
    </main>
  );
}
