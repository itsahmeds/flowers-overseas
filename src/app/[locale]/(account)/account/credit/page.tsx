/**
 * @purpose The buyer's store credit: balances, every grant and the referral counts
 * @spec 050
 *
 * `/{locale}/account/credit` (spec 050 §5.3, §5.4; AC-7, AC-41, AC-45; TASK-486;
 * `account-credit-*`). Signed in only (`requireBuyerContext`), SSR per request; `next.config.ts`'s
 * account rules add `noindex, nofollow`, `private, no-store` and `strict-origin`, and `robots.txt`
 * disallows `/*\/account/`. Reads the buyer's own grants and counts only: never a friend's name,
 * email, phone, order or recipient. Credit already granted stays visible with the programme off.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { requireBuyerContext } from "@/lib/auth/buyer";
import { withExecutor } from "@/modules/orders";
import { accountShareOffer, creditSummary } from "@/modules/referrals";
import { CreditPageView } from "@/modules/referrals/ui/CreditViews";
import { transactionalMetadata } from "@/modules/seo";

import {
  accountLocale,
  accountOpen,
  creditModes,
  creditPath,
} from "../_parts/account-request";
import { AccountShell } from "../_parts/AccountShell";

export const dynamic = "force-dynamic";

interface CreditParams {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: CreditParams): Promise<Metadata> {
  const locale = accountLocale((await params).locale);
  if (locale === null) return {};
  const t = await getTranslations({ locale, namespace: "account.credit" });
  return transactionalMetadata("trackOrder", t("title"));
}

export default async function AccountCreditRoute({
  params,
}: CreditParams): Promise<ReactElement> {
  const locale = accountLocale((await params).locale);
  if (locale === null) notFound();
  setRequestLocale(locale);
  if (!(await accountOpen(locale))) notFound();
  const context = await requireBuyerContext(locale, creditPath(locale));
  const { credit, offer } = await withExecutor(
    undefined,
    "referrals.account_credit",
    async (executor) => {
      const summary = await creditSummary(executor, {
        customerId: context.customerId,
        modes: creditModes(),
        now: new Date(),
      });
      return {
        credit: summary,
        offer:
          summary.grants.length === 0
            ? await accountShareOffer(executor, context.customerId)
            : null,
      };
    },
  );
  return (
    <AccountShell current="credit" locale={locale}>
      <CreditPageView
        credit={credit}
        emptyAmount={offer?.reward ?? null}
        locale={locale}
      />
    </AccountShell>
  );
}
