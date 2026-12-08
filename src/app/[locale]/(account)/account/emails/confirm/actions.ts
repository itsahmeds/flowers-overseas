/**
 * The add-email confirm page's one server action (spec 018 §14 A-founder-2026-10-25a S.4, S.10;
 * AC-68; TASK-416): the `POST` of T19's link. The session is re-checked on the server and Next
 * checks the origin. Only the session of the user who asked may use the token, once, within its
 * hour, in one `system` transaction (`confirmEmailClaim`). Added, taken or full: back to "Your
 * emails" with the state code. No session, another user's, or a spent token: back to the link's
 * page, which says what to do; nothing is used up.
 *
 * Logs `account.email.added` and `account.email.refused {reason}`; never the address or the token.
 */
"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { getBuyerContext } from "@/lib/auth/buyer";
import { logger } from "@/lib/logger";
import { confirmEmailClaim, EmailClaimTokenSchema } from "@/modules/customers";

import {
  accountLocale,
  accountOpen,
  asSystemEmails,
  emailConfirmPath,
} from "../../_parts/account-request";

const BoundSchema = z.string().max(32).catch("");
const PostedFormSchema = z.instanceof(FormData).nullable().catch(null);

export async function confirmEmailAction(
  boundLocale: string,
  form: FormData,
): Promise<never> {
  const locale = accountLocale(BoundSchema.parse(boundLocale));
  if (locale === null || !(await accountOpen(locale))) notFound();
  const token = EmailClaimTokenSchema.safeParse(
    PostedFormSchema.parse(form)?.get("t"),
  );
  if (!token.success) redirect(`/${locale}/account/details#emails`);
  const page = `${emailConfirmPath(locale)}?${new URLSearchParams({ t: token.data }).toString()}`;
  const context = await getBuyerContext();
  if (context === null) redirect(page);
  const outcome = await asSystemEmails((db) =>
    confirmEmailClaim(db, token.data, context.userId, new Date()),
  );
  if (outcome === "sign_in" || outcome === "invalid") redirect(page);
  if (outcome === "added") {
    logger.info({}, "account.email.added");
  } else {
    logger.info({ reason: outcome }, "account.email.refused");
  }
  redirect(`/${locale}/account/details?emails=${outcome}#emails`);
}
