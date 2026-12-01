/**
 * The alert log in admin (spec 025 §5.2 "Admin server actions", §5.3; AC-29 to AC-31; TASK-488,
 * TASK-490). Admin owns every `/admin` path (spec 012 AC-6), so the ops module's push and email
 * links are built from the two hrefs here, handed in by the job worker.
 *
 *  - `listAlerts`: one environment's alerts, open first then newest `last_seen_at`, filtered by
 *    status (default: not resolved), severity and registry name;
 *  - `alertDetail`: one alert, its context and its notification timeline;
 *  - `alertLogFacts`: the settings row, the last acknowledged `alerts.test`, the open P1 and P2
 *    count (the nav entry and the home counter);
 *  - `acknowledgeAlertCommand`, `resolveAlertCommand`, `saveAlertSettings`, `sendTestAlert`: each
 *    runs in one `withAdminContext` transaction with its own audit action, so migration `0060`'s
 *    trigger writes one `audit_log` row per changed row. The server action calls
 *    `requirePermission` before any of them (AC-29, AC-30).
 *
 * Every row read crosses a zod schema; nothing personal is read (an alert holds ids, counts and
 * codes only, spec 025 §5.1).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import { ALERT_LOG_LIMIT } from "@/config/alerts";
import type { DbActor, DbTransaction } from "@/lib/db";
import {
  AlertContextSchema,
  AlertNameSchema,
  AlertSettingSchema,
  type AlertName,
  type AlertSetting,
  DEFAULT_ALERT_SETTING,
  type DispatchQueue,
  type OpsExecutor,
  type OpsTransaction,
  type PushChannel,
  type RaiseOutcome,
  acknowledgeAlert,
  alertDefinition,
  closeAcknowledgedTests,
  pushAllowed,
  raiseAlert,
  resolveAlert,
} from "@/modules/ops";

import { type AdminRunner, adminRunner } from "./users";

/** `/admin/alerts`: the alert log. */
export function alertsListHref(): string {
  return "/admin/alerts";
}

/** `/admin/alerts/{id}`: one alert, by its UUID (never an order id or reference). */
export function alertDetailHref(alertId: string): string {
  return `/admin/alerts/${z.uuid().parse(alertId)}`;
}

/** The audit actions of the alert pages (spec 012 §2.3). */
export const ALERT_ACTIONS = Object.freeze({
  list: "alerts.list",
  read: "alerts.read",
  acknowledge: "alerts.acknowledge",
  resolve: "alerts.resolve",
  settings: "alerts.settings",
  test: "alerts.test",
} as const);

/** The status filter: "not resolved" (open and acknowledged) is the default (designer, §5.3). */
export const ALERT_STATUS_FILTERS = [
  "notResolved",
  "open",
  "acknowledged",
  "resolved",
  "all",
] as const;
export type AlertStatusFilter = (typeof ALERT_STATUS_FILTERS)[number];

export const ALERT_SEVERITIES = ["P1", "P2", "P3"] as const;

/** The resolutions a person may choose; `condition_cleared` is the monitor's alone (§5.5). */
export const ADMIN_RESOLUTIONS = [
  "fixed",
  "false_alarm",
  "accepted_risk",
] as const;

/** The list's filters as the query string carries them (`status`, `severity`, `alert`). */
export const AlertListFilterSchema = z.object({
  status: z.enum(ALERT_STATUS_FILTERS).catch("notResolved"),
  severity: z.enum(ALERT_SEVERITIES).optional().catch(undefined),
  alert: AlertNameSchema.optional().catch(undefined),
});
export type AlertListFilter = z.output<typeof AlertListFilterSchema>;

/** True when any filter differs from the default view. */
export function isFiltered(filter: AlertListFilter): boolean {
  return (
    filter.status !== "notResolved" ||
    filter.severity !== undefined ||
    filter.alert !== undefined
  );
}

const instant = z.coerce.date();

export const AdminAlertRowSchema = z.object({
  id: z.uuid(),
  name: AlertNameSchema.transform((name) => name as AlertName),
  severity: z.enum(ALERT_SEVERITIES),
  initialSeverity: z.enum(ALERT_SEVERITIES),
  orderId: z.uuid().nullable(),
  component: z.string().nullable(),
  mode: z.enum(["test", "live"]).nullable(),
  status: z.enum(["open", "acknowledged", "resolved"]),
  firstSeenAt: instant,
  lastSeenAt: instant,
  occurrences: z.number().int(),
  reopenCount: z.number().int(),
  actBy: instant.nullable(),
  destinationZone: z.string().nullable(),
  resolution: z
    .enum(["condition_cleared", "fixed", "false_alarm", "accepted_risk"])
    .nullable(),
});
export type AdminAlertRow = z.output<typeof AdminAlertRowSchema>;

const ROW_COLUMNS = sql`
  a.id, a.name, a.severity, a.initial_severity AS "initialSeverity", a.order_id AS "orderId",
  a.component, a.mode, a.status, a.first_seen_at AS "firstSeenAt", a.last_seen_at AS "lastSeenAt",
  a.occurrences, a.reopen_count AS "reopenCount", a.act_by AS "actBy",
  coalesce(ci.iana_zone, c.iana_zone) AS "destinationZone", a.resolution`;

const ROW_JOINS = sql`
  LEFT JOIN "order" o ON o.id = a.order_id
  LEFT JOIN country c ON c.id = o.destination_country_id
  LEFT JOIN city ci ON ci.id = o.destination_city_id`;

function statusClause(status: AlertStatusFilter) {
  switch (status) {
    case "notResolved":
      return sql`a.status <> 'resolved'`;
    case "all":
      return sql`true`;
    default:
      return sql`a.status = ${status}`;
  }
}

/** The environment this process's alerts are written in (`APP_ENV`). */
export interface AlertEnv {
  readonly environment: string;
}

export async function listAlerts(
  actor: DbActor,
  filter: AlertListFilter,
  env: AlertEnv,
  run: AdminRunner = adminRunner,
): Promise<AdminAlertRow[]> {
  const severity = filter.severity ?? null;
  const name = filter.alert ?? null;
  const rows = await run({ ...actor, action: ALERT_ACTIONS.list }, (db) =>
    db.execute(sql`
      SELECT ${ROW_COLUMNS} FROM ops_alert a ${ROW_JOINS}
       WHERE a.environment = ${env.environment}
         AND ${statusClause(filter.status)}
         AND (${severity}::text IS NULL OR a.severity = ${severity})
         AND (${name}::text IS NULL OR a.name = ${name})
       ORDER BY (a.status = 'open') DESC, a.last_seen_at DESC, a.id
       LIMIT ${ALERT_LOG_LIMIT}`),
  );
  return z.array(AdminAlertRowSchema).parse(rows);
}

export const AlertNotificationSchema = z.object({
  id: z.uuid(),
  channel: z.enum(["push", "email"]),
  kind: z.string(),
  priority: z.number().int().nullable(),
  status: z.enum(["sent", "failed", "held", "skipped"]),
  skipReason: z.string().nullable(),
  createdAt: instant,
});
export type AlertNotification = z.output<typeof AlertNotificationSchema>;

const DetailExtraSchema = z.object({
  context: AlertContextSchema.catch({}),
  acknowledgedAt: instant.nullable(),
  acknowledgedBy: z.string().nullable(),
  acknowledgedByName: z.string().nullable(),
  resolvedAt: instant.nullable(),
  resolvedBy: z.string().nullable(),
  resolvedByName: z.string().nullable(),
});

export type AdminAlertDetail = AdminAlertRow &
  z.output<typeof DetailExtraSchema> & {
    readonly runbook: string;
    readonly notifications: readonly AlertNotification[];
  };

/** One alert of this environment, or null (the page answers 404). */
export async function alertDetail(
  actor: DbActor,
  alertId: string,
  env: AlertEnv,
  run: AdminRunner = adminRunner,
): Promise<AdminAlertDetail | null> {
  const id = z.uuid().safeParse(alertId);
  if (!id.success) return null;
  const found = await run(
    { ...actor, action: ALERT_ACTIONS.read },
    async (db) => {
      const [row] = await db.execute(sql`
        SELECT ${ROW_COLUMNS}, a.context, a.acknowledged_at AS "acknowledgedAt",
               a.acknowledged_by AS "acknowledgedBy", pa.display_name AS "acknowledgedByName",
               a.resolved_at AS "resolvedAt", a.resolved_by AS "resolvedBy",
               pr.display_name AS "resolvedByName"
          FROM ops_alert a ${ROW_JOINS}
          LEFT JOIN admin_profile pa ON pa.user_id::text = split_part(a.acknowledged_by, ':', 2)
          LEFT JOIN admin_profile pr ON pr.user_id::text = split_part(a.resolved_by, ':', 2)
         WHERE a.id = ${id.data} AND a.environment = ${env.environment}`);
      if (row === undefined) return null;
      const notifications = await db.execute(sql`
        SELECT id, channel, kind, priority, status, skip_reason AS "skipReason",
               created_at AS "createdAt"
          FROM ops_alert_notification WHERE alert_id = ${id.data}
         ORDER BY created_at, id`);
      return { row, notifications };
    },
  );
  if (found === null) return null;
  const row = AdminAlertRowSchema.parse(found.row);
  return {
    ...row,
    ...DetailExtraSchema.parse(found.row),
    runbook: alertDefinition(row.name).runbook,
    notifications: z.array(AlertNotificationSchema).parse(found.notifications),
  };
}

export interface AlertLogFacts {
  readonly setting: AlertSetting;
  readonly lastTestAcknowledgedAt: Date | null;
  /** Open (not acknowledged, not resolved) P1 and P2 alerts. */
  readonly openUrgent: number;
  /** Whether push may go out here (`alerts.push`, default on in production only). */
  readonly pushOn: boolean;
}

const FactsRowSchema = z.object({
  quietStart: z.string().nullable(),
  quietEnd: z.string().nullable(),
  timeZone: z.string().nullable(),
  lastTest: instant.nullable(),
  openUrgent: z.coerce.number().int(),
});

async function readFacts(
  db: DbTransaction,
  environment: string,
): Promise<AlertLogFacts> {
  const [row] = await db.execute(sql`
    SELECT to_char(s.quiet_start, 'HH24:MI') AS "quietStart",
           to_char(s.quiet_end, 'HH24:MI') AS "quietEnd", s.time_zone AS "timeZone",
           (SELECT max(acknowledged_at) FROM ops_alert
             WHERE environment = ${environment} AND name = 'alerts.test') AS "lastTest",
           (SELECT count(*) FROM ops_alert
             WHERE environment = ${environment} AND status = 'open'
               AND severity IN ('P1', 'P2')) AS "openUrgent"
      FROM (SELECT 1) AS one LEFT JOIN ops_alert_setting s ON s.id = 1`);
  const facts = FactsRowSchema.parse(row);
  const pushOn = await pushAllowed(executorOf(db), environment);
  const setting = AlertSettingSchema.safeParse({
    quietStart: facts.quietStart,
    quietEnd: facts.quietEnd,
    timeZone: facts.timeZone,
  });
  return {
    setting: setting.success ? setting.data : DEFAULT_ALERT_SETTING,
    lastTestAcknowledgedAt: facts.lastTest,
    openUrgent: facts.openUrgent,
    pushOn,
  };
}

export async function alertLogFacts(
  actor: DbActor,
  env: AlertEnv,
  run: AdminRunner = adminRunner,
): Promise<AlertLogFacts> {
  return run({ ...actor, action: ALERT_ACTIONS.list }, (db) =>
    readFacts(db, env.environment),
  );
}

/** The ops module's executor over an admin transaction. */
function executorOf(db: DbTransaction): OpsExecutor {
  return {
    async execute(query) {
      const rows: unknown = await db.execute(query);
      return rows as readonly Record<string, unknown>[];
    },
  };
}

/** The alert transaction of one admin action: `withAdminContext` with its audit action. */
function opsTransaction(
  actor: DbActor,
  action: string,
  run: AdminRunner,
): OpsTransaction {
  return (fn) => run({ ...actor, action }, (db) => fn(executorOf(db)));
}

/** The actor label an alert row records: the role that acts and the user's id. */
export function alertActorLabel(
  userId: string,
  roles: readonly string[],
): string {
  return `${roles.includes("admin") ? "admin" : "ops"}:${userId}`;
}

export interface AlertCommandActor extends DbActor {
  readonly userId: string;
  readonly roles: readonly string[];
}

export interface AlertCommandDeps extends AlertEnv {
  readonly run?: AdminRunner;
  readonly now?: () => Date;
  /** Cancels outstanding emergency retries on an acknowledgement; null when not configured. */
  readonly push?: PushChannel | null;
  /** Enqueues `alerts.dispatch` for the test alert (default: pg-boss). */
  readonly enqueue?: DispatchQueue;
  /** The alert module's `system` transaction (default: `withSystemContext`). */
  readonly system?: OpsTransaction;
}

export type AlertCommandResult = "done" | "stale" | "invalid";

function commandDeps(
  actor: AlertCommandActor,
  action: string,
  deps: AlertCommandDeps,
) {
  return {
    transaction: opsTransaction(actor, action, deps.run ?? adminRunner),
    environment: deps.environment,
    ...(deps.now === undefined ? {} : { now: deps.now }),
  };
}

/** Acknowledge an open alert (AC-14, AC-29): `stale` when it was not open any more. */
export async function acknowledgeAlertCommand(
  actor: AlertCommandActor,
  alertId: unknown,
  deps: AlertCommandDeps,
): Promise<AlertCommandResult> {
  const id = z.uuid().safeParse(alertId);
  if (!id.success) return "invalid";
  const changed = await acknowledgeAlert(
    id.data,
    alertActorLabel(actor.userId, actor.roles),
    {
      ...commandDeps(actor, ALERT_ACTIONS.acknowledge, deps),
      push: deps.push ?? null,
    },
  );
  return changed ? "done" : "stale";
}

export const AdminResolveSchema = z
  .object({ alertId: z.uuid(), resolution: z.enum(ADMIN_RESOLUTIONS) })
  .strict();

/** Resolve by hand (AC-29): `stale` when another person or the monitor resolved it first. */
export async function resolveAlertCommand(
  actor: AlertCommandActor,
  input: unknown,
  deps: AlertCommandDeps,
): Promise<AlertCommandResult> {
  const parsed = AdminResolveSchema.safeParse(input);
  if (!parsed.success) return "invalid";
  const changed = await resolveAlert(
    parsed.data,
    alertActorLabel(actor.userId, actor.roles),
    commandDeps(actor, ALERT_ACTIONS.resolve, deps),
  );
  return changed ? "done" : "stale";
}

/** A refused settings save names the field: the zone, or the end equal to the start (AC-30). */
export type SettingsResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: "zone" | "equal" | "invalid" };

function settingsError(error: z.ZodError): "zone" | "equal" | "invalid" {
  const paths = error.issues.map((issue) => issue.path.join("."));
  if (paths.includes("timeZone")) return "zone";
  if (paths.length > 0 && paths.every((path) => path === "quietEnd")) {
    return error.issues.every((issue) => issue.code === "custom")
      ? "equal"
      : "invalid";
  }
  return "invalid";
}

export async function saveAlertSettings(
  actor: AlertCommandActor,
  input: unknown,
  run: AdminRunner = adminRunner,
): Promise<SettingsResult> {
  const parsed = AlertSettingSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: settingsError(parsed.error) };
  const { quietStart, quietEnd, timeZone } = parsed.data;
  await run({ ...actor, action: ALERT_ACTIONS.settings }, (db) =>
    db.execute(sql`
      UPDATE ops_alert_setting
         SET quiet_start = ${quietStart}::time, quiet_end = ${quietEnd}::time,
             time_zone = ${timeZone}, updated_at = now(),
             updated_by = ${alertActorLabel(actor.userId, actor.roles)}
       WHERE id = 1`),
  );
  return { ok: true };
}

/** "Send test alert" (AC-31): raises `alerts.test` at P1; dispatch pages it even in quiet hours. */
export async function sendTestAlert(
  actor: AlertCommandActor,
  deps: AlertCommandDeps,
): Promise<RaiseOutcome> {
  await closeAcknowledgedTests({
    environment: deps.environment,
    ...(deps.system === undefined ? {} : { transaction: deps.system }),
    ...(deps.now === undefined ? {} : { now: deps.now }),
  });
  const result = await raiseAlert(
    "alerts.test",
    { component: "alerts" },
    {
      ...commandDeps(actor, ALERT_ACTIONS.test, deps),
      ...(deps.enqueue === undefined ? {} : { enqueue: deps.enqueue }),
    },
  );
  return result.outcome;
}
