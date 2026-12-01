/**
 * @purpose The account's store credit: the summary card and the grants table
 * @spec 050
 *
 * Spec 050 §5.3 "Account home", "`/{locale}/account/credit`", §7; AC-7, AC-41 (TASK-486;
 * `account-credit-*` `.gr-credit`, `.gr-counts`, `.gr-tbl`). Server components. Balances and grant
 * amounts are transaction money, so they keep their minor digits; dates are `formatDate` in UTC
 * (the use-by is the UTC day before `expires_at`, §5.2). States are words, never colour alone.
 * Nothing here can name a friend: the summary carries counts only.
 */
import { getTranslations } from "next-intl/server";
import type { ReactElement } from "react";

import type { LocaleCode } from "@/config/locales";
import { formatDate, formatMoney } from "@/modules/i18n";

import type { CreditSummary, GrantState, OfferMoney } from "../surfaces";

/** The last UTC instant credit can be used: the day before `expiresAt` (AC-34). */
export function lastUseDay(expiresAt: Date): Date {
  return new Date(expiresAt.getTime() - 1);
}

const day = (date: Date, locale: LocaleCode) =>
  formatDate(date, locale, "longDate", "UTC");

const CARD =
  "bg-card rounded-field grid gap-[14px] p-[20px] shadow-[inset_0_0_0_1px_var(--color-rule)] md:p-[24px]";

const STATE_KEY = {
  available: "state.available",
  used: "state.used",
  expired: "state.expired",
  removed: "state.removed",
} as const satisfies Record<GrantState, string>;

const STATE_CLASS: Record<GrantState, string> = {
  available: "bg-(--color-leaf-wash) text-ink",
  used: "bg-(--color-sage-wash) text-ink",
  expired: "bg-(--color-paper-3) text-ink-2",
  removed: "bg-(--color-paper-3) text-ink-2",
};

async function Counts({
  credit,
  locale,
}: {
  readonly credit: CreditSummary;
  readonly locale: LocaleCode;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "account.credit" });
  return (
    <p className="text-ink-2 m-0 flex flex-wrap gap-x-[24px] gap-y-[8px] text-sm">
      {credit.waiting > 0 ? (
        <span>{t("waiting", { count: credit.waiting })}</span>
      ) : null}
      <span>{t("rewardsLeft", { count: credit.rewardsLeft })}</span>
    </p>
  );
}

async function Balances({
  credit,
  locale,
}: {
  readonly credit: CreditSummary;
  readonly locale: LocaleCode;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "account.credit" });
  return (
    <>
      {credit.balances.map((balance) => (
        <div
          className="flex flex-wrap items-baseline justify-between gap-x-[24px] gap-y-[8px]"
          data-fo-credit-balance={balance.available.currency}
          key={balance.available.currency}
        >
          <p className="text-ui m-0">
            {t.rich("available", {
              amount: formatMoney(balance.available, locale),
              b: (chunks) => (
                <strong className="font-display text-xl font-(--font-weight-display) tabular-nums">
                  {chunks}
                </strong>
              ),
            })}
          </p>
          <p className="text-ink-2 m-0 text-sm leading-(--line-height-tight)">
            {t("useBy", { date: day(lastUseDay(balance.useBy), locale) })}
          </p>
        </div>
      ))}
    </>
  );
}

/** The account home's card: shown only while some credit is available (§5.3 "none: no card"). */
export async function CreditSummaryCard({
  credit,
  locale,
  href,
}: {
  readonly credit: CreditSummary;
  readonly locale: LocaleCode;
  readonly href: string;
}): Promise<ReactElement | null> {
  if (credit.balances.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "account.credit" });
  const [balances, counts] = await Promise.all([
    Balances({ credit, locale }),
    Counts({ credit, locale }),
  ]);
  return (
    <section aria-labelledby="credit-h" className={CARD} data-fo-credit-card="">
      <h2 className="display m-0 text-lg leading-[1.15]" id="credit-h">
        {t("title")}
      </h2>
      {balances}
      {counts}
      <p className="m-0">
        <a
          className="text-link text-ui underline underline-offset-[4px]"
          href={href}
        >
          {t("see")}
        </a>
      </p>
    </section>
  );
}

/** `/{locale}/account/credit`'s body: the summary, then every grant (AC-7). */
export async function CreditPageView({
  credit,
  locale,
  emptyAmount,
}: {
  readonly credit: CreditSummary;
  readonly locale: LocaleCode;
  /** The reward the empty sentence names, whole (`wholeAmount: 'short'`); null hides it. */
  readonly emptyAmount: OfferMoney | null;
}): Promise<ReactElement> {
  const t = await getTranslations({ locale, namespace: "account.credit" });
  const [balances, counts] = await Promise.all([
    Balances({ credit, locale }),
    Counts({ credit, locale }),
  ]);
  const TH =
    "border-rule text-ink-3 border-b border-solid py-[10px] pe-[12px] text-start text-xs font-bold tracking-[0.1em] uppercase";
  const TD =
    "border-rule border-b border-solid py-[14px] pe-[12px] align-baseline";
  return (
    <div className="grid gap-[22px]" data-fo-account="credit">
      <h1 className="display text-3xl-fluid m-0 leading-[1.08]">
        {t.rich("pageTitle", { em: (chunks) => <em>{chunks}</em> })}
      </h1>
      {credit.grants.length === 0 ? (
        <div className={CARD} data-fo-credit-empty="">
          <p className="text-ink-2 m-0">
            {emptyAmount === null
              ? t("emptyPlain")
              : t("empty", {
                  amount: formatMoney(emptyAmount, locale, {
                    wholeAmount: "short",
                  }),
                })}
          </p>
        </div>
      ) : (
        <>
          <div className={CARD}>
            {balances}
            {counts}
          </div>
          <div className={`${CARD} overflow-x-auto`}>
            <table
              className="text-ui w-full border-collapse"
              data-fo-credit-table=""
            >
              <thead>
                <tr>
                  <th className={`${TH} text-end`} scope="col">
                    {t("column.amount")}
                  </th>
                  <th className={`${TH} text-end`} scope="col">
                    {t("column.remaining")}
                  </th>
                  <th className={TH} scope="col">
                    {t("column.added")}
                  </th>
                  <th className={TH} scope="col">
                    {t("column.useBy")}
                  </th>
                  <th className={TH} scope="col">
                    {t("column.state")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {credit.grants.map((grant) => {
                  const gone =
                    grant.state === "expired" || grant.state === "removed";
                  return (
                    <tr
                      className={gone ? "text-ink-3" : undefined}
                      data-fo-credit-grant={grant.state}
                      key={grant.id}
                    >
                      <td className={`${TD} text-end tabular-nums`}>
                        {formatMoney(grant.amount, locale)}
                      </td>
                      <td className={`${TD} text-end tabular-nums`}>
                        {formatMoney(grant.remaining, locale)}
                      </td>
                      <td className={TD}>{day(grant.grantedAt, locale)}</td>
                      <td className={TD}>
                        {day(lastUseDay(grant.expiresAt), locale)}
                      </td>
                      <td className={TD}>
                        <span
                          className={`inline-block rounded-full px-[10px] py-[3px] text-sm ${STATE_CLASS[grant.state]}`}
                        >
                          {t(STATE_KEY[grant.state])}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
