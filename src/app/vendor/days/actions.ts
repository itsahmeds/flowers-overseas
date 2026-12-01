/**
 * @purpose POST {base}/days: the florist's capacity, day off and usual-number edits, each through spec 024's commands
 * @spec 024
 *
 * Spec 024 §5.2 "Commands", §5.3 (AC-23, AC-30; TASK-498). One server action for every button of
 * "Your days": the session gives the florist and its partner (never the form), the form is parsed
 * by `dayFormOf` (zod), the command runs in the florist's own partner context (row-level security
 * keeps it to its own rows; the usual number in the system context after the same membership
 * check), and the answer comes back in the florist's language. A saved edit re-renders the page;
 * the commands purge `delivery:{iso2}` themselves for a date in the next 21 days.
 */
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { COMPANY } from "@/config/company";
import { FLORIST_PATHS } from "@/config/florists";
import { logger } from "@/lib/logger";
import { floristTranslator } from "@/modules/partners/auth/copy";
import {
  type CapacityActor,
  type CapacityCommandResult,
  addFloristDayOff,
  clearFloristDayCapacity,
  removeFloristDayOff,
  setFloristDayCapacity,
  setFloristDefaultCapacity,
} from "@/modules/partners/capacity/commands";
import {
  type DayActionState,
  type DayForm,
  type DayOutcome,
  dayFormOf,
  dayOutcomeOf,
  dayStatusOf,
} from "@/modules/partners/capacity/days-form";

import { currentFloristContext } from "../request";

function run(
  actor: CapacityActor,
  partnerId: string,
  form: DayForm,
): Promise<CapacityCommandResult> {
  switch (form.intent) {
    case "set":
      return setFloristDayCapacity(actor, partnerId, {
        date: form.date,
        capacity: form.capacity,
      });
    case "usual":
      return clearFloristDayCapacity(actor, partnerId, { date: form.date });
    case "off":
      return addFloristDayOff(actor, partnerId, {
        date: form.date,
        reason: "day_off",
      });
    case "on":
      return removeFloristDayOff(actor, partnerId, { date: form.date });
    case "default":
      return setFloristDefaultCapacity(actor, partnerId, {
        capacity: form.capacity,
      });
  }
}

export async function saveDayAction(
  _previous: DayActionState,
  formData: FormData,
): Promise<DayActionState> {
  const context = await currentFloristContext();
  if (context === null) redirect(FLORIST_PATHS.signIn);
  const t = floristTranslator(context.locale);
  const partnerId = context.memberships[0]?.partnerId;
  const form = dayFormOf(formData);
  let outcome: DayOutcome;
  if (form === null || partnerId === undefined) {
    outcome = { kind: "invalid" };
  } else {
    try {
      outcome = dayOutcomeOf(
        form,
        await run(
          {
            kind: "florist",
            userId: context.userId,
            partnerIds: context.memberships.map((m) => m.partnerId),
          },
          partnerId,
          form,
        ),
      );
    } catch (error) {
      logger.error(
        {
          code: "days_save_failed",
          error: error instanceof Error ? error.name : "unknown",
        },
        "florist.days",
      );
      outcome = { kind: "error" };
    }
  }
  if (outcome.kind === "saved") revalidatePath(FLORIST_PATHS.days);
  const message = (() => {
    switch (outcome.kind) {
      case "saved":
        return t("florist.days.saved");
      case "error":
        return t("florist.days.error");
      case "invalid":
        return form?.intent === "default"
          ? t("florist.days.usual.error")
          : t("florist.days.edit.error", { min: 0 });
      case "belowCommitted":
        return t("florist.days.refused.belowCommitted", {
          committed: outcome.committed,
        });
      case "usualBelowCommitted":
        return t("florist.days.usual.belowCommitted", {
          committed: outcome.committed,
        });
      case "dayOffHasOrders":
        return t("florist.days.refused.dayOffHasOrders", {
          support: COMPANY.contact.phoneDisplay,
        });
    }
  })();
  return { status: dayStatusOf(outcome), message };
}
