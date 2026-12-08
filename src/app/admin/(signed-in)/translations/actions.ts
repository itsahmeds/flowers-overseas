/**
 * @purpose POST action of the translations queue: Approve or Request change through attest() (012b AC-33)
 * @spec 012b
 *
 * Thin (`plan/01` §5): `requirePermission("translation.attest")` first, then the form into
 * `reviewTranslation`, which records the decision through `attest()` only (spec 012b §2.9;
 * TASK-303) and hashes the text this deployment serves. The redirect names the outcome as a code
 * and keeps the reviewer's view; the note and the suggested text never travel in the URL.
 */
"use server";

import { redirect } from "next/navigation";

import { FormFieldsSchema } from "@/lib/boundary";
import {
  TranslationQuerySchema,
  adminRequestId,
  requirePermission,
  reviewTranslation,
} from "@/modules/admin";

function text(form: FormData, name: string): string {
  const value = FormFieldsSchema.parse(form)[name];
  return typeof value === "string" ? value : "";
}

/** One decision on one repository subject. */
export async function reviewTranslationAction(form: FormData): Promise<void> {
  const session = await requirePermission("translation.attest");
  const decision = text(form, "decision");
  const note = text(form, "note").trim();
  const suggestedText = text(form, "suggestedText");
  const result = await reviewTranslation(
    { userId: session.userId, requestId: await adminRequestId() },
    {
      kind: text(form, "kind"),
      ref: text(form, "ref"),
      locale: text(form, "locale"),
      decision,
      valueHash: text(form, "valueHash"),
      ...(note === "" ? {} : { note }),
      ...(suggestedText.trim() === "" ? {} : { suggestedText }),
    },
  );
  const view = TranslationQuerySchema.parse({
    locale: text(form, "locale"),
    kind: text(form, "kind"),
    status: text(form, "status"),
    page: text(form, "page"),
  });
  const query = new URLSearchParams({
    ...(view.locale === undefined ? {} : { locale: view.locale }),
    ...(view.kind === undefined ? {} : { kind: view.kind }),
    ...(view.status === undefined ? {} : { status: view.status }),
    page: String(view.page),
    ...(result.ok
      ? { result: decision }
      : { result: "refused", reason: result.reason }),
  });
  redirect(`/admin/translations?${query.toString()}`);
}
