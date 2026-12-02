/**
 * `account-details-*` "Your emails" and "How you sign in" (spec 018 §14 A-founder-2026-10-25a S.3
 * item 9, S.4; AC-68; TASK-416): two cards under the details form, server-rendered, every control
 * a native form that works with JavaScript off.
 *
 *  - "Your emails" (`#emails`): the sign-in address with "You sign in with this email.", each
 *    added address with "Added {date}" (none for a link older than the date) and Remove, then the add form, which gives way to the limit line at three.
 *    The state of the last action arrives as a code in the query (never an address): a refusal as
 *    an alert or under the field, a success as a status.
 *  - "How you sign in": the email link with the account's address, each linked provider with its
 *    date and a Disconnect, and the line that the email link always stays.
 *
 * Addresses render left to right in their own isolate, so an RTL page or an RTL address keeps
 * `local@domain` in order. Every word from the catalogues.
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement, ReactNode } from "react";

import type { LocaleCode } from "@/config/locales";
import {
  type AccountEmails,
  ADDED_EMAIL_LIMIT,
  type SignInProvider,
} from "@/modules/customers";
import { formatDate } from "@/modules/i18n";
import {
  FIELD,
  FIELD_ERROR,
  FIELD_ERROR_MARK,
  FIELD_LABEL,
  INPUT,
  NOTICE_BLOCKING,
  NOTICE_CALM,
  buttonClass,
} from "@/modules/ui/checkout/styles";
import { ProviderMark } from "@/modules/ui/primitives/ProviderButton";

import {
  addEmailAction,
  disconnectProviderAction,
  removeEmailAction,
} from "./email-actions";

/** What the last action left in the query (`?emails=`, `?disconnected=`). */
export type EmailsNotice =
  | "sent"
  | "malformed"
  | "invalid"
  | "primary"
  | "already_added"
  | "limit"
  | "removed"
  | "added"
  | "taken";

const CARD =
  "bg-card grid gap-[14px] rounded-(--radius-letter) px-[16px] pt-[20px] pb-[22px] shadow-(--shadow-letter) md:gap-[18px] md:px-[30px] md:pt-[26px] md:pb-[28px]";
const HEADING = "display m-0 text-lg leading-[1.15]";
const ROW =
  "border-rule grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-[16px] gap-y-[2px] border-b border-solid py-[10px] last:border-b-0";
const ROW_MAIN = "text-ui font-bold [overflow-wrap:anywhere]";
const ROW_NOTE = "text-ink-2 col-start-1 text-sm";
const ROW_ACTION =
  "text-link col-start-2 row-span-2 row-start-1 min-h-(--target-min) min-w-(--target-min) cursor-pointer self-center border-0 bg-transparent px-[2px] text-sm font-bold underline decoration-[1.5px] underline-offset-[4px]";
const MARK = "inline-flex items-center gap-[10px]";
const FINE = "text-ink-2 m-0 text-sm leading-[1.45]";
const NOTICE_DONE =
  "bg-leaf-wash rounded-field text-ui text-ink grid gap-[12px] px-[18px] py-[16px] leading-[1.45]";
const FIELD_ID = "account-add-email";
const FIELD_ERROR_ID = "account-add-email-error";

/** An address, left to right in its own isolate. */
function Address({ value }: { readonly value: string }): ReactElement {
  return (
    <bdi className="[overflow-wrap:anywhere]" dir="ltr">
      {value}
    </bdi>
  );
}

/** `.em-ml`: the envelope of the email link row, decorative. */
function MailMark(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className="stroke-ink-2 size-[18px] flex-none"
      fill="none"
      focusable="false"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
    >
      <rect height="13" rx="2" width="18" x="3" y="5.5" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </svg>
  );
}

const PROVIDER_MARK: Readonly<Record<SignInProvider, string>> = {
  google: "size-[18px]",
  apple: "h-[18px] w-[15px] -mt-[3px] text-ink",
};

function Notice({
  tone,
  children,
}: {
  readonly tone: "blocking" | "calm" | "done";
  readonly children: ReactNode;
}): ReactElement {
  const className =
    tone === "blocking"
      ? NOTICE_BLOCKING
      : tone === "calm"
        ? NOTICE_CALM
        : NOTICE_DONE;
  return (
    <div
      className={className}
      data-fo-account-emails-notice={tone}
      role={tone === "blocking" ? "alert" : "status"}
    >
      <p className="m-0">{children}</p>
    </div>
  );
}

export async function EmailsSections({
  locale,
  emails,
  notice,
  disconnected,
}: {
  readonly locale: LocaleCode;
  readonly emails: AccountEmails;
  readonly notice: EmailsNotice | undefined;
  readonly disconnected: SignInProvider | undefined;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "account" });
  const c = await getTranslations({ locale, namespace: "checkout" });
  const fieldError = notice === "malformed" || notice === "invalid";
  const refusal =
    notice === "primary"
      ? t("emails.refusedPrimary")
      : notice === "already_added"
        ? t("emails.refusedAdded")
        : notice === "taken"
          ? t("emails.taken")
          : null;
  const done =
    notice === "removed"
      ? t("emails.removed")
      : notice === "added"
        ? t("emails.added")
        : null;
  const full = emails.added.length >= ADDED_EMAIL_LIMIT;
  return (
    <>
      <section
        aria-labelledby="account-emails-heading"
        className={`${CARD} scroll-mt-[24px]`}
        data-fo-account-emails=""
        id="emails"
      >
        <h2 className={HEADING} id="account-emails-heading">
          {t("emails.heading")}
        </h2>
        {refusal === null ? null : <Notice tone="blocking">{refusal}</Notice>}
        {done === null ? null : <Notice tone="done">{done}</Notice>}
        <div className="grid">
          <div className={ROW} data-fo-account-email="primary">
            <b className={ROW_MAIN}>
              <Address value={emails.primary} />
            </b>
            <span className={ROW_NOTE}>{t("emails.primary")}</span>
          </div>
          {emails.added.map((entry) => (
            <div
              className={ROW}
              data-fo-account-email="added"
              key={entry.customerId}
            >
              <b className={ROW_MAIN}>
                <Address value={entry.email} />
              </b>
              {entry.linkedAt === null ? null : (
                <span className={ROW_NOTE} data-fo-account-email-added="">
                  {t("emails.addedOn", {
                    date: formatDate(entry.linkedAt, locale, "longDate", "UTC"),
                  })}
                </span>
              )}
              <form
                action={removeEmailAction.bind(null, locale)}
                className="contents"
              >
                <input
                  name="customerId"
                  type="hidden"
                  value={entry.customerId}
                />
                <button className={ROW_ACTION} type="submit">
                  {t("emails.remove")}
                </button>
              </form>
            </div>
          ))}
        </div>
        {full ? (
          <p
            className={`${FINE} border-rule border-t border-solid pt-[14px]`}
            data-fo-account-emails-limit=""
          >
            {t("emails.limit")}
          </p>
        ) : (
          <form
            action={addEmailAction.bind(null, locale)}
            className="border-rule grid gap-[12px] border-t border-solid pt-[16px]"
            data-fo-account-emails-add=""
          >
            <h3 className="font-body text-ui m-0 font-bold">
              {t("emails.add")}
            </h3>
            <p className={FINE}>{t("emails.addHint")}</p>
            <div className="grid gap-[12px] md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <div className={FIELD}>
                <label className={FIELD_LABEL} htmlFor={FIELD_ID}>
                  {c("buyer.email")}
                </label>
                <input
                  aria-describedby={fieldError ? FIELD_ERROR_ID : undefined}
                  aria-invalid={fieldError ? true : undefined}
                  autoComplete="email"
                  className={INPUT}
                  id={FIELD_ID}
                  inputMode="email"
                  maxLength={254}
                  name="email"
                  required
                  spellCheck={false}
                  type="email"
                />
              </div>
              <button className={buttonClass("primary", "field")} type="submit">
                {t("emails.send")}
              </button>
            </div>
            {fieldError ? (
              <p className={FIELD_ERROR} id={FIELD_ERROR_ID}>
                <span aria-hidden="true" className={FIELD_ERROR_MARK} />
                {c("error.emailInvalid")}
              </p>
            ) : null}
            {notice === "sent" ? (
              <Notice tone="calm">{t("emails.sent")}</Notice>
            ) : null}
          </form>
        )}
      </section>
      <section
        aria-labelledby="account-sign-in-methods-heading"
        className={CARD}
        data-fo-account-sign-in-methods=""
      >
        <h2 className={HEADING} id="account-sign-in-methods-heading">
          {t("signInMethods.heading")}
        </h2>
        {disconnected === undefined ? null : (
          <Notice tone="done">
            {t("signInMethods.disconnected", { provider: disconnected })}
          </Notice>
        )}
        <div className="grid">
          <div className={ROW} data-fo-account-sign-in="email">
            <b className={`${ROW_MAIN} ${MARK}`}>
              <MailMark />
              {t("signInMethods.email")}
            </b>
            <span className={ROW_NOTE}>
              <Address value={emails.primary} />
            </span>
          </div>
          {emails.providers.map((link) => (
            <div
              className={ROW}
              data-fo-account-sign-in={link.provider}
              key={link.provider}
            >
              <b className={`${ROW_MAIN} ${MARK}`}>
                <ProviderMark
                  className={PROVIDER_MARK[link.provider]}
                  provider={link.provider}
                />
                {t("signInMethods.provider", { provider: link.provider })}
              </b>
              <span className={ROW_NOTE}>
                <Address value={emails.primary} />
                {" · "}
                {t("signInMethods.linked", {
                  date: formatDate(link.linkedAt, locale, "longDate", "UTC"),
                })}
              </span>
              <form
                action={disconnectProviderAction.bind(null, locale)}
                className="contents"
              >
                <input name="provider" type="hidden" value={link.provider} />
                <button className={ROW_ACTION} type="submit">
                  {t("signInMethods.disconnect")}
                </button>
              </form>
            </div>
          ))}
        </div>
        <p className={FINE}>{t("signInMethods.note")}</p>
      </section>
    </>
  );
}
