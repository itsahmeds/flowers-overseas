/**
 * @purpose /admin/business-enquiries status move, guarded first (spec 048 AC-16)
 * @spec 048
 *
 * Thin (`plan/01` §5): `requirePermission("business.manage")` is the first statement, then one
 * command, `setBusinessEnquiryStatus`, then a redirect back to the enquiry naming the outcome. The
 * URL carries the row id and an outcome code, never a name or a reason.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { FormFieldsSchema } from "@/lib/boundary";
import { adminRequestId, requirePermission } from "@/modules/admin";
import {
  type StatusMoveResult,
  setBusinessEnquiryStatus,
} from "@/modules/business";

/** The outcome code the detail page reads from `?result=`. */
function resultCode(result: StatusMoveResult): string {
  if (result.ok) return "moved";
  switch (result.code) {
    case "BUSINESS_ENQUIRY_STATUS_ILLEGAL":
      return "illegal";
    case "BUSINESS_ENQUIRY_REASON_REQUIRED":
      return "reason";
    case "BUSINESS_ENQUIRY_NOT_FOUND":
      return "notFound";
    case "BUSINESS_ENQUIRY_INVALID":
      return "invalid";
  }
}

export async function moveBusinessEnquiryAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("business.manage");
  const fields = FormFieldsSchema.parse(formData);
  const text = (key: string): string => fields[key] ?? "";
  const id = z.uuid().safeParse(text("id"));
  if (!id.success) redirect("/admin/business-enquiries");
  const result = await setBusinessEnquiryStatus(
    { userId: session.userId, requestId: await adminRequestId() },
    { id: id.data, status: text("status"), reason: text("reason") },
  );
  redirect(`/admin/business-enquiries/${id.data}?result=${resultCode(result)}`);
}
