/**
 * @purpose The alert pages' shared pieces: severity badge, status chip, title, subject, act-by
 * @spec 025
 *
 * Spec 025 §5.3 (TASK-490), artboards `admin-alerts-*` and `admin-alert-detail-*`. Severity is a
 * text badge (P1, P2, P3) and colour is extra; the row's accessible name starts with it (AC-37).
 * Times are in the viewer's zone; an order's act-by adds the destination's own time
 * (`admin.alerts.message.actByTwoZones`). The order reference is ASCII inside `<bdi>`.
 */
import type { ReactElement } from "react";

import { type AdminAlertRow, adminT } from "@/modules/admin";
import { formatDate } from "@/modules/i18n";
import { type OpsTranslate, alertTitleKey } from "@/modules/ops";
import { orderReference } from "@/modules/orders";
import { AdminChip, type AdminChipTone } from "@/modules/ui/admin/AdminData";

/** The catalogue read by a registry name or a component code (keys the registry owns). */
const registryT = adminT as unknown as OpsTranslate;

const SEVERITY_TONE: Readonly<
  Record<AdminAlertRow["severity"], AdminChipTone>
> = { P1: "bad", P2: "warn", P3: "plain" };

const STATUS_TONE: Readonly<Record<AdminAlertRow["status"], AdminChipTone>> = {
  open: "ink",
  acknowledged: "sky",
  resolved: "ok",
};

export function SeverityBadge({
  severity,
}: {
  readonly severity: AdminAlertRow["severity"];
}): ReactElement {
  return <AdminChip tone={SEVERITY_TONE[severity]}>{severity}</AdminChip>;
}

export function statusLabel(status: AdminAlertRow["status"]): string {
  return adminT(`admin.alerts.status.${status}`);
}

export function AlertStatusChip({
  status,
}: {
  readonly status: AdminAlertRow["status"];
}): ReactElement {
  return (
    <AdminChip tone={STATUS_TONE[status]}>{statusLabel(status)}</AdminChip>
  );
}

/** The registry title, `[TEST] ` first for a test-mode order. */
export function alertTitle(row: Pick<AdminAlertRow, "name" | "mode">): string {
  const title = registryT(alertTitleKey(row.name));
  return row.mode === "test"
    ? `${adminT("admin.alerts.testMarker")} ${title}`
    : title;
}

/** The order reference, or the component's name. */
export function alertSubject(
  row: Pick<AdminAlertRow, "orderId" | "component">,
): string {
  if (row.orderId !== null) return orderReference(row.orderId);
  return registryT(`admin.alerts.component.${row.component ?? "alerts"}`);
}

export function AlertSubject({
  row,
}: {
  readonly row: Pick<AdminAlertRow, "orderId" | "component">;
}): ReactElement {
  return row.orderId === null ? (
    <>{alertSubject(row)}</>
  ) : (
    <bdi className="tabular-nums">{alertSubject(row)}</bdi>
  );
}

/** `1 Dec, 16:13` in `zone`. */
export function when(at: Date, zone: string): string {
  return formatDate(at, "en", "dayMonthTime", zone);
}

/** The act-by line: none, the viewer's time, or the viewer's and the destination's (§5.3). */
export function actByText(
  row: Pick<AdminAlertRow, "actBy" | "destinationZone">,
  zone: string,
): string {
  if (row.actBy === null) return adminT("admin.alerts.actByNone");
  const time = when(row.actBy, zone);
  if (row.destinationZone === null || row.destinationZone === zone) {
    return adminT("admin.alerts.message.actBy", { time });
  }
  return adminT("admin.alerts.message.actByTwoZones", {
    time,
    local: `${formatDate(row.actBy, "en", "time", row.destinationZone)} ${row.destinationZone}`,
  });
}

/** The row's accessible name: severity first, then title, subject and status (AC-37). */
export function rowLabel(row: AdminAlertRow): string {
  return adminT("admin.alerts.rowLabel", {
    severity: row.severity,
    title: alertTitle(row),
    subject: alertSubject(row),
    status: statusLabel(row.status),
  });
}
