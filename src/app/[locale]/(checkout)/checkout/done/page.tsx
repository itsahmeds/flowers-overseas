/**
 * `/{locale}/checkout/done` (spec 010 §2 "Confirmation", §6; AC-29, AC-30, AC-46, AC-68;
 * TASK-206). Thin: `confirmationFor()` reads the purchase the `fo_checkout` cookie leads to (no
 * token in the URL) and `ConfirmationPage` draws the state registered for its orders' mode, or
 * "no longer available" with status 200 and no order data. The query carries only spec 018's
 * cancel step (`cancelUiStateFrom`, TASK-340), never an id. `no-store`, `noindex, nofollow`, no
 * canonical, hreflang or JSON-LD.
 */
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";

import { isLocaleCode } from "@/config/locales";
import {
  CHECKOUT_COOKIE_NAME,
  confirmationFor,
  isDraftToken,
} from "@/modules/checkout";
import { CHECKOUT_MAIN } from "@/modules/ui/checkout";
import { TRANSACTIONAL_ROBOTS_META, unlistedPageMetadata } from "@/modules/seo";

import { SimplePageAnalytics } from "../../../page-analytics";
import { ConfirmationPage } from "../../_views/ConfirmationView";
// Spec 013 §5.3 (TASK-263): registers the `test` and `live` states with spec 010's seam.
import "../../_views/PaymentConfirmation";
import { accountNudgeSentFrom } from "./account-nudge";
import { cancelUiStateFrom } from "./buyer-cancel";

export const dynamic = "force-dynamic";
export const revalidate = 0;

interface DoneParams {
  readonly params: Promise<{ locale: string }>;
  /**
   * Spec 018's cancel step (`?cancel=review|refused&line=N`, TASK-340) and the account nudge's
   * sent state (`?account=sent`, TASK-555); nothing else is read.
   */
  readonly searchParams?: Promise<
    Record<string, string | string[] | undefined>
  >;
}

export async function generateMetadata({
  params,
}: DoneParams): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocaleCode(locale)) return { robots: TRANSACTIONAL_ROBOTS_META };
  const t = await getTranslations({ locale, namespace: "checkout" });
  return unlistedPageMetadata(t("summary.title"));
}

export default async function CheckoutDonePage({
  params,
  searchParams,
}: DoneParams): Promise<ReactElement> {
  const { locale } = await params;
  if (!isLocaleCode(locale)) notFound();
  setRequestLocale(locale);
  const value = (await cookies()).get(CHECKOUT_COOKIE_NAME)?.value ?? null;
  const confirmation = await confirmationFor(
    isDraftToken(value) ? value : null,
  );
  const query = (await searchParams) ?? {};
  return (
    <main className={CHECKOUT_MAIN} id="main">
      <ConfirmationPage
        cancel={cancelUiStateFrom(query)}
        confirmation={confirmation}
        locale={locale}
        nudgeSent={accountNudgeSentFrom(query)}
      />
      <SimplePageAnalytics locale={locale} pageType="checkout_done" />
    </main>
  );
}
