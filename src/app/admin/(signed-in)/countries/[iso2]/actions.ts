/**
 * @purpose POST /admin/countries/[iso2]: the go-live flip, back to demo, and the two go-live fiscal fields
 * @spec 012b
 *
 * Thin (`plan/01` §5): `requirePermission("country.status")` is each action's first statement,
 * then the command (`setCountryStatus`, `setGoLiveFiscalFields`, spec 012b §2.8, AC-25, §14
 * A-orchestrator-2026-10-20a; TASK-300), then a redirect that names the outcome. A refusal writes
 * nothing. The query carries outcome codes, field names, public paths and the fiscal draft as typed
 * (a percentage and a supply model, TASK-594) only; the typed code and the reason never travel back.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { FormFieldsSchema } from "@/lib/boundary";
import {
  type FiscalFieldsResult,
  adminRequestId,
  defaultCountryStatusDeps,
  defaultFiscalFieldsDeps,
  requirePermission,
  setCountryStatus,
  setGoLiveFiscalFields,
} from "@/modules/admin";

import {
  fiscalDraftFrom,
  fiscalDraftParams,
  postedFiscalInput,
} from "./fiscal";

const Iso2Schema = z.string().regex(/^[A-Z]{2}$/u);

/** The post, checked to be a form before any field is read; each field is judged by the command. */
const PostSchema = z.instanceof(FormData);

function text(formData: FormData, name: string): string | undefined {
  const value = FormFieldsSchema.parse(formData)[name];
  return typeof value === "string" ? value : undefined;
}

function pageOf(iso2: string | undefined): string {
  const code = Iso2Schema.safeParse(iso2);
  return code.success ? `/admin/countries/${code.data}` : "/admin/countries";
}

export async function flipCountryStatusAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("country.status");
  const actor = {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
  const iso2 = text(formData, "iso2");
  const confirmCode = text(formData, "confirmCode");
  const result = await setCountryStatus(
    actor,
    {
      iso2,
      from: text(formData, "from"),
      to: text(formData, "to"),
      ...(confirmCode === undefined ? {} : { confirmCode }),
    },
    await defaultCountryStatusDeps(actor),
  );
  const params = new URLSearchParams();
  if (result.ok) {
    params.set("result", result.status);
    if (result.publish.kind !== "notNeeded") {
      params.set("publish", result.publish.kind);
    }
    if (result.publish.kind === "notStarted") {
      params.set("code", result.publish.code);
    }
  } else {
    params.set("result", result.reason);
    for (const reason of result.reasons ?? []) params.append("reason", reason);
  }
  redirect(`${pageOf(iso2)}?${params.toString()}`);
}

export async function saveFiscalFieldsAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("country.status");
  const actor = {
    userId: session.userId,
    requestId: await adminRequestId(),
    roles: session.roles,
  };
  const posted = PostSchema.parse(formData);
  const iso2 = text(posted, "iso2");
  const result = await setGoLiveFiscalFields(
    actor,
    {
      iso2,
      ...postedFiscalInput(posted),
      reason: text(posted, "reason") ?? "",
    },
    await defaultFiscalFieldsDeps(),
  );
  redirect(`${pageOf(iso2)}?${fiscalOutcome(posted, result).toString()}`);
}

/**
 * The go-live save's outcome as a query: a reason refused alone brings the confirm step back
 * with the draft as typed (the reason never travels); any other refusal echoes the draft into the
 * form with the refused fields named.
 */
function fiscalOutcome(
  formData: FormData,
  result: FiscalFieldsResult,
): URLSearchParams {
  if (result.ok) return new URLSearchParams({ fiscal: "saved" });
  const params =
    result.reason === "invalid"
      ? fiscalDraftParams(fiscalDraftFrom(formData))
      : new URLSearchParams();
  if (
    result.reason === "invalid" &&
    result.fields.length > 0 &&
    result.fields.every((field) => field === "reason")
  ) {
    params.set("fiscalStep", "check");
  }
  params.set("fiscal", result.reason);
  if ("fields" in result) {
    for (const field of result.fields) params.append("field", field);
  }
  return params;
}
