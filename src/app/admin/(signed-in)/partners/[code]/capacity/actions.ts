/**
 * @purpose POST /admin/partners/[code]/capacity: an admin's capacity, day off and usual-number edits for one florist, through spec 024's commands
 * @spec 024
 *
 * Thin (`plan/01` §5): `requirePermission("capacity.edit")` is the first statement, the florist
 * comes from the bound code (never the form), the form is parsed by `dayFormOf` (zod), and
 * `runDayForm` runs the command as the admin (one audited admin transaction; the commands purge
 * `delivery:{iso2}` for a date in the next 21 days). An admin's day off on a date with orders
 * needs a reason, which becomes the audit row's reason, and answers with the orders still with
 * the florist, each linked for spec 020's reroute. The answer comes back to the form in admin
 * words; nothing goes in the URL.
 */
"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { FormFieldsSchema } from "@/lib/boundary";
import { logger } from "@/lib/logger";
import { adminRequestId, adminT, requirePermission } from "@/modules/admin";
import {
  PARTNER_ACTIONS,
  partnerAdminRunner,
  partnerHead,
} from "@/modules/partners";
import {
  type CapacityCommandResult,
  runDayForm,
} from "@/modules/partners/capacity/commands";
import {
  type DayActionState,
  type DayForm,
  type DayOutcome,
  dayFormOf,
  dayOutcomeOf,
  dayStatusOf,
} from "@/modules/partners/capacity/days-form";
import {
  ordersToReroute,
  partnerTimeZone,
} from "@/modules/partners/capacity/read";
import { adminDayLabel } from "./rows";

const MinSchema = z.coerce.number().int().min(0).max(500).catch(0);

/** What the admin reads after a post: a refusal names its numbers, a day off its orders. */
function messageOf(
  outcome: DayOutcome,
  form: DayForm | null,
  min: number,
): string {
  switch (outcome.kind) {
    case "saved":
      return adminT("admin.partners.capacity.saved");
    case "error":
      return adminT("admin.partners.capacity.error.title");
    case "invalid":
      return form?.intent === "default"
        ? adminT("admin.partners.capacity.usual.error")
        : adminT("admin.partners.capacity.edit.error", { min });
    case "belowCommitted":
      return adminT("admin.partners.capacity.refused.belowCommitted", {
        committed: outcome.committed,
      });
    case "usualBelowCommitted":
      return adminT("admin.partners.capacity.usual.belowCommitted", {
        committed: outcome.committed,
      });
    case "reasonRequired":
      return adminT("admin.partners.capacity.dayOffDialog.reasonRequired");
    case "dayOffHasOrders":
      // A florist's refusal; an admin is asked for a reason instead.
      return adminT("admin.partners.capacity.error.title");
  }
}

export async function saveCapacityDayAction(
  code: string,
  _previous: DayActionState,
  formData: FormData,
): Promise<DayActionState> {
  const session = await requirePermission("capacity.edit");
  const requestId = await adminRequestId();
  const head = await partnerHead({ userId: session.userId, requestId }, code);
  const form = dayFormOf(formData);
  const min = MinSchema.parse(FormFieldsSchema.parse(formData)["min"]);
  let outcome: DayOutcome;
  let result: CapacityCommandResult | null = null;
  if (head === undefined || form === null) {
    outcome = { kind: head === undefined ? "error" : "invalid" };
  } else {
    try {
      result = await runDayForm(
        {
          kind: "admin",
          userId: session.userId,
          roles: session.roles,
          ...(form.intent === "off" && form.reason !== undefined
            ? { reason: form.reason }
            : {}),
        },
        head.id,
        form,
      );
      outcome = dayOutcomeOf(form, result);
    } catch (error) {
      logger.error(
        {
          code: "capacity_save_failed",
          error: error instanceof Error ? error.name : "unknown",
        },
        "admin.partners.capacity",
      );
      outcome = { kind: "error" };
    }
  }
  const state: DayActionState = {
    status: dayStatusOf(outcome),
    message: messageOf(outcome, form, min),
  };
  if (outcome.kind !== "saved" || head === undefined) return state;
  revalidatePath(`/admin/partners/${encodeURIComponent(head.code)}/capacity`);
  const affected = result?.ok === true ? result.affectedAssignmentIds : [];
  if (form?.intent !== "off" || affected.length === 0) return state;
  const { orders, timeZone } = await partnerAdminRunner(
    { userId: session.userId, requestId, action: PARTNER_ACTIONS.read },
    async (db) => ({
      orders: await ordersToReroute(db, affected),
      timeZone: await partnerTimeZone(db, head.id),
    }),
  );
  return {
    ...state,
    message: adminT("admin.partners.capacity.reroute.banner", {
      date: adminDayLabel(form.date, timeZone),
      count: orders.length,
    }),
    reroute: orders.map((order) => ({
      reference: order.reference,
      href: `/admin/orders/${order.orderId}`,
    })),
  };
}
