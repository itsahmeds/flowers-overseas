/**
 * `account-privacy-*` (spec 018 §5.3 `account/privacy`, task 5; AC-29, AC-30; TASK-345): the
 * account frame with Privacy current, the H1 and its line, the state line once (`role="status"`),
 * two white letters (Download my data, Delete my account), each saying what it does and what is
 * kept, and the request history with status and due date, the ready file's link while it lasts.
 * Delete asks once in a native `<dialog>` with focus on Keep (a `GET` of the page). Forms are
 * server actions that work with JavaScript off. Every word from the catalogues.
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";

import type { LocaleCode } from "@/config/locales";
import type { PrivacyRequestRow } from "@/modules/customers";
import { formatDate } from "@/modules/i18n";
import { buttonClass } from "@/modules/ui/checkout/styles";

import { AccountShell } from "../_parts/AccountShell";
import { privacyPath } from "../_parts/account-request";
import { requestErasureAction, requestExportAction } from "./actions";

export type PrivacyState = "export_pending" | "erase_received" | "reverify";

const STATE_KEY = {
  export_pending: "privacy.exportPending",
  erase_received: "privacy.eraseReceived",
  reverify: "privacy.reverify",
} as const satisfies Record<PrivacyState, string>;

const CARD =
  "bg-card grid gap-[12px] rounded-(--radius-letter) px-[16px] py-[18px] shadow-(--shadow-letter) md:px-[30px] md:py-[24px]";

/** One history row as the page shows it; `downloadHref` while the file lasts. */
export interface PrivacyHistoryRow extends PrivacyRequestRow {
  readonly downloadHref: string | null;
}

export async function PrivacyView({
  locale,
  rows,
  state,
  confirming,
}: {
  readonly locale: LocaleCode;
  readonly rows: readonly PrivacyHistoryRow[];
  readonly state: PrivacyState | null;
  readonly confirming: boolean;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "account" });
  const day = (date: Date) => formatDate(date, locale, "dayMonth", "UTC");
  const exportAction = requestExportAction.bind(null, locale);
  const eraseAction = requestErasureAction.bind(null, locale);
  return (
    <AccountShell current="privacy" locale={locale}>
      <div
        className="grid gap-[22px]"
        data-fo-account="privacy"
        inert={confirming}
      >
        <div className="grid gap-[8px]">
          <h1 className="display text-2xl-fluid m-0 leading-[1.08] max-md:text-(length:--text-2xl-s)">
            {t("nav.privacy")}
          </h1>
          <p className="text-ink-2 m-0">{t("privacy.intro")}</p>
        </div>
        {state === null ? null : (
          <p
            className="text-ink m-0 font-bold"
            data-fo-privacy-state={state}
            role="status"
          >
            {t(STATE_KEY[state])}
          </p>
        )}
        <section aria-labelledby="privacy-export" className={CARD}>
          <h2
            className="display m-0 text-lg leading-[1.15]"
            id="privacy-export"
          >
            {t("privacy.exportTitle")}
          </h2>
          <p className="m-0">{t("privacy.exportBody")}</p>
          <form action={exportAction}>
            <button className={buttonClass("primary", "sm")} type="submit">
              {t("privacy.exportButton")}
            </button>
          </form>
        </section>
        <section aria-labelledby="privacy-erase" className={CARD}>
          <h2 className="display m-0 text-lg leading-[1.15]" id="privacy-erase">
            {t("privacy.eraseTitle")}
          </h2>
          <p className="m-0">{t("privacy.eraseBody")}</p>
          <form action={eraseAction}>
            <button
              className={buttonClass("ghost", "sm")}
              name="step"
              type="submit"
              value="review"
            >
              {t("privacy.eraseButton")}
            </button>
          </form>
        </section>
        <section aria-labelledby="privacy-history" className="grid gap-[12px]">
          <h2
            className="display m-0 text-lg leading-[1.15]"
            id="privacy-history"
          >
            {t("privacy.historyTitle")}
          </h2>
          {rows.length === 0 ? (
            <p className="text-ink-2 m-0">{t("privacy.empty")}</p>
          ) : (
            <ul className={`${CARD} m-0 list-none`}>
              {rows.map((row) => (
                <li
                  className="border-rule grid gap-[4px] border-b border-solid pb-[12px] last:border-b-0 last:pb-0"
                  data-fo-privacy-row={row.status}
                  key={row.id}
                >
                  <p className="m-0">
                    <b>{t("privacy.kind", { kind: row.kind })}</b>
                    {" · "}
                    {t("privacy.status", { status: row.status })}
                  </p>
                  <p className="text-ink-2 m-0 text-sm">
                    {t("privacy.asked", {
                      received: day(row.receivedAt),
                      due: day(row.dueAt),
                    })}
                  </p>
                  {row.downloadHref === null ||
                  row.exportExpiresAt === null ? null : (
                    <p className="m-0 text-sm">
                      {t("privacy.readyUntil", {
                        date: day(row.exportExpiresAt),
                      })}
                      {" · "}
                      <a
                        className="text-link underline"
                        href={row.downloadHref}
                      >
                        {t("privacy.download")}
                      </a>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {confirming ? (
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
              <form action={eraseAction} className="contents">
                <button
                  className={buttonClass("primary", "sm")}
                  name="step"
                  type="submit"
                  value="confirm"
                >
                  {t("privacy.eraseButton")}
                </button>
              </form>
              <form
                action={privacyPath(locale)}
                className="contents"
                method="get"
              >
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
    </AccountShell>
  );
}
