/**
 * @purpose The business enquiry pages' shared pieces: the status chip and a destination's name
 * @spec 048
 */
import type { ReactElement } from "react";

import { adminT } from "@/modules/admin";
import type { BusinessEnquiryStatus } from "@/modules/business";
import { formatRegionName } from "@/modules/i18n";
import { AdminChip, type AdminChipTone } from "@/modules/ui/admin/AdminData";

const TONE: Readonly<Record<BusinessEnquiryStatus, AdminChipTone>> = {
  new: "sky",
  contacted: "warn",
  won: "ok",
  lost: "plain",
  spam: "bad",
};

export function BusinessStatusChip({
  status,
}: {
  readonly status: BusinessEnquiryStatus;
}): ReactElement {
  return (
    <AdminChip tone={TONE[status]}>
      {adminT("admin.business.status", { status })}
    </AdminChip>
  );
}

/** A stored destination: a country's English name, or "Somewhere else". */
export function destinationName(code: string): string {
  return /^[A-Z]{2}$/u.test(code)
    ? formatRegionName(code, "en")
    : adminT("admin.business.other");
}
