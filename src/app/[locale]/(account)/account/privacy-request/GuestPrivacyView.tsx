/**
 * `account-privacy-*` "Guest" (spec 018 §5.3 `account/privacy-request`, task 5; AC-31; TASK-345):
 * one email field and "Send me a link", the same sentence after any submission; behind T15's
 * verified link, the choice of Download my data or Delete my account, Delete asking once in a
 * native `<dialog>` with focus on Keep. Every word from the catalogues.
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";

import type { LocaleCode } from "@/config/locales";
import { PAGE_FRAME } from "@/modules/ui/primitives/layout";
import { buttonClass } from "@/modules/ui/checkout/styles";

import { privacyRequestPath } from "../_parts/account-request";
import { guestChoiceAction, guestPrivacyAction } from "./actions";

export type GuestPrivacyState =
  "sent" | "expired" | "export_pending" | "erase_received";

const STATE_KEY = {
  sent: "privacyRequest.sent",
  expired: "privacyRequest.expired",
  export_pending: "privacy.exportPending",
  erase_received: "privacy.eraseReceived",
} as const satisfies Record<GuestPrivacyState, string>;

const CARD =
  "bg-card grid gap-[12px] rounded-(--radius-letter) px-[16px] py-[18px] shadow-(--shadow-letter) md:px-[30px] md:py-[24px]";
const FIELD =
  "border-field-edge rounded-field min-h-(--target-min) w-full max-w-[420px] border border-solid bg-card px-[12px] text-ui";

export async function GuestPrivacyView({
  locale,
  state,
  token,
  confirming,
}: {
  readonly locale: LocaleCode;
  readonly state: GuestPrivacyState | null;
  /** The verified link's token, present only while it opens. */
  readonly token: string | null;
  readonly confirming: boolean;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "account" });
  const ask = guestPrivacyAction.bind(null, locale);
  const choose = guestChoiceAction.bind(null, locale);
  const choice = (kind: "export" | "erase", step: "review" | "confirm") => (
    <>
      <input name="t" type="hidden" value={token ?? ""} />
      <input name="kind" type="hidden" value={kind} />
      <input name="step" type="hidden" value={step} />
    </>
  );
  return (
    <main
      className={`${PAGE_FRAME} pb-[56px]`}
      data-fo-account="privacy-request"
      id="main"
    >
      <div
        className="grid max-w-[720px] gap-[22px] pt-[16px] lg:pt-[36px]"
        inert={confirming}
      >
        <h1 className="display text-2xl-fluid m-0 leading-[1.08] max-md:text-(length:--text-2xl-s)">
          {token === null
            ? t("privacyRequest.title")
            : t("privacyRequest.chooseTitle")}
        </h1>
        {state === null ? null : (
          <p
            className="text-ink m-0 font-bold"
            data-fo-privacy-state={state}
            role="status"
          >
            {t(STATE_KEY[state])}
          </p>
        )}
        {token === null ? (
          <form action={ask} className="grid gap-[12px]">
            <label className="grid gap-[6px]" htmlFor="privacy-email">
              <span>{t("privacyRequest.intro")}</span>
              <span className="text-sm font-bold">
                {t("privacyRequest.email")}
              </span>
            </label>
            <input
              autoComplete="email"
              className={FIELD}
              id="privacy-email"
              inputMode="email"
              name="email"
              required
              type="email"
            />
            <div>
              <button className={buttonClass("primary", "sm")} type="submit">
                {t("privacyRequest.send")}
              </button>
            </div>
          </form>
        ) : (
          <>
            <section aria-labelledby="privacy-export" className={CARD}>
              <h2
                className="display m-0 text-lg leading-[1.15]"
                id="privacy-export"
              >
                {t("privacy.exportTitle")}
              </h2>
              <p className="m-0">{t("privacy.exportBody")}</p>
              <form action={choose}>
                {choice("export", "confirm")}
                <button className={buttonClass("primary", "sm")} type="submit">
                  {t("privacy.exportButton")}
                </button>
              </form>
            </section>
            <section aria-labelledby="privacy-erase" className={CARD}>
              <h2
                className="display m-0 text-lg leading-[1.15]"
                id="privacy-erase"
              >
                {t("privacy.eraseTitle")}
              </h2>
              <p className="m-0">{t("privacy.eraseBody")}</p>
              <form action={choose}>
                {choice("erase", "review")}
                <button className={buttonClass("ghost", "sm")} type="submit">
                  {t("privacy.eraseButton")}
                </button>
              </form>
            </section>
          </>
        )}
      </div>
      {confirming && token !== null ? (
        <dialog
          aria-describedby="erase-account-body"
          aria-labelledby="erase-account-title"
          aria-modal="true"
          className="text-ink fixed inset-0 z-[60] m-0 grid h-full max-h-none w-full max-w-none place-items-center border-0 bg-(--color-scrim) p-0"
          data-fo-privacy-erase-dialog=""
          open
        >
          <div className="bg-card rounded-field grid w-[480px] max-w-[calc(100%-40px)] gap-[14px] px-[28px] py-[26px] shadow-(--shadow-md) max-md:px-[20px] max-md:py-[22px]">
            <h2
              className="display m-0 text-lg leading-[1.15]"
              id="erase-account-title"
            >
              {t("privacy.eraseConfirmTitle")}
            </h2>
            <p className="m-0" id="erase-account-body">
              {t("privacy.eraseConfirmBody")}
            </p>
            <div className="flex flex-wrap gap-[10px]">
              <form action={choose} className="contents">
                {choice("erase", "confirm")}
                <button className={buttonClass("primary", "sm")} type="submit">
                  {t("privacy.eraseButton")}
                </button>
              </form>
              <form
                action={privacyRequestPath(locale)}
                className="contents"
                method="get"
              >
                <input name="t" type="hidden" value={token} />
                <button
                  autoFocus
                  className={buttonClass("ghost", "sm")}
                  type="submit"
                >
                  {t("privacy.keep")}
                </button>
              </form>
            </div>
          </div>
        </dialog>
      ) : null}
    </main>
  );
}
