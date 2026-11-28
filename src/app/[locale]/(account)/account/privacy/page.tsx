/**
 * @purpose The buyer's privacy page: download my data, delete my account, the request history
 * @spec 018
 *
 * `/{locale}/account/privacy` (`account-privacy-*`; spec 018 §5.3 task 5, §14 C.13; AC-29, AC-30,
 * AC-25 as amended, AC-34; TASK-345). Without a buyer session: 303 to `/{locale}/account` with
 * this path as the return path. The history is read under the buyer's `customer` context (RLS).
 * `?erase=confirm` draws the delete dialog; `?state=` one of the three lines. With `account.open`
 * off: 404.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";
import { z } from "zod";

import { requireBuyerContext } from "@/lib/auth/buyer";
import { exportLinkToken, readPrivacyRequests } from "@/modules/customers";
import { transactionalMetadata } from "@/modules/seo";

import {
  accountLocale,
  accountOpen,
  asCustomerAccount,
  privacyPath,
} from "../_parts/account-request";
import { type PrivacyHistoryRow, PrivacyView } from "./PrivacyView";

export const dynamic = "force-dynamic";

interface PrivacyParams {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const QuerySchema = z.object({
  erase: z.enum(["confirm"]).nullable().catch(null).default(null),
  state: z
    .enum(["export_pending", "erase_received", "reverify"])
    .nullable()
    .catch(null)
    .default(null),
});

export async function generateMetadata({
  params,
}: PrivacyParams): Promise<Metadata> {
  const locale = accountLocale((await params).locale);
  if (locale === null) return {};
  const t = await getTranslations({ locale, namespace: "account" });
  return transactionalMetadata("trackOrder", t("nav.privacy"));
}

export default async function AccountPrivacyRoute({
  params,
  searchParams,
}: PrivacyParams): Promise<ReactElement> {
  const locale = accountLocale((await params).locale);
  if (locale === null) notFound();
  setRequestLocale(locale);
  if (!(await accountOpen(locale))) notFound();
  const context = await requireBuyerContext(locale, privacyPath(locale));
  const now = new Date();
  const rows: PrivacyHistoryRow[] = (
    await readPrivacyRequests(asCustomerAccount(context), context.customerId)
  ).map((row) => ({
    ...row,
    downloadHref:
      row.exportExpiresAt !== null && row.exportExpiresAt > now
        ? `${privacyPath(locale)}/export?${new URLSearchParams({
            t: exportLinkToken(row.id, row.exportExpiresAt),
          }).toString()}`
        : null,
  }));
  const query = QuerySchema.parse(await searchParams);
  return (
    <PrivacyView
      confirming={query.erase === "confirm"}
      locale={locale}
      rows={rows}
      state={query.state}
    />
  );
}
