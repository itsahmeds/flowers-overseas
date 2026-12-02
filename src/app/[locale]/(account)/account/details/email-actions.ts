/**
 * The details page's email and sign-in method actions (spec 018 §14 A-founder-2026-10-25a S.3
 * item 9, S.4, S.10; AC-68; TASK-416). Each re-checks the buyer session on the server (Next checks
 * the origin), works with JavaScript off, and answers one 303 back to "Your emails" with a state
 * code in the query, never an address.
 *
 *  - `addEmailAction`: `requestAddEmail` (Zod); a refusal writes nothing and sends nothing; a
 *    claim is followed by T19 through the core's send counter (scope `add_email`) and the global
 *    ceiling, and the answer is `sent` whether or not the counter let the mail go.
 *  - `removeEmailAction`: the added customer's `user_id` becomes null.
 *  - `disconnectProviderAction`: that provider's `accounts` row goes.
 *
 * Logs: `account.email.claim_sent`, `account.email.refused {reason}`, `account.email.removed`,
 * `account.provider.disconnected {provider}`; no address, token or name in any line.
 */
"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { buyerCapReached, getBuyerContext, signInHref } from "@/lib/auth/buyer";
import { claimSend } from "@/lib/auth/send-limit";
import { logger } from "@/lib/logger";
import {
  disconnectProvider,
  removeAddedEmail,
  requestAddEmail,
  SignInProviderSchema,
} from "@/modules/customers";
import { getMailer } from "@/modules/notifications";
import { renderAccountAddEmail } from "@/modules/notifications/emails";

import {
  accountLocale,
  accountOpen,
  asSystemEmails,
  detailsPath,
  emailConfirmPath,
} from "../_parts/account-request";

const BoundSchema = z.string().max(32).catch("");
const PostedFormSchema = z.instanceof(FormData).nullable().catch(null);
const FieldSchema = z.string().max(320).catch("");

/** The signed-in buyer and the page's locale, or the sign-in page; 404 with the account off. */
async function signedIn(boundLocale: string) {
  const locale = accountLocale(BoundSchema.parse(boundLocale));
  if (locale === null || !(await accountOpen(locale))) notFound();
  const context = await getBuyerContext();
  if (context === null) redirect(signInHref(locale, detailsPath(locale)));
  return { locale, context };
}

function back(locale: string, query: Record<string, string>): never {
  const search = new URLSearchParams(query).toString();
  redirect(`/${locale}/account/details?${search}#emails`);
}

function siteOrigin(): string {
  return (process.env["NEXT_PUBLIC_SITE_URL"] ?? "").replace(/\/+$/u, "");
}

export async function addEmailAction(
  boundLocale: string,
  form: FormData,
): Promise<never> {
  const { locale, context } = await signedIn(boundLocale);
  const email = FieldSchema.parse(PostedFormSchema.parse(form)?.get("email"));
  const outcome = await asSystemEmails((db) =>
    requestAddEmail(db, { userId: context.userId, email }, new Date()),
  );
  if (!outcome.ok) {
    logger.info({ reason: outcome.reason }, "account.email.refused");
    back(locale, { emails: outcome.reason });
  }
  const allowed =
    (await claimSend(outcome.email, { scope: "add_email" })) &&
    !(await buyerCapReached());
  if (allowed) {
    const query = new URLSearchParams({ t: outcome.token }).toString();
    const message = renderAccountAddEmail({
      locale,
      link: `${siteOrigin()}${emailConfirmPath(locale)}?${query}`,
    });
    await getMailer().send({
      tag: "account_add_email",
      to: outcome.email,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    logger.info({}, "account.email.claim_sent");
  } else {
    logger.info({ reason: "rate_limited" }, "account.email.refused");
  }
  back(locale, { emails: "sent" });
}

export async function removeEmailAction(
  boundLocale: string,
  form: FormData,
): Promise<never> {
  const { locale, context } = await signedIn(boundLocale);
  const customerId = z
    .uuid()
    .safeParse(PostedFormSchema.parse(form)?.get("customerId"));
  if (customerId.success) {
    const removed = await asSystemEmails((db) =>
      removeAddedEmail(db, context.userId, customerId.data),
    );
    if (removed) {
      logger.info({}, "account.email.removed");
      back(locale, { emails: "removed" });
    }
  }
  back(locale, {});
}

export async function disconnectProviderAction(
  boundLocale: string,
  form: FormData,
): Promise<never> {
  const { locale, context } = await signedIn(boundLocale);
  const provider = SignInProviderSchema.safeParse(
    PostedFormSchema.parse(form)?.get("provider"),
  );
  if (provider.success) {
    const gone = await asSystemEmails((db) =>
      disconnectProvider(db, context.userId, provider.data),
    );
    if (gone) {
      logger.info({ provider: provider.data }, "account.provider.disconnected");
      back(locale, { disconnected: provider.data });
    }
  }
  back(locale, {});
}
