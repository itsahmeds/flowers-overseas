/**
 * @purpose GET /admin/alerts/[id]: one alert, its context, its notifications and its actions
 * @spec 025
 *
 * Spec 025 §5.3 (AC-29, AC-37; TASK-490), artboards `admin-alert-detail-desktop.dc.html` and
 * `-mobile` (the Act card first on the phone). `alerts.view` (admin, ops); an unknown id is 404.
 * The context keys are closed-set codes shown as `code`; the timeline shows channel, kind,
 * priority, status, skip reason and time, never a provider reference or an error body. The
 * runbook opens on GitHub in a new tab; the order link shows only with `orders.view`.
 * Acknowledge shows while open, Resolve while open or acknowledged (`alerts.act`), with the three
 * resolutions a person may choose (`condition_cleared` is the monitor's).
 */
import { notFound } from "next/navigation";
import type { ReactElement } from "react";

import { RUNBOOK_BASE_URL } from "@/config/alerts";
import { SearchParamsSchema } from "@/lib/boundary";
import { appEnvironment } from "@/lib/env.schema";
import {
  ADMIN_RESOLUTIONS,
  type AdminAlertDetail,
  adminRequestId,
  adminT,
  alertDetail,
  alertsListHref,
  can,
  orderDetailHref,
  requireAdminPage,
} from "@/modules/admin";
import { formatNumber } from "@/modules/i18n";
import {
  AdminRefusal,
  AdminToast,
  adminButtonClass,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminCode,
  AdminField,
  adminControlClass,
} from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminCard,
  AdminKeyValues,
  AdminRecordColumns,
  AdminRecordHead,
  AdminSection,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../frame";
import { acknowledgeAlertAction, resolveAlertAction } from "../actions";
import {
  AlertStatusChip,
  AlertSubject,
  SeverityBadge,
  actByText,
  alertTitle,
  when,
} from "../view";

const RESULTS = ["acknowledged", "resolved", "stale", "invalid"] as const;
type Result = (typeof RESULTS)[number];

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function Outcome({
  result,
}: {
  readonly result: Result | undefined;
}): ReactElement | null {
  switch (result) {
    case "acknowledged":
      return (
        <AdminToast>
          {adminT("admin.alerts.detail.done.acknowledged")}
        </AdminToast>
      );
    case "resolved":
      return (
        <AdminToast>{adminT("admin.alerts.detail.done.resolved")}</AdminToast>
      );
    case "stale":
      return <AdminRefusal>{adminT("admin.alerts.detail.stale")}</AdminRefusal>;
    case "invalid":
      return (
        <AdminRefusal>{adminT("admin.alerts.detail.invalid")}</AdminRefusal>
      );
    default:
      return null;
  }
}

/** Who and when: acknowledged (here or in Pushover) and resolved (by hand or by the monitor). */
function History({
  alert,
  zone,
}: {
  readonly alert: AdminAlertDetail;
  readonly zone: string;
}): ReactElement | null {
  const lines: string[] = [];
  if (alert.acknowledgedAt !== null) {
    const time = when(alert.acknowledgedAt, zone);
    lines.push(
      alert.acknowledgedBy === "pushover"
        ? adminT("admin.alerts.detail.acknowledgedPushover", { time })
        : adminT("admin.alerts.detail.acknowledgedBy", {
            name:
              alert.acknowledgedByName ?? adminT("admin.alerts.detail.someone"),
            time,
          }),
    );
  }
  if (alert.resolvedAt !== null && alert.resolution !== null) {
    const time = when(alert.resolvedAt, zone);
    const resolution = adminT(`admin.alerts.resolution.${alert.resolution}`);
    lines.push(
      alert.resolvedBy?.startsWith("system:") === true
        ? adminT("admin.alerts.detail.resolvedAuto", { time, resolution })
        : adminT("admin.alerts.detail.resolvedBy", {
            name: alert.resolvedByName ?? adminT("admin.alerts.detail.someone"),
            time,
            resolution,
          }),
    );
  }
  if (lines.length === 0) return null;
  return (
    <div className="grid gap-[4px] text-[14px]">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

function ActCard({
  alert,
  canAct,
}: {
  readonly alert: AdminAlertDetail;
  readonly canAct: boolean;
}): ReactElement | null {
  if (!canAct || alert.status === "resolved") return null;
  return (
    <AdminCard title={adminT("admin.alerts.detail.act")}>
      {alert.status === "open" ? (
        <form action={acknowledgeAlertAction} className="grid gap-[6px]">
          <input type="hidden" name="alertId" value={alert.id} />
          <button
            type="submit"
            className={adminButtonClass("primary", { block: true })}
          >
            {adminT("admin.alerts.detail.acknowledge")}
          </button>
          <p className="text-ink-3 text-[13px]">
            {adminT("admin.alerts.detail.acknowledgeHint")}
          </p>
        </form>
      ) : null}
      <form action={resolveAlertAction} className="grid gap-[8px]">
        <input type="hidden" name="alertId" value={alert.id} />
        <AdminField
          id="al-resolution"
          label={adminT("admin.alerts.detail.resolution")}
        >
          <select
            id="al-resolution"
            name="resolution"
            className={adminControlClass(false)}
            defaultValue="fixed"
          >
            {ADMIN_RESOLUTIONS.map((resolution) => (
              <option key={resolution} value={resolution}>
                {adminT(`admin.alerts.resolution.${resolution}`)}
              </option>
            ))}
          </select>
        </AdminField>
        <button
          type="submit"
          className={adminButtonClass("ink", { block: true })}
        >
          {adminT("admin.alerts.detail.resolve")}
        </button>
      </form>
    </AdminCard>
  );
}

export default async function AdminAlertPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("alerts.view");
  const { id } = await params;
  const resultParam = first(
    SearchParamsSchema.parse(await searchParams)["result"],
  );
  const result = RESULTS.find((value) => value === resultParam);
  const alert = await alertDetail(
    { userId: session.userId, requestId: await adminRequestId() },
    id,
    { environment: appEnvironment(process.env) },
  );
  if (alert === null) notFound();
  const zone = session.timeZone;
  const canOrders = can(session.roles, "orders.view");
  const n = (value: number): string => formatNumber(value, "en");
  const severity =
    alert.initialSeverity === alert.severity ? (
      <SeverityBadge severity={alert.severity} />
    ) : (
      <>
        <SeverityBadge severity={alert.severity} />{" "}
        {adminT("admin.alerts.detail.severityRaised", {
          from: alert.initialSeverity,
          to: alert.severity,
        })}
      </>
    );
  const summary = [
    {
      key: "severity",
      label: adminT("admin.alerts.detail.severity"),
      value: severity,
    },
    {
      key: "status",
      label: adminT("admin.alerts.detail.status"),
      value: <AlertStatusChip status={alert.status} />,
    },
    {
      key: "subject",
      label:
        alert.orderId === null
          ? adminT("admin.alerts.column.subject")
          : adminT("admin.alerts.detail.order"),
      value: (
        <>
          <AlertSubject row={alert} />
          {alert.mode === null
            ? null
            : ` · ${adminT(`admin.alerts.mode.${alert.mode}`)}`}
        </>
      ),
    },
    {
      key: "seen",
      label: adminT("admin.alerts.detail.seen"),
      value:
        alert.occurrences > 1
          ? adminT("admin.alerts.message.occurrences", {
              count: n(alert.occurrences),
            })
          : adminT("admin.alerts.detail.seenOnce"),
      numeric: true,
    },
    {
      key: "first",
      label: adminT("admin.alerts.detail.firstSeen"),
      value: when(alert.firstSeenAt, zone),
    },
    {
      key: "last",
      label: adminT("admin.alerts.detail.lastSeen"),
      value: when(alert.lastSeenAt, zone),
    },
    {
      key: "actBy",
      label: adminT("admin.alerts.detail.actBy"),
      value: actByText(alert, zone),
    },
    {
      key: "reopened",
      label: adminT("admin.alerts.detail.reopened"),
      value: n(alert.reopenCount),
      numeric: true,
    },
  ];
  const context = Object.entries(alert.context).map(([key, value]) => ({
    key,
    label: <AdminCode>{key}</AdminCode>,
    value: <AdminCode>{String(value)}</AdminCode>,
  }));
  const whatToDo = (
    <AdminCard title={adminT("admin.alerts.detail.whatToDo")}>
      <a
        href={`${RUNBOOK_BASE_URL}/${alert.runbook}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-link text-[14px] font-bold underline underline-offset-[3px]"
      >
        {adminT("admin.alerts.email.runbookLink")}
      </a>
      {alert.orderId !== null && canOrders ? (
        <a
          href={orderDetailHref(alert.orderId)}
          className="text-link text-[14px] font-bold underline underline-offset-[3px]"
        >
          {adminT("admin.alerts.detail.openOrder")}
        </a>
      ) : null}
    </AdminCard>
  );
  return (
    <AdminFrame session={session} current="alerts">
      <div className="grid gap-[16px] md:gap-[20px]">
        <AdminBackLink href={alertsListHref()}>
          {adminT("admin.alerts.detail.back")}
        </AdminBackLink>
        <AdminRecordHead
          title={
            <span className="flex flex-wrap items-center gap-[10px]">
              <SeverityBadge severity={alert.severity} />
              {alertTitle(alert)}
            </span>
          }
          sub={
            <>
              <AlertStatusChip status={alert.status} />
              <AlertSubject row={alert} />
              <AdminCode>{alert.name}</AdminCode>
            </>
          }
        />
        <Outcome result={result} />
        <History alert={alert} zone={zone} />
        {alert.mode === "test" ? (
          <p className="text-ink-3 text-[14px]">
            {adminT("admin.alerts.detail.testCap")}
          </p>
        ) : null}
        <AdminRecordColumns
          main={
            <>
              <AdminSection title={adminT("admin.alerts.detail.summary")}>
                <AdminKeyValues items={summary} />
              </AdminSection>
              <AdminSection title={adminT("admin.alerts.detail.context")}>
                {context.length === 0 ? (
                  <p className="text-ink-3 text-[14px]">
                    {adminT("admin.alerts.detail.contextEmpty")}
                  </p>
                ) : (
                  <AdminKeyValues items={context} />
                )}
              </AdminSection>
              <AdminSection title={adminT("admin.alerts.detail.notifications")}>
                {alert.notifications.length === 0 ? (
                  <p className="text-ink-3 text-[14px]">
                    {adminT("admin.alerts.detail.notificationsEmpty")}
                  </p>
                ) : (
                  <ol className="grid">
                    {alert.notifications.map((note, index) => (
                      <li
                        key={note.id}
                        className="border-rule grid grid-cols-[30px_minmax(0,1fr)_auto] gap-x-[12px] gap-y-[2px] border-b py-[10px] text-[14px] last:border-b-0"
                      >
                        <span className="bg-paper-2 text-ink-2 row-span-2 inline-grid size-[26px] place-items-center rounded-full text-[12px] font-bold tabular-nums shadow-[inset_0_0_0_1px_var(--color-rule)]">
                          {n(index + 1)}
                        </span>
                        <span>
                          <AdminCode>{note.channel}</AdminCode> ·{" "}
                          <AdminCode>{note.kind}</AdminCode>
                          {note.priority === null
                            ? null
                            : ` · ${adminT("admin.alerts.detail.priority", {
                                value: String(note.priority),
                              })}`}
                        </span>
                        <span className="text-ink-3 text-[13px] whitespace-nowrap tabular-nums">
                          {when(note.createdAt, zone)}
                        </span>
                        <span className="text-ink-3 col-start-2 text-[13px]">
                          {adminT("admin.alerts.detail.status")}{" "}
                          <AdminCode>{note.status}</AdminCode>
                          {note.skipReason === null ? null : (
                            <>
                              {" · "}
                              <AdminCode>{note.skipReason}</AdminCode>
                            </>
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </AdminSection>
            </>
          }
          aside={
            <div className="grid gap-[16px]">
              <ActCard
                alert={alert}
                canAct={can(session.roles, "alerts.act")}
              />
              {whatToDo}
            </div>
          }
        />
      </div>
    </AdminFrame>
  );
}
