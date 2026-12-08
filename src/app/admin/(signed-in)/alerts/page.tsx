/**
 * @purpose GET /admin/alerts: the alert log, channel tiles, filters, quiet hours and test alert
 * @spec 025
 *
 * Spec 025 §5.3 (AC-29 to AC-31, AC-37; TASK-490), artboards `admin-alerts-desktop.dc.html`
 * (table) and `-mobile` (cards). `alerts.view` (admin, ops). SSR, `no-store` and `noindex` from
 * the admin layout. Open alerts first, then newest `last_seen_at`; the default view hides resolved
 * ones (designer's choice), so "No open alerts" can show. The tiles name a missing variable by
 * name only. The settings card ("Quiet hours and test") is for `alerts.settings` (admin); ops
 * read one sentence instead. The list re-renders every 30 s while the tab is visible.
 */
import type { ReactElement } from "react";

import { ALERT_LOG_REFRESH_MS } from "@/config/alerts";
import { SearchParamsSchema } from "@/lib/boundary";
import { alertHeartbeatUrl, ALERT_HEARTBEAT_URL_KEY } from "@/lib/env.alerts";
import { appEnvironment } from "@/lib/env.schema";
import {
  ALERT_SEVERITIES,
  ALERT_STATUS_FILTERS,
  type AdminAlertRow,
  type AlertListFilter,
  AlertListFilterSchema,
  adminRequestId,
  adminT,
  alertDetailHref,
  alertLogFacts,
  alertsListHref,
  can,
  isFiltered,
  listAlerts,
  requireAdminPage,
} from "@/modules/admin";
import { ALERT_NAMES, pushChannelFromEnv } from "@/modules/ops";
import { AdminPageTitle } from "@/modules/ui/admin/AdminChrome";
import {
  AdminRefusal,
  AdminToast,
  adminButtonClass,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminCardRow,
  AdminCardRows,
  AdminCell,
  AdminEmpty,
  AdminField,
  AdminFilterBar,
  AdminFilterClear,
  AdminFilterSelect,
  AdminFilterSubmit,
  AdminRow,
  AdminSecondLine,
  AdminTable,
  AdminTableLink,
  adminControlClass,
  adminFieldAria,
} from "@/modules/ui/admin/AdminData";
import { AdminCard } from "@/modules/ui/admin/AdminRecord";
import { AdminRefresh } from "@/modules/ui/admin/AdminRefresh";

import { AdminFrame } from "../frame";
import { saveAlertSettingsAction, sendTestAlertAction } from "./actions";
import {
  AlertStatusChip,
  AlertSubject,
  SeverityBadge,
  actByText,
  alertTitle,
  rowLabel,
  when,
} from "./view";

const SETTINGS_OUTCOMES = ["saved", "zone", "equal", "invalid"] as const;
const TEST_OUTCOMES = ["sent", "waiting", "failed"] as const;

function first(value: string | string[] | undefined): string | undefined {
  const one = Array.isArray(value) ? value[0] : value;
  return one === "" ? undefined : one;
}

function oneOf<T extends string>(
  list: readonly T[],
  value: string | undefined,
): T | undefined {
  return list.find((item) => item === value);
}

/** This view's own address, for "Resume". */
function viewHref(filter: AlertListFilter): string {
  const query = new URLSearchParams();
  if (filter.status !== "notResolved") query.set("status", filter.status);
  if (filter.severity !== undefined) query.set("severity", filter.severity);
  if (filter.alert !== undefined) query.set("alert", filter.alert);
  const search = query.toString();
  return search === "" ? alertsListHref() : `${alertsListHref()}?${search}`;
}

function Seen({
  row,
  zone,
}: {
  readonly row: AdminAlertRow;
  readonly zone: string;
}): ReactElement {
  return (
    <>
      {when(row.firstSeenAt, zone)}
      <AdminSecondLine>{when(row.lastSeenAt, zone)}</AdminSecondLine>
    </>
  );
}

function occurrences(row: AdminAlertRow): string | undefined {
  return row.occurrences > 1
    ? adminT("admin.alerts.message.occurrences", {
        count: String(row.occurrences),
      })
    : undefined;
}

function AlertTable({
  rows,
  zone,
}: {
  readonly rows: readonly AdminAlertRow[];
  readonly zone: string;
}): ReactElement {
  const columns = [
    { key: "severity", label: adminT("admin.alerts.column.severity") },
    { key: "alert", label: adminT("admin.alerts.column.alert") },
    { key: "subject", label: adminT("admin.alerts.column.subject") },
    { key: "seen", label: adminT("admin.alerts.column.seen") },
    { key: "actBy", label: adminT("admin.alerts.column.actBy") },
    { key: "status", label: adminT("admin.alerts.column.status") },
  ];
  return (
    <AdminTable columns={columns}>
      {rows.map((row) => {
        const seen = occurrences(row);
        return (
          <AdminRow key={row.id} highlight={row.status === "open"}>
            <AdminCell>
              <SeverityBadge severity={row.severity} />
            </AdminCell>
            <AdminCell>
              <AdminTableLink
                href={alertDetailHref(row.id)}
                label={rowLabel(row)}
              >
                {alertTitle(row)}
              </AdminTableLink>
              {seen === undefined ? null : (
                <AdminSecondLine>{seen}</AdminSecondLine>
              )}
            </AdminCell>
            <AdminCell>
              <AlertSubject row={row} />
            </AdminCell>
            <AdminCell nowrap>
              <Seen row={row} zone={zone} />
            </AdminCell>
            <AdminCell>{actByText(row, zone)}</AdminCell>
            <AdminCell>
              <AlertStatusChip status={row.status} />
              {row.resolution === null ? null : (
                <AdminSecondLine>
                  {adminT(`admin.alerts.resolution.${row.resolution}`)}
                </AdminSecondLine>
              )}
            </AdminCell>
          </AdminRow>
        );
      })}
    </AdminTable>
  );
}

function AlertCards({
  rows,
  zone,
}: {
  readonly rows: readonly AdminAlertRow[];
  readonly zone: string;
}): ReactElement {
  return (
    <AdminCardRows>
      {rows.map((row) => (
        <AdminCardRow
          key={row.id}
          href={alertDetailHref(row.id)}
          label={rowLabel(row)}
          highlight={row.status === "open"}
          line1={
            <>
              <SeverityBadge severity={row.severity} />
              <span className="font-bold">{alertTitle(row)}</span>
            </>
          }
          subline={<AlertStatusChip status={row.status} />}
          line2={
            <>
              <AlertSubject row={row} />
              {occurrences(row) === undefined
                ? null
                : ` · ${occurrences(row) ?? ""}`}
            </>
          }
          line3={`${when(row.lastSeenAt, zone)} · ${actByText(row, zone)}`}
        />
      ))}
    </AdminCardRows>
  );
}

export default async function AdminAlertsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage("alerts.view");
  const query = SearchParamsSchema.parse(await searchParams);
  const filter = AlertListFilterSchema.parse({
    status: first(query["status"]),
    severity: first(query["severity"]),
    alert: first(query["alert"]),
  });
  const settingsOutcome = oneOf(SETTINGS_OUTCOMES, first(query["settings"]));
  const testOutcome = oneOf(TEST_OUTCOMES, first(query["test"]));
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const env = { environment: appEnvironment(process.env) };
  const [rows, facts] = await Promise.all([
    listAlerts(actor, filter, env),
    alertLogFacts(actor, env),
  ]);
  const zone = session.timeZone;
  const pushMissing = pushChannelFromEnv(process.env).missing;
  const heartbeatSet = alertHeartbeatUrl(process.env) !== undefined;
  const canSettings = can(session.roles, "alerts.settings");
  const filtered = isFiltered(filter);
  const settingError =
    settingsOutcome === undefined || settingsOutcome === "saved"
      ? undefined
      : settingsOutcome;
  const zoneError =
    settingError === "zone"
      ? adminT("admin.alerts.settings.errorZone")
      : undefined;
  const endError =
    settingError === "equal"
      ? adminT("admin.alerts.settings.errorEqual")
      : settingError === "invalid"
        ? adminT("admin.alerts.settings.errorInvalid")
        : undefined;
  const testHint =
    pushMissing.length > 0
      ? adminT("admin.alerts.test.emailOnly")
      : facts.pushOn
        ? adminT("admin.alerts.test.hint")
        : adminT("admin.alerts.test.pushOff");
  return (
    <AdminFrame session={session} current="alerts">
      <div className="grid gap-[16px] md:gap-[20px]">
        <header className="flex flex-wrap items-end justify-between gap-[12px]">
          <div>
            <AdminPageTitle>{adminT("admin.alerts.page.title")}</AdminPageTitle>
            <p className="text-ink-3 mt-[6px] text-[14px]">
              {adminT("admin.alerts.page.lead")} ·{" "}
              {adminT("admin.alerts.page.times", { zone })}
            </p>
          </div>
          <AdminRefresh
            intervalMs={ALERT_LOG_REFRESH_MS}
            resumeHref={viewHref(filter)}
            checkingLabel={adminT("admin.alerts.page.live")}
            pausedLabel={adminT("admin.orders.live.paused")}
            resumeLabel={adminT("admin.orders.live.resume")}
          />
        </header>

        <section
          aria-label={adminT("admin.alerts.tiles.label")}
          className="grid gap-[12px] md:grid-cols-3"
        >
          <AdminCard title={adminT("admin.alerts.tiles.push")}>
            <p className="text-[14px]" data-tile="push">
              {pushMissing.length === 0
                ? adminT("admin.alerts.summary.pushConfigured")
                : adminT("admin.alerts.summary.pushMissing", {
                    keys: pushMissing.join(", "),
                  })}
            </p>
          </AdminCard>
          <AdminCard title={adminT("admin.alerts.tiles.heartbeat")}>
            <p className="text-[14px]" data-tile="heartbeat">
              {heartbeatSet
                ? adminT("admin.alerts.tiles.heartbeatSet")
                : adminT("admin.alerts.tiles.heartbeatMissing", {
                    key: ALERT_HEARTBEAT_URL_KEY,
                  })}
            </p>
          </AdminCard>
          <AdminCard title={adminT("admin.alerts.tiles.test")}>
            <p className="text-[14px]" data-tile="test">
              {adminT("admin.alerts.summary.test", {
                time:
                  facts.lastTestAcknowledgedAt === null
                    ? adminT("admin.alerts.summary.never")
                    : when(facts.lastTestAcknowledgedAt, zone),
              })}
            </p>
          </AdminCard>
        </section>

        {testOutcome === "sent" ? (
          <AdminToast>{adminT("admin.alerts.test.sent")}</AdminToast>
        ) : testOutcome === "waiting" ? (
          <AdminRefusal>{adminT("admin.alerts.test.waiting")}</AdminRefusal>
        ) : testOutcome === "failed" ? (
          <AdminRefusal>{adminT("admin.alerts.test.failed")}</AdminRefusal>
        ) : null}
        {settingsOutcome === "saved" ? (
          <AdminToast>{adminT("admin.alerts.settings.saved")}</AdminToast>
        ) : null}

        <AdminFilterBar label={adminT("admin.alerts.filter.label")}>
          <AdminFilterSelect
            id="al-filter-status"
            name="status"
            label={adminT("admin.alerts.filter.status")}
            anyLabel={adminT("admin.alerts.status.notResolved")}
            options={ALERT_STATUS_FILTERS.filter(
              (status) => status !== "notResolved",
            ).map((status) => ({
              value: status,
              label: adminT(`admin.alerts.status.${status}`),
            }))}
            value={filter.status === "notResolved" ? undefined : filter.status}
          />
          <AdminFilterSelect
            id="al-filter-severity"
            name="severity"
            label={adminT("admin.alerts.filter.severity")}
            anyLabel={adminT("admin.alerts.filter.allSeverities")}
            options={ALERT_SEVERITIES.map((severity) => ({
              value: severity,
              label: severity,
            }))}
            value={filter.severity}
          />
          <AdminFilterSelect
            id="al-filter-alert"
            name="alert"
            label={adminT("admin.alerts.filter.name")}
            anyLabel={adminT("admin.alerts.filter.allNames")}
            options={ALERT_NAMES.map((name) => ({
              value: name,
              label: alertTitle({ name, mode: null }),
            }))}
            value={filter.alert}
          />
          <AdminFilterSubmit>
            {adminT("admin.alerts.filter.show")}
          </AdminFilterSubmit>
          {filtered ? (
            <AdminFilterClear href={alertsListHref()}>
              {adminT("admin.alerts.filter.clear")}
            </AdminFilterClear>
          ) : null}
        </AdminFilterBar>

        {rows.length === 0 ? (
          filtered ? (
            <AdminEmpty title={adminT("admin.alerts.empty.filtered")}>
              <a
                href={alertsListHref()}
                className="text-link text-[14px] font-bold underline underline-offset-[3px]"
              >
                {adminT("admin.alerts.empty.clear")}
              </a>
            </AdminEmpty>
          ) : (
            <AdminEmpty title={adminT("admin.alerts.empty.title")}>
              <p className="text-[14px]">{adminT("admin.alerts.empty.body")}</p>
            </AdminEmpty>
          )
        ) : (
          <>
            <div className="hidden md:block">
              <AlertTable rows={rows} zone={zone} />
            </div>
            <div className="md:hidden">
              <AlertCards rows={rows} zone={zone} />
            </div>
          </>
        )}

        {canSettings ? (
          <AdminCard title={adminT("admin.alerts.settings.title")}>
            <p className="text-ink-2 text-[14px]">
              {adminT("admin.alerts.settings.body")}
            </p>
            <form
              action={saveAlertSettingsAction}
              className="grid items-end gap-[12px] md:grid-cols-[repeat(3,minmax(0,1fr))_auto]"
            >
              <AdminField
                id="al-quiet-start"
                label={adminT("admin.alerts.settings.quietStart")}
              >
                <input
                  id="al-quiet-start"
                  name="quietStart"
                  type="time"
                  required
                  defaultValue={facts.setting.quietStart}
                  className={adminControlClass(false)}
                />
              </AdminField>
              <AdminField
                id="al-quiet-end"
                label={adminT("admin.alerts.settings.quietEnd")}
                error={endError}
              >
                <input
                  id="al-quiet-end"
                  name="quietEnd"
                  type="time"
                  required
                  defaultValue={facts.setting.quietEnd}
                  className={adminControlClass(endError !== undefined)}
                  {...adminFieldAria("al-quiet-end", undefined, endError)}
                />
              </AdminField>
              <AdminField
                id="al-zone"
                label={adminT("admin.alerts.settings.timeZone")}
                error={zoneError}
              >
                <input
                  id="al-zone"
                  name="timeZone"
                  list="al-zones"
                  required
                  autoComplete="off"
                  defaultValue={facts.setting.timeZone}
                  className={adminControlClass(zoneError !== undefined)}
                  {...adminFieldAria("al-zone", undefined, zoneError)}
                />
                <datalist id="al-zones">
                  {Intl.supportedValuesOf("timeZone").map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </AdminField>
              <button type="submit" className={adminButtonClass("ink")}>
                {adminT("admin.alerts.settings.save")}
              </button>
            </form>
            <form
              action={sendTestAlertAction}
              className="border-rule grid gap-[8px] border-t pt-[12px]"
            >
              <button
                type="submit"
                className={`${adminButtonClass("primary")} justify-self-start`}
              >
                {adminT("admin.alerts.test.button")}
              </button>
              <p className="text-ink-3 text-[13px]">{testHint}</p>
            </form>
          </AdminCard>
        ) : (
          <p className="text-ink-3 text-[14px]">
            {adminT("admin.alerts.settings.adminsOnly")}
          </p>
        )}
      </div>
    </AdminFrame>
  );
}
