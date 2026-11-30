/**
 * The guest privacy page's two server actions (spec 018 §5.2 `requestGuestPrivacy`, AC-31;
 * TASK-345). Next checks the origin; `account.open` is re-checked.
 *
 *  - The form: T15 to an address we hold, nothing to any other, at most 3 links per address per
 *    hour (the core's send counter, scope `privacy`), and one 303 to `?state=sent` for every input.
 *  - The choice behind T15's link: the signed `privacy` token is verified again on the server;
 *    Download records a verified `export` request and queues it; Delete asks once
 *    (`?erase=confirm`), then records an `erase` request and queues it. An expired or forged link
 *    answers `?state=expired` and changes nothing.
 */
"use server";

import { notFound, redirect } from "next/navigation";
import { z } from "zod";

import { claimSend } from "@/lib/auth/send-limit";
import { logger } from "@/lib/logger";
import {
  customerEmailOf,
  GUEST_PRIVACY_SEND_LIMIT,
  openPrivacyLink,
  privacyEmailHash,
  recordPrivacyRequest,
  requestGuestPrivacy,
} from "@/modules/customers";
import { getMailer } from "@/modules/notifications";
import { renderPrivacyVerifyEmail } from "@/modules/notifications/emails";

import {
  accountLocale,
  accountOpen,
  asSystemPrivacy,
  enqueuePrivacyJob,
  privacyRequestPath,
} from "../_parts/account-request";

const BoundSchema = z.string().max(32).catch("");
const PostedFormSchema = z.instanceof(FormData).nullable().catch(null);
const EmailFieldSchema = z.string().max(320).catch("");
const ChoiceFormSchema = z
  .object({
    t: z.string().min(1).max(1024),
    kind: z.enum(["export", "erase"]),
    step: z.enum(["review", "confirm"]),
  })
  .strict();

async function openLocale(boundLocale: string) {
  const locale = accountLocale(BoundSchema.parse(boundLocale));
  if (locale === null || !(await accountOpen(locale))) notFound();
  return locale;
}

export async function guestPrivacyAction(
  boundLocale: string,
  form: FormData,
): Promise<never> {
  const locale = await openLocale(boundLocale);
  const path = privacyRequestPath(locale);
  const entry = EmailFieldSchema.parse(
    PostedFormSchema.parse(form)?.get("email"),
  );
  const origin = (process.env["NEXT_PUBLIC_SITE_URL"] ?? "").replace(
    /\/+$/u,
    "",
  );
  await requestGuestPrivacy(entry, {
    system: asSystemPrivacy,
    now: new Date(),
    claim: (email) =>
      claimSend(email, { scope: "privacy", limit: GUEST_PRIVACY_SEND_LIMIT }),
    send: async (email, token) => {
      const query = new URLSearchParams({ t: token }).toString();
      const message = renderPrivacyVerifyEmail({
        locale,
        link: `${origin}${path}?${query}`,
      });
      await getMailer().send({
        tag: "privacy_verify",
        to: email,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    },
  });
  logger.info({ outcome: "answered" }, "privacy.guest_requested");
  redirect(`${path}?state=sent`);
}

export async function guestChoiceAction(
  boundLocale: string,
  form: FormData,
): Promise<never> {
  const locale = await openLocale(boundLocale);
  const path = privacyRequestPath(locale);
  const posted = PostedFormSchema.parse(form);
  const parsed = ChoiceFormSchema.safeParse({
    t: posted?.get("t"),
    kind: posted?.get("kind"),
    step: posted?.get("step"),
  });
  const customerId = parsed.success ? openPrivacyLink(parsed.data.t) : null;
  if (!parsed.success || customerId === null) redirect(`${path}?state=expired`);
  const { t, kind, step } = parsed.data;
  if (kind === "erase" && step === "review") {
    redirect(
      `${path}?${new URLSearchParams({ t, erase: "confirm" }).toString()}`,
    );
  }
  const id = await asSystemPrivacy(async (db) => {
    const email = await customerEmailOf(db, customerId);
    if (email === null) return null;
    const request = await recordPrivacyRequest(db, {
      kind,
      customerId,
      emailHash: privacyEmailHash(email),
      channel: "email_link",
      now: new Date(),
    });
    return request.id;
  });
  if (id === null) redirect(`${path}?state=expired`);
  await enqueuePrivacyJob(
    kind === "export" ? "privacy.export" : "privacy.erase",
    id,
  );
  logger.info({ request_id: id, kind }, "privacy.guest_chosen");
  redirect(
    `${path}?state=${kind === "export" ? "export_pending" : "erase_received"}`,
  );
}
