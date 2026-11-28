/**
 * The privacy page's two server actions (spec 018 §5.2 `requestExport`, `requestErasure`; AC-29,
 * AC-30; TASK-345). Each re-checks the buyer session and `account.open`; Next checks the origin.
 *
 *  - Download: one `privacy_request(kind = 'export')`, verified by the session, and the job;
 *    303 to `?state=export_pending`.
 *  - Delete: step `review` draws the confirm `<dialog>` (`?erase=confirm`); step `confirm` reads the
 *    `created_at` of this request's own session row. Signed in 15 minutes ago or more: a fresh
 *    sign-in link back to this page, nothing else changes, `?state=reverify`. Otherwise one
 *    `privacy_request(kind = 'erase')` and the job, `?state=erase_received`.
 *
 * No address, name or token in a URL or a log line.
 */
"use server";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import {
  buyerAuth,
  buyerSessionToken,
  getBuyerContext,
  signInHref,
} from "@/lib/auth/buyer";
import { logger } from "@/lib/logger";
import {
  privacyEmailHash,
  readAccountDetails,
  recordPrivacyRequest,
  sessionCreatedAt,
  signedInRecently,
} from "@/modules/customers";
import { getMailer } from "@/modules/notifications";
import { renderAccountSignInEmail } from "@/modules/notifications/emails/account-sign-in";

import {
  accountLocale,
  accountOpen,
  asCustomerAccount,
  asSystemPrivacy,
  enqueuePrivacyJob,
  privacyPath,
} from "../_parts/account-request";

const BoundSchema = z.string().max(32).catch("");
const PostedFormSchema = z.instanceof(FormData).nullable().catch(null);
const EraseFormSchema = z
  .object({ step: z.enum(["review", "confirm"]) })
  .strict();

/** The buyer of this request, on an open account page, or the 404 / sign-in answer. */
async function signedInBuyer(boundLocale: string) {
  const locale = accountLocale(BoundSchema.parse(boundLocale));
  if (locale === null || !(await accountOpen(locale))) notFound();
  const path = privacyPath(locale);
  const context = await getBuyerContext();
  if (context === null) redirect(signInHref(locale, path));
  const details = await readAccountDetails(
    asCustomerAccount(context),
    context.customerId,
  );
  if (details === null) redirect(signInHref(locale, path));
  return { locale, path, context, email: details.email };
}

/** Records one verified request from the account and returns its id. */
async function record(
  kind: "export" | "erase",
  customerId: string,
  email: string,
): Promise<string> {
  const { id } = await asSystemPrivacy((db) =>
    recordPrivacyRequest(db, {
      kind,
      customerId,
      emailHash: privacyEmailHash(email),
      channel: "account",
      now: new Date(),
    }),
  );
  return id;
}

export async function requestExportAction(boundLocale: string): Promise<never> {
  const { path, context, email } = await signedInBuyer(boundLocale);
  const id = await record("export", context.customerId, email);
  await enqueuePrivacyJob("privacy.export", id);
  logger.info({ request_id: id }, "privacy.export_requested");
  redirect(`${path}?state=export_pending`);
}

export async function requestErasureAction(
  boundLocale: string,
  form: FormData,
): Promise<never> {
  const { locale, path, context, email } = await signedInBuyer(boundLocale);
  const posted = PostedFormSchema.parse(form);
  const parsed = EraseFormSchema.safeParse({ step: posted?.get("step") });
  if (!parsed.success) redirect(path);
  if (parsed.data.step === "review") redirect(`${path}?erase=confirm`);
  const now = new Date();
  const token = buyerSessionToken((await headers()).get("cookie"));
  const createdAt =
    token === undefined
      ? null
      : await asSystemPrivacy((db) => sessionCreatedAt(db, token, now));
  if (createdAt === null || !signedInRecently(createdAt, now)) {
    const link = await buyerAuth.createSignInLink(context.userId, {
      callbackPath: path,
    });
    if (link !== null) {
      const message = renderAccountSignInEmail({ locale, link });
      await getMailer().send({
        tag: "buyer_sign_in",
        to: email,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    }
    logger.info({ outcome: "reverify" }, "privacy.erase_requested");
    redirect(`${path}?state=reverify`);
  }
  const id = await record("erase", context.customerId, email);
  await enqueuePrivacyJob("privacy.erase", id);
  logger.info({ request_id: id, outcome: "queued" }, "privacy.erase_requested");
  redirect(`${path}?state=erase_received`);
}
