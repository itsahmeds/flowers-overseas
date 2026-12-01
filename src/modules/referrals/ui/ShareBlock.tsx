/**
 * @purpose The referral share block: "Give {amount}, get {amount}", the conditions, the link
 * @spec 050
 *
 * Spec 050 §2.2, §5.3, §7, §14 A-orchestrator-2026-10-25 item 3; AC-5, AC-6, AC-41 (TASK-486;
 * `confirmation-*`, `account-credit-*` `.gr-share`). A server component: the headline, the
 * conditions sentence as the headline's next sibling, the other currencies, the terms link; then
 * the capped line, the labelled read-only link with Copy, the code, the WhatsApp link and Share,
 * and on the confirmation the masked email the credit is kept for. The offer's own words carry
 * whole amounts (`wholeAmount: 'short'`). The link and the code sit in `<bdi dir="ltr">`. No
 * field asks for a friend's email or phone (AC-8).
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";

import type { LocaleCode } from "@/config/locales";
import { infoPagePath } from "@/modules/content";
import { formatList, formatMoney } from "@/modules/i18n";
import {
  checkoutButtonClass,
  codeSlot,
  withCodes,
} from "@/modules/ui/checkout";

import { invitePath, type OfferMoney, type ShareOffer } from "../surfaces";
import { ShareActions } from "./ShareActions";

export interface ShareBlockProps {
  readonly offer: ShareOffer;
  readonly locale: LocaleCode;
  /** The site origin the link is built on (`NEXT_PUBLIC_SITE_URL`). */
  readonly origin: string;
  /** The masked email the credit is kept for (the confirmation only). */
  readonly keptFor?: string | null;
  /** Makes the heading and field ids unique on the page. */
  readonly idSuffix: string;
}

/** `{origin}/{locale}/invite/{code}`: the only form of the link (§2.3). */
export function inviteLink(
  origin: string,
  locale: LocaleCode,
  code: string,
): string {
  return `${new URL(origin).origin}${invitePath(locale, code)}`;
}

/** `https://wa.me/?text=` and the message, URL-encoded once (§7 "WhatsApp text"). */
export function whatsappShareHref(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

const BUTTON = checkoutButtonClass(
  "ghost",
  "sm",
  "min-h-(--target-min) max-md:w-full",
);

export async function ShareBlock({
  offer,
  locale,
  origin,
  keptFor = null,
  idSuffix,
}: ShareBlockProps): Promise<ReactElement> {
  const t = await getTranslations({
    locale,
    namespace: "orderConfirmation.referral",
  });
  const whole = (money: OfferMoney) =>
    formatMoney(money, locale, { wholeAmount: "short" });
  const amount = whole(offer.reward);
  const link = inviteLink(origin, locale, offer.code);
  const heading = `ref-h-${idSuffix}`;
  const field = `ref-link-${idSuffix}`;
  return (
    <section
      aria-labelledby={heading}
      className="bg-card rounded-letter mt-[22px] grid grid-cols-1 items-start gap-[18px] px-[20px] pt-[24px] pb-[22px] shadow-(--shadow-letter) md:mt-[28px] md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-x-[56px] md:gap-y-[24px] md:px-[36px] md:pt-[32px] md:pb-[30px]"
      data-fo-share-block=""
    >
      <div>
        <h2
          className="display m-0 text-lg leading-[1.08] md:text-xl"
          id={heading}
        >
          {t("title", { amount })}
        </h2>
        <p
          className="text-ui text-ink-2 m-0 mt-[12px] max-w-[46ch] leading-[1.5]"
          data-fo-share-conditions=""
        >
          {t("conditions", {
            amount,
            minimum: whole(offer.minimum),
            months: offer.creditValidMonths,
          })}
        </p>
        {offer.others.length === 0 ? null : (
          <p className="text-ink-3 m-0 mt-[8px] text-sm">
            {t("otherCurrencies", {
              amounts: formatList(
                offer.others.map(whole),
                locale,
                "disjunction",
              ),
            })}
          </p>
        )}
        <a
          className="text-link mt-[6px] inline-flex min-h-(--target-min) items-center text-sm underline-offset-[4px]"
          href={infoPagePath("referral", locale)}
        >
          {t("terms")}
        </a>
      </div>
      <div className="grid gap-[14px]">
        {offer.capped ? (
          <p
            className="rounded-field text-ink m-0 bg-(--color-leaf-wash) px-[14px] py-[12px] text-sm leading-(--line-height-tight)"
            data-fo-share-capped=""
          >
            {t("capped", { amount })}
          </p>
        ) : null}
        <div className="grid min-w-0 gap-[6px]">
          <label className="text-ink text-sm font-bold" htmlFor={field}>
            {t("linkLabel")}
          </label>
          <div className="flex gap-[10px] max-md:flex-col">
            <input
              className="rounded-field border-field-edge text-ui text-ink min-h-(--control-sm) w-full min-w-0 flex-1 border-[1.5px] border-solid bg-(--color-paper-2) px-[14px]"
              dir="ltr"
              id={field}
              readOnly
              type="text"
              value={link}
            />
            <ShareActions
              className={BUTTON}
              copied={t("copied")}
              kind="copy"
              label={t("copy")}
              link={link}
            />
          </div>
        </div>
        <p className="text-ink-2 [&_bdi]:text-ink m-0 text-sm [&_bdi]:font-bold [&_bdi]:tracking-[0.08em]">
          {withCodes(t("codeLabel", { code: codeSlot("code") }), {
            code: offer.code,
          })}
        </p>
        <div className="flex flex-wrap gap-[10px] max-md:grid max-md:grid-cols-2">
          <a
            className={BUTTON}
            data-fo-share-whatsapp=""
            href={whatsappShareHref(t("whatsapp", { amount, link }))}
            rel="noopener"
          >
            {t("whatsappLabel")}
          </a>
          <ShareActions
            className={BUTTON}
            copied={t("share")}
            kind="share"
            label={t("share")}
            link={link}
          />
        </div>
        {keptFor === null ? null : (
          <p className="text-ink-3 m-0 text-sm">
            {t.rich("keptFor", {
              email: keptFor,
              b: (chunks) => <b className="text-ink font-bold">{chunks}</b>,
            })}
          </p>
        )}
      </div>
    </section>
  );
}
