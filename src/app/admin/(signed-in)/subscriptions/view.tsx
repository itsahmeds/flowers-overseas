/**
 * @purpose The plan admin pages' shared pieces: the status chip, a delivery's state and a date
 * @spec 049
 */
import type { ReactElement } from "react";

import { adminT } from "@/modules/admin";
import { formatDate } from "@/modules/i18n";
import type {
  AdminPlanDelivery,
  AdminPlanStatus,
} from "@/modules/subscriptions";
import { AdminChip, type AdminChipTone } from "@/modules/ui/admin/AdminData";

export const PLANS_BASE = "/admin/subscriptions";

const TONE: Readonly<Record<AdminPlanStatus, AdminChipTone>> = {
  pending_payment: "warn",
  active: "ok",
  completed: "plain",
  cancelled: "bad",
  expired: "plain",
};

export function PlanStatusChip({
  status,
}: {
  readonly status: AdminPlanStatus;
}): ReactElement {
  return (
    <AdminChip tone={TONE[status]}>
      {adminT("admin.plan.status", { status })}
    </AdminChip>
  );
}

/** A delivery's state in words: its own status, or "Delivered" once its order is. */
export function deliveryState(delivery: AdminPlanDelivery): string {
  const state =
    delivery.order !== null &&
    ["delivered", "closed"].includes(delivery.order.projection)
      ? "delivered"
      : delivery.status;
  return adminT("admin.plan.state", { state });
}

/** A calendar day as the admin tables show it ("Sat, 6 Feb 2027"). */
export function planDay(date: string): string {
  return formatDate(new Date(`${date}T12:00:00Z`), "en", "dayMonthYear", "UTC");
}
