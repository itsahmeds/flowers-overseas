/**
 * @purpose /admin/alerts actions: acknowledge, resolve, quiet hours, test alert; guarded first
 * @spec 025
 *
 * Thin (`plan/01` §5): `requirePermission` is the first statement of each (spec 025 §5.2, AC-29,
 * AC-30), then one command of `src/modules/admin/alerts.ts` in its own audited admin transaction,
 * then a redirect naming the outcome by code. The URL carries the alert's UUID and a closed-set
 * code, never a person, an order reference or a typed value.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import type { AdminSession } from "@/lib/auth/admin";
import { FormFieldsSchema } from "@/lib/boundary";
import { appEnvironment } from "@/lib/env.schema";
import {
  type AlertCommandActor,
  acknowledgeAlertCommand,
  adminRequestId,
  alertDetailHref,
  alertsListHref,
  requirePermission,
  resolveAlertCommand,
  saveAlertSettings,
  sendTestAlert,
} from "@/modules/admin";
import { pushChannelFromEnv } from "@/modules/ops";

async function actorOf(session: AdminSession): Promise<AlertCommandActor> {
  return {
    userId: session.userId,
    roles: session.roles,
    requestId: await adminRequestId(),
  };
}

function field(formData: FormData, key: string): string {
  const value = FormFieldsSchema.parse(formData)[key];
  return typeof value === "string" ? value : "";
}

/** Back to the alert with the outcome; to the list when the id is not a UUID. */
function back(alertId: string, result: string): never {
  const id = z.uuid().safeParse(alertId);
  redirect(
    id.success
      ? `${alertDetailHref(id.data)}?result=${result}`
      : alertsListHref(),
  );
}

export async function acknowledgeAlertAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("alerts.act");
  const alertId = field(formData, "alertId");
  const result = await acknowledgeAlertCommand(
    await actorOf(session),
    alertId,
    {
      environment: appEnvironment(process.env),
      push: pushChannelFromEnv(process.env).push,
    },
  );
  back(alertId, result === "done" ? "acknowledged" : result);
}

export async function resolveAlertAction(formData: FormData): Promise<void> {
  const session = await requirePermission("alerts.act");
  const alertId = field(formData, "alertId");
  const result = await resolveAlertCommand(
    await actorOf(session),
    { alertId, resolution: field(formData, "resolution") },
    { environment: appEnvironment(process.env) },
  );
  back(alertId, result === "done" ? "resolved" : result);
}

export async function saveAlertSettingsAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("alerts.settings");
  const result = await saveAlertSettings(await actorOf(session), {
    quietStart: field(formData, "quietStart"),
    quietEnd: field(formData, "quietEnd"),
    timeZone: field(formData, "timeZone"),
  });
  redirect(
    `${alertsListHref()}?settings=${result.ok ? "saved" : result.error}`,
  );
}

export async function sendTestAlertAction(): Promise<void> {
  const session = await requirePermission("alerts.act");
  const outcome = await sendTestAlert(await actorOf(session), {
    environment: appEnvironment(process.env),
  });
  const test =
    outcome === "inserted" || outcome === "reopened"
      ? "sent"
      : outcome === "deduplicated"
        ? "waiting"
        : "failed";
  redirect(`${alertsListHref()}?test=${test}`);
}
