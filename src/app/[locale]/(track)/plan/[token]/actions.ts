"use server";

/**
 * The plan status page's one server action (spec 049 §2 "Cancelling"; AC-17; TASK-483): "Cancel
 * now" on the review. Thin glue: `confirmCancel()` re-resolves the token and cancels.
 */
import { notFound, redirect } from "next/navigation";

import { isLocaleCode } from "@/config/locales";
import { BoundLocaleSchema, BoundTokenSchema } from "@/lib/boundary";

import { tokenPath } from "../../track/[token]/track-hrefs";

import { confirmCancel } from "./plan-status";

export async function confirmPlanCancel(
  locale: string,
  token: string,
): Promise<void> {
  const code = BoundLocaleSchema.parse(locale);
  const link = BoundTokenSchema.parse(token);
  if (!isLocaleCode(code)) notFound();
  if (!(await confirmCancel(link))) notFound();
  redirect(`${tokenPath(code, "plan", link)}?cancel=done`);
}
