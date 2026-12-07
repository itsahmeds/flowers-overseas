/**
 * @purpose POST /admin/countries/[iso2]/edit: save a country's delivery operations or switch its guide
 * @spec 012b
 *
 * Thin (`plan/01` §5): `requirePermission("country.edit")` is each action's first statement, then
 * the merged command (`updateCountryOperations`, `setCorridorFlags`, spec 012b §2.9, AC-24), then
 * a redirect that names the outcome (`./form.ts`). A refusal writes nothing; the query carries
 * outcome codes, field names and the four delivery values only, never the reason.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import {
  adminRequestId,
  defaultCountryEditDeps,
  requirePermission,
  setCorridorFlags,
  updateCountryOperations,
} from "@/modules/admin";

import {
  draftFrom,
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

function reasonOf(formData: FormData): string {
  const value = formData.get("reason");
  return typeof value === "string" ? value : "";
}

async function actorOf(): Promise<{
  userId: string;
  requestId: string;
  roles: Awaited<ReturnType<typeof requirePermission>>["roles"];
}> {
  const session = await requirePermission("country.edit");
  return {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
}

export async function saveCountryOperationsAction(
  formData: FormData,
): Promise<void> {
  const actor = await actorOf();
  const iso2 = iso2Of(formData);
  const draft = draftFrom(formData);
  const result = await updateCountryOperations(
    actor,
    { iso2, operations: operationsInput(draft), reason: reasonOf(formData) },
    await defaultCountryEditDeps(),
  );
  redirect(
    operationsRedirect(iso2, draft, result, formData.get("step") === "check"),
  );
}

export async function setCountryGuideAction(formData: FormData): Promise<void> {
  const actor = await actorOf();
  const iso2 = iso2Of(formData);
  const guidePublished = guidePublishedOf(formData.get("guidePublished"));
  const result = await setCorridorFlags(
    actor,
    { iso2, guidePublished, reason: reasonOf(formData) },
    await defaultCountryEditDeps(),
  );
  redirect(guideRedirect(iso2, guidePublished, result));
}
