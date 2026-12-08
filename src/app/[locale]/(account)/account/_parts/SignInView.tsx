/**
 * `/{locale}/account` without a buyer session (`account-sign-in-*`; spec 018 §14 C.5, C.15,
 * AC-24, AC-48, AC-51; TASK-344): one white letter, 480 px, centred. "Your account", the
 * sentence, the email field and "Email me a link", then "You never need an account to order." The
 * form posts the address, the page's locale and an admitted return path to
 * `/api/auth/buyer/request`, which answers every address with the same `303` to `?state=sent`.
 *
 * States, from `?state=` alone: `sent` (the same page for every address: the sentence and the
 * guest note, no form), `expired` and `signed-out` (a notice above the form), `invalid` (the field
 * error, linked by `aria-describedby`). No address is ever in a URL.
 *
 * Google and Apple (spec 018 §14 A-founder-2026-10-25a S.1; AC-63; TASK-415): while a provider's
 * flag is on and its configuration present, "Continue with Google" and "Continue with Apple" come
 * first, each a `<button>` in its own `<form method="post">` posting `startProviderSignIn`, then
 * the "or" divider, then the email form unchanged. With neither, the page is C.13's exactly.
 * `provider-error` adds one alert above the buttons; `confirm-email` replaces the form with "Check
 * your inbox" and, when the sign-in started at checkout, "Back to your order".
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";

import type { LocaleCode } from "@/config/locales";
import { BUYER_AUTH_PATHS } from "@/lib/auth/buyer";
import {
  ProviderButton,
  TextDivider,
} from "@/modules/ui/primitives/ProviderButton";
import {
  FIELD,
  FIELD_ERROR,
  FIELD_ERROR_MARK,
  FIELD_LABEL,
  INPUT,
  buttonClass,
} from "@/modules/ui/checkout/styles";
import { PAGE_FRAME } from "@/modules/ui/primitives/layout";

import { startProviderSignIn } from "../provider-actions";

export type SignInPageState =
  | "sent"
  | "expired"
  | "signed-out"
  | "invalid"
  | "confirm-email"
  | "provider-error";

/** Which provider buttons render (flag on and configuration present; spec 018 S.6). */
export interface ProviderButtons {
  readonly google: boolean;
  readonly apple: boolean;
}

const LETTER =
  "bg-card mx-auto grid w-full max-w-[480px] gap-[16px] rounded-(--radius-letter) px-[20px] pt-[26px] pb-[28px] shadow-(--shadow-letter) md:px-[36px] md:pt-[34px] md:pb-[36px]";
const NOTICE =
  "bg-paper-2 rounded-field text-ui text-ink m-0 px-[16px] py-[12px]";
const ERROR_ID = "account-email-error";
const PROVIDER_ALERT =
  "bg-blush rounded-field text-ui text-ink m-0 px-[18px] py-[16px] leading-[1.45]";

/** The `confirm-email` state's envelope (`.ac-mail`), decorative. */
function MailIcon(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      className="size-[24px]"
      fill="none"
      focusable="false"
      stroke="currentColor"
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

/** One provider's form: a native post to the server action, with JavaScript off too (S.1). */
function ProviderForm({
  provider,
  label,
  locale,
  fromCheckout,
}: {
  readonly provider: "google" | "apple";
  readonly label: string;
  readonly locale: LocaleCode;
  readonly fromCheckout: boolean;
}): ReactElement {
  return (
    <form action={startProviderSignIn} className="contents" method="post">
      <input name="provider" type="hidden" value={provider} />
      <input
        name="return"
        type="hidden"
        value={fromCheckout ? "checkout" : "account"}
      />
      <input name="locale" type="hidden" value={locale} />
      <ProviderButton label={label} provider={provider} />
    </form>
  );
}

export async function SignInView({
  locale,
  state,
  returnTo,
  providers = { google: false, apple: false },
}: {
  readonly locale: LocaleCode;
  readonly state: SignInPageState | undefined;
  /** An admitted return path (`isBuyerReturnPath`), carried in the form. */
  readonly returnTo: string | undefined;
  /** The provider buttons to render (S.1); none by default, which is C.13's page exactly. */
  readonly providers?: ProviderButtons;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "auth" });
  const invalid = state === "invalid";
  const fromCheckout = returnTo === `/${locale}/checkout`;
  const anyProvider = providers.google || providers.apple;
  return (
    <main
      className={`${PAGE_FRAME} pt-[28px] pb-[64px] md:pt-[64px]`}
      data-fo-account="sign-in"
      data-fo-account-state={state ?? "form"}
      id="main"
    >
      <div className={LETTER}>
        <h1 className="display text-3xl-fluid m-0 leading-[1.08]">
          {t("account.title")}
        </h1>
        {state === "confirm-email" ? (
          <>
            <span className="bg-sage-wash text-sky grid size-[44px] place-items-center rounded-full">
              <MailIcon />
            </span>
            <p className="text-ink-2 m-0" role="status">
              {t("account.confirmEmail")}
            </p>
            {fromCheckout ? (
              <a
                className="text-sky inline-flex min-h-(--target-min) items-center justify-self-start font-bold underline"
                href={`/${locale}/checkout`}
              >
                {t("account.backToOrder")}
              </a>
            ) : null}
          </>
        ) : state === "sent" ? (
          <p className="text-ink-2 m-0" role="status">
            {t("account.sent")}
          </p>
        ) : (
          <>
            {state === "provider-error" ? (
              <p className={PROVIDER_ALERT} role="alert">
                {t("account.providerError")}
              </p>
            ) : null}
            {anyProvider ? (
              <>
                <div className="grid gap-[12px]">
                  {providers.google ? (
                    <ProviderForm
                      fromCheckout={fromCheckout}
                      label={t("account.continueGoogle")}
                      locale={locale}
                      provider="google"
                    />
                  ) : null}
                  {providers.apple ? (
                    <ProviderForm
                      fromCheckout={fromCheckout}
                      label={t("account.continueApple")}
                      locale={locale}
                      provider="apple"
                    />
                  ) : null}
                </div>
                <TextDivider>{t("account.or")}</TextDivider>
              </>
            ) : null}
            {state === "expired" ? (
              <p className={NOTICE} role="status">
                {t("account.expired")}
              </p>
            ) : null}
            {state === "signed-out" ? (
              <p className={NOTICE} role="status">
                {t("account.signedOut")}
              </p>
            ) : null}
            {state === "expired" ? null : (
              <p className="text-ink-2 m-0">{t("account.intro")}</p>
            )}
            <form
              action={BUYER_AUTH_PATHS.request}
              className="grid gap-[16px]"
              method="post"
            >
              <input name="locale" type="hidden" value={locale} />
              {returnTo === undefined ? null : (
                <input name="return" type="hidden" value={returnTo} />
              )}
              <div className={FIELD}>
                <label className={FIELD_LABEL} htmlFor="account-email">
                  {t("account.email")}
                </label>
                <input
                  aria-describedby={invalid ? ERROR_ID : undefined}
                  aria-invalid={invalid ? true : undefined}
                  autoComplete="email"
                  className={INPUT}
                  id="account-email"
                  inputMode="email"
                  maxLength={254}
                  name="email"
                  required
                  type="email"
                />
                {invalid ? (
                  <p className={FIELD_ERROR} id={ERROR_ID}>
                    <span aria-hidden="true" className={FIELD_ERROR_MARK} />
                    {t("account.emailInvalid")}
                  </p>
                ) : null}
              </div>
              <button
                className={buttonClass("primary", "md", "w-full")}
                type="submit"
              >
                {t("account.submit")}
              </button>
            </form>
          </>
        )}
        <p className="text-ink-3 m-0 text-sm">{t("account.guestNote")}</p>
      </div>
    </main>
  );
}
