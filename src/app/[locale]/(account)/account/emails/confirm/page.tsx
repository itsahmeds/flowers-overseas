/**
 * @purpose T19's link: add an email to the account, one button, uses nothing on open
 * @spec 018
 *
 * `/{locale}/account/emails/confirm?t=…` (spec 018 §14 A-founder-2026-10-25a S.4; AC-68;
 * `account-details-*` "Confirm"; TASK-416). The `GET` consumes nothing, so a mail scanner's or a
 * chat preview's fetch spends nothing. With the session of the user who asked: "Add this email to
 * your account?", both addresses masked, and one button whose `POST` (`./actions.ts`) adds it.
 * With no session or another user's: `account.emails.confirmSignIn` and a link to the account; the
 * token stays valid. A used, expired or malformed token: the line that says so and a link to Your
 * details. `strict-origin` below `/{locale}/account` (`accountHeaderRules()`), so the token never
 * leaves in a `Referer`. With `account.open` off for the locale: 404.
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { ReactElement } from "react";
import { z } from "zod";

import { getBuyerContext } from "@/lib/auth/buyer";
import {
  EmailClaimTokenSchema,
  type EmailClaimView,
  readEmailClaim,
} from "@/modules/customers";
import { transactionalMetadata } from "@/modules/seo";

import {
  accountLocale,
  accountOpen,
  asSystemEmails,
} from "../../_parts/account-request";
import { EmailConfirmView } from "./EmailConfirmView";

export const dynamic = "force-dynamic";

interface ConfirmParams {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const QuerySchema = z.object({ t: EmailClaimTokenSchema });

export async function generateMetadata({
  params,
}: ConfirmParams): Promise<Metadata> {
  const locale = accountLocale((await params).locale);
  if (locale === null) return {};
  const t = await getTranslations({ locale, namespace: "account" });
  return transactionalMetadata("trackOrder", t("emails.heading"));
}

export default async function EmailConfirmRoute({
  params,
  searchParams,
}: ConfirmParams): Promise<ReactElement> {
  const locale = accountLocale((await params).locale);
  if (locale === null) notFound();
  setRequestLocale(locale);
  if (!(await accountOpen(locale))) notFound();
  const parsed = QuerySchema.safeParse(await searchParams);
  const context = await getBuyerContext();
  const view: EmailClaimView = parsed.success
    ? await asSystemEmails((db) =>
        readEmailClaim(db, parsed.data.t, context?.userId ?? null, new Date()),
      )
    : { state: "invalid" };
  return EmailConfirmView({
    locale,
    view,
    token: parsed.success ? parsed.data.t : null,
  });
}
