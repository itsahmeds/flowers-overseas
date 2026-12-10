/**
 * @purpose POST /admin/countries/[iso2]/edit: save a country's delivery operations, switch its guide, or correct its VAT rate or supply model
 * @spec 012b
 *
 * Thin (`plan/01` §5): `requirePermission("country.edit")` is each action's first statement
 * (`country.status`, admin only, for the VAT rate and supply model, TASK-594), then the merged
 * command (`updateCountryOperations`, `setCorridorFlags`, `correctFiscalFields`, spec 012b §2.9,
 * AC-24), then a redirect that names the outcome (`./form.ts`). A refusal writes nothing; the query carries
 * outcome codes, field names and the four delivery values only, never the reason.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import {
  adminRequestId,
  correctFiscalFields,
  defaultCountryEditDeps,
  defaultFiscalFieldsDeps,
  requirePermission,
  setCorridorFlags,
  updateCountryOperations,
} from "@/modules/admin";

import { fiscalDraftFrom, postedFiscalInput } from "../fiscal";
import {
  draftFrom,
  fiscalRedirect,
  guidePublishedOf,
  guideRedirect,
  operationsInput,
  operationsRedirect,
} from "./form";

const Iso2Schema = z.string().regex(/^[A-Z]{2}$/u);

function iso2Of(formData: FormData): string {
  const code = Iso2Schema.safeParse(formData.get("iso2"));
  if (!code.success) redirect("/admin/countries");
  return code.data;
}

/** The command's actor: the signed-in user, this request, their roles. */
async function actorOf(session: {
  readonly userId: string;
  readonly roles: Awaited<ReturnType<typeof requirePermission>>["roles"];
}): Promise<{
  userId: string;
  requestId: string;
  roles: Awaited<ReturnType<typeof requirePermission>>["roles"];
}> {
  return {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
}

function reasonOf(formData: FormData): string {
  const value = formData.get("reason");
  return typeof value === "string" ? value : "";
}

/** The post, checked to be a form before any field is read; each field is judged by the command. */
const PostSchema = z.instanceof(FormData);

export async function saveCountryOperationsAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("country.edit");
  const posted = PostSchema.parse(formData);
  const iso2 = iso2Of(posted);
  const draft = draftFrom(posted);
  const result = await updateCountryOperations(
    await actorOf(session),
    { iso2, operations: operationsInput(draft), reason: reasonOf(posted) },
    await defaultCountryEditDeps(),
  );
  redirect(
    operationsRedirect(iso2, draft, result, posted.get("step") === "check"),
  );
}

export async function setCountryGuideAction(formData: FormData): Promise<void> {
  const session = await requirePermission("country.edit");
  const posted = PostSchema.parse(formData);
  const iso2 = iso2Of(posted);
  const guidePublished = guidePublishedOf(posted.get("guidePublished"));
  const result = await setCorridorFlags(
    await actorOf(session),
    { iso2, guidePublished, reason: reasonOf(posted) },
    await defaultCountryEditDeps(),
  );
  redirect(guideRedirect(iso2, guidePublished, result));
}

/** Correct a VAT rate or supply model already set: admin only, with a reason (TASK-594). */
export async function correctCountryFiscalAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("country.status");
  const posted = PostSchema.parse(formData);
  const iso2 = iso2Of(posted);
  const result = await correctFiscalFields(
    await actorOf(session),
    { iso2, ...postedFiscalInput(posted), reason: reasonOf(posted) },
    await defaultFiscalFieldsDeps(),
  );
  redirect(fiscalRedirect(iso2, fiscalDraftFrom(posted), result));
}
