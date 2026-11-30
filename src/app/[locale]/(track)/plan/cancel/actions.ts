"use server";

/**
 * The public cancel page's one server action (spec 049 §2 "Cancelling"; AC-20; TASK-483). Thin
 * glue over `public-cancel.ts`: honeypot, limit, then the same receipt for every pair.
 */
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";

import { isLocaleCode } from "@/config/locales";
import { routableLocale } from "@/modules/i18n";

import {
  PLAN_CANCEL_HONEYPOT,
  cancelPagePath,
  claimCancel,
  runPublicCancel,
} from "./public-cancel";

const BoundLocaleSchema = z.string().max(16).catch("");
const FormSchema = z.instanceof(FormData).nullable().catch(null);
const EmailSchema = z.string().trim().pipe(z.email().max(254));

export async function submitPlanCancel(
  locale: string,
  form: FormData,
): Promise<never> {
  const code = routableLocale(BoundLocaleSchema.parse(locale))?.code;
  if (code === undefined || !isLocaleCode(code)) redirect("/");
  const data = FormSchema.parse(form);
  const honeypot = data?.get(PLAN_CANCEL_HONEYPOT);
  if (typeof honeypot === "string" && honeypot !== "") {
    redirect(cancelPagePath(code, "done"));
  }
  const email = EmailSchema.safeParse(data?.get("email"));
  if (email.success && !(await claimCancel(email.data))) {
    redirect(cancelPagePath(code, "limited"));
  }
  // The posted fields; `cancelByReference` parses them after the answer, so a field that does not
  // parse gets the same receipt as any other. The reason is not stored or logged.
  const input = {
    reference: data?.get("reference") ?? null,
    email: data?.get("email") ?? null,
  };
  after(() => runPublicCancel(input));
  redirect(cancelPagePath(code, "done"));
}
