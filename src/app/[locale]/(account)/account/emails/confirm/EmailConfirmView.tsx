/**
 * The add-email confirm page's three states (spec 018 §14 A-founder-2026-10-25a S.4; AC-68;
 * `account-details-*` "Confirm"; TASK-416), drawn from what `readEmailClaim` answered: with the
 * session that asked, "Add this email to your account?", both addresses masked and one button
 * whose `POST` adds it; without it, `account.emails.confirmSignIn` and a link to the account; a
 * used, expired or malformed token, the line that says so and a link to Your details.
 *
 * The page (`./page.tsx`) reads the claim; the spec 018 fixture renders this view over fixtures
 * for the axe and visual gates (TASK-424).
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement, ReactNode } from "react";

import type { LocaleCode } from "@/config/locales";
import type { EmailClaimView } from "@/modules/customers";
import { maskEmail } from "@/modules/orders";
import { buttonClass } from "@/modules/ui/checkout/styles";
import { PAGE_FRAME } from "@/modules/ui/primitives/layout";

import { detailsPath } from "../../_parts/account-request";
import { confirmEmailAction } from "./actions";

/** `.ac-sign`: the one letter on the page. */
const LETTER =
  "bg-card mx-auto mt-[24px] mb-[40px] grid w-full max-w-[480px] gap-[16px] rounded-(--radius-letter) px-[18px] pt-[22px] pb-[24px] shadow-(--shadow-letter) md:mt-[56px] md:mb-[96px] md:px-[32px] md:pt-[30px] md:pb-[32px]";
const TITLE = "display text-3xl-fluid m-0 leading-[1.1] max-md:text-[32px]";
const BACK =
  "text-link inline-flex min-h-(--target-min) items-center justify-self-start font-bold underline underline-offset-[4px]";
const MASK_ROW =
  "border-rule grid gap-[2px] border-b border-solid py-[12px] last:border-b-0 md:grid-cols-[132px_minmax(0,1fr)] md:gap-[12px]";

function Letter({
  state,
  children,
}: {
  readonly state: EmailClaimView["state"];
  readonly children: ReactNode;
}): ReactElement {
  return (
    <main
      className={PAGE_FRAME}
      data-fo-account="email-confirm"
      data-fo-account-state={state}
      id="main"
    >
      <div className={LETTER}>{children}</div>
    </main>
  );
}

export async function EmailConfirmView({
  locale,
  view,
  token,
}: {
  readonly locale: LocaleCode;
  readonly view: EmailClaimView;
  /** The link's token, posted back by the one button; `null` when it did not parse. */
  readonly token: string | null;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "account" });
  if (view.state === "invalid" || token === null) {
    return (
      <Letter state="invalid">
        <h1 className={TITLE}>{t("emails.heading")}</h1>
        <p className="text-ink-2 m-0">{t("emails.expired")}</p>
        <a className={BACK} href={`${detailsPath(locale)}#emails`}>
          {t("emails.toDetails")}
        </a>
      </Letter>
    );
  }
  if (view.state === "sign_in") {
    return (
      <Letter state="sign_in">
        <h1 className={TITLE}>{t("emails.signInTitle")}</h1>
        <p className="text-ink-2 m-0">{t("emails.confirmSignIn")}</p>
        <a className={BACK} href={`/${locale}/account`}>
          {t("emails.toAccount")}
        </a>
      </Letter>
    );
  }
  const rows = [
    [t("emails.confirmAccount"), maskEmail(view.primary)],
    [t("emails.confirmAdding"), maskEmail(view.email)],
  ] as const;
  return (
    <Letter state="confirm">
      <h1 className={TITLE}>{t("emails.confirmTitle")}</h1>
      <dl className="border-rule m-0 grid border-y border-solid">
        {rows.map(([label, value]) => (
          <div className={MASK_ROW} key={label}>
            <dt className="text-ink-2 text-sm">{label}</dt>
            <dd className="text-ui m-0 font-bold [overflow-wrap:anywhere]">
              <bdi dir="ltr">{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
      <form action={confirmEmailAction.bind(null, locale)} className="contents">
        <input name="t" type="hidden" value={token} />
        <button
          className={buttonClass("primary", "md", "w-full")}
          type="submit"
        >
          {t("emails.confirmButton")}
        </button>
      </form>
    </Letter>
  );
}
