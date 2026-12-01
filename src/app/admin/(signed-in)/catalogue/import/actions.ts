"use server";
/**
 * @purpose POST action of the bulk upload's check page: the reasons for its soft warnings (012b AC-42)
 * @spec 012b
 *
 * Spec 012b §14.4 (TASK-319): one reason per soft rule id per upload, stored on the import row
 * (`override_reasons`) for TASK-320's Apply to carry onto each audit row it covers. `catalogue.edit`
 * first; only a `previewed` import takes reasons. The redirect carries the outcome, never a reason.
 */
import { redirect } from "next/navigation";

import {
  adminRequestId,
  requirePermission,
  saveImportReasons,
} from "@/modules/admin";

const PREFIX = "reason.";

export async function saveReasonsAction(formData: FormData): Promise<never> {
  const session = await requirePermission("catalogue.edit");
  const id = String(formData.get("importId") ?? "");
  const reasons: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith(PREFIX) || typeof value !== "string") continue;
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
