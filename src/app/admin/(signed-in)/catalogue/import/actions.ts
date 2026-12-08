"use server";
/**
 * @purpose POST actions of the bulk upload's check page: the reasons for its soft warnings, and Apply (012b AC-42, AC-43)
 * @spec 012b
 *
 * Spec 012b §14.4 (TASK-319): one reason per soft rule id per upload, stored on the import row
 * (`override_reasons`) for TASK-320's Apply to carry onto each audit row it covers. `catalogue.edit`
 * first; only a `previewed` import takes reasons. The redirect carries the outcome, never a reason.
 *
 * Apply (TASK-320, §14.5): `catalogue.edit` first, then `applyImport`, which runs under
 * `withAdminContext({ action: 'catalogue.import.apply' })` with the plan hash the page showed. The
 * redirect carries the outcome code and, for a refused row, its line, SKU and rule id: never a
 * cell value or the file's name.
 */
import { redirect } from "next/navigation";

import { FormFieldsSchema } from "@/lib/boundary";
import {
  adminRequestId,
  applyImport,
  requirePermission,
  saveImportReasons,
} from "@/modules/admin";

const PREFIX = "reason.";

export async function saveReasonsAction(formData: FormData): Promise<never> {
  const session = await requirePermission("catalogue.edit");
  const fields = FormFieldsSchema.parse(formData);
  const id = fields["importId"] ?? "";
  const reasons: Record<string, string> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!key.startsWith(PREFIX)) continue;
    if (value.trim() !== "") reasons[key.slice(PREFIX.length)] = value;
  }
  const saved = await saveImportReasons(
    {
      userId: session.userId,
      requestId: await adminRequestId(),
      roles: session.roles,
    },
    id,
    reasons,
  );
  redirect(
    `/admin/catalogue/import/${encodeURIComponent(id)}?outcome=warning&reasons=${saved.ok ? "saved" : "refused"}`,
  );
}

export async function applyImportAction(formData: FormData): Promise<never> {
  const session = await requirePermission("catalogue.edit");
  const fields = FormFieldsSchema.parse(formData);
  const id = fields["importId"] ?? "";
  const result = await applyImport(
    {
      userId: session.userId,
      requestId: await adminRequestId(),
      roles: session.roles,
    },
    { importId: id, planHash: fields["planHash"] ?? "" },
  );
  const query = new URLSearchParams({
    apply: result.ok ? "done" : result.reason,
  });
  if (!result.ok) {
    if (result.line !== undefined) query.set("line", String(result.line));
    if (result.sku !== undefined) query.set("sku", result.sku);
    if (result.why !== undefined) query.set("why", result.why);
  }
  redirect(
    `/admin/catalogue/import/${encodeURIComponent(id)}?${query.toString()}`,
  );
}
