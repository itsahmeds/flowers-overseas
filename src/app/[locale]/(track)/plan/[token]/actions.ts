"use server";

/**
 * The plan status page's one server action (spec 049 §2 "Cancelling"; AC-17; TASK-483): "Cancel
 * now" on the review. Thin glue: `confirmCancel()` re-resolves the token and cancels.
 */
import { notFound, redirect } from "next/navigation";

import { isLocaleCode } from "@/config/locales";
import { localePath } from "@/modules/i18n";

import { confirmCancel } from "./plan-status";

export async function confirmPlanCancel(
  locale: string,
  token: string,
): Promise<void> {
  if (!isLocaleCode(locale)) notFound();
  if (!(await confirmCancel(token))) notFound();
  redirect(`${localePath(locale, "home", "plan", token)}?cancel=done`);
}
