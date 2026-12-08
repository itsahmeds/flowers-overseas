/**
 * @purpose /admin/subscriptions actions: move a delivery, cancel one delivery, cancel the plan
 * @spec 049
 *
 * Thin (`plan/01` §5): `requirePermission("subscriptions.manage")` is the first statement, then one
 * command of `@/modules/subscriptions` in its admin-context transaction (each change audited by
 * `0058_subscription_audit`'s triggers, actor `admin:{uuid}`), then a redirect back to the plan
 * naming the outcome. The URL carries ids and an outcome code only.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { FormFieldsSchema } from "@/lib/boundary";
import { sendPlanCancelled } from "@/lib/plan-emails";
import { adminRequestId, requirePermission } from "@/modules/admin";
import { adminRefundDeps } from "@/modules/payments";
import {
  adminCancelDelivery,
  adminCancelPlan,
  adminMoveDelivery,
} from "@/modules/subscriptions";

import { PLANS_BASE } from "./view";

function fieldsOf(formData: FormData) {
  const fields = FormFieldsSchema.parse(formData);
  return (key: string): string => fields[key] ?? "";
}

async function actorOf(
  permission: Awaited<ReturnType<typeof requirePermission>>,
) {
  return { userId: permission.userId, requestId: await adminRequestId() };
}

function back(planId: string, result: string): never {
  redirect(`${PLANS_BASE}/${planId}?result=${result}`);
}

/** The plan id every form carries; a malformed one goes back to the list. */
function planIdOf(text: (key: string) => string): string {
  const id = z.uuid().safeParse(text("plan"));
  if (!id.success) redirect(PLANS_BASE);
  return id.data;
}

export async function movePlanDeliveryAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("subscriptions.manage");
  const text = fieldsOf(formData);
  const planId = planIdOf(text);
  const delivery = z.uuid().safeParse(text("delivery"));
  const date = z.iso.date().safeParse(text("date"));
  if (!delivery.success || !date.success) back(planId, "other");
  const result = await adminMoveDelivery(await actorOf(session), {
    deliveryId: delivery.data,
    date: date.data,
  });
  back(planId, result.ok ? "moved" : result.code);
}

export async function cancelPlanDeliveryAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("subscriptions.manage");
  const text = fieldsOf(formData);
  const planId = planIdOf(text);
  const delivery = z.uuid().safeParse(text("delivery"));
  if (!delivery.success) back(planId, "other");
  const refunds = adminRefundDeps();
  if (refunds === null) back(planId, "noRefunds");
  const outcome = await adminCancelDelivery(
    await actorOf(session),
    delivery.data,
    refunds,
  );
  back(planId, outcome === "cancelled" ? "deliveryCancelled" : outcome);
}

export async function cancelPlanAction(formData: FormData): Promise<void> {
  const session = await requirePermission("subscriptions.manage");
  const planId = planIdOf(fieldsOf(formData));
  const refunds = adminRefundDeps();
  if (refunds === null) back(planId, "noRefunds");
  const outcome = await adminCancelPlan(
    await actorOf(session),
    planId,
    refunds,
    sendPlanCancelled,
  );
  back(planId, outcome === "cancelled" ? "planCancelled" : outcome);
}
