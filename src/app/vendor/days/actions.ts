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
 *
 * The shop (TASK-585, ORD-8): the page binds the shop it showed (`saveDayAction.bind(null,
 * partnerId)`); the action takes it only when it is one of the member's memberships read on this
 * request (`chosenShop`), so a member of two shops saves each shop's days and a forged id writes
 * nothing. The id is parsed first (`ShopIdSchema`): a post with none saves nothing rather than the
 * first shop.
 */
"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { COMPANY } from "@/config/company";
import { FLORIST_PATHS } from "@/config/florists";
import { logger } from "@/lib/logger";
import { floristTranslator } from "@/modules/partners/auth/copy";
import { runDayForm } from "@/modules/partners/capacity/commands";
import {
  type DayActionState,
  type DayOutcome,
  dayFormOf,
  dayOutcomeOf,
  dayStatusOf,
} from "@/modules/partners/capacity/days-form";

import { currentFloristContext } from "../request";
import { chosenShop } from "./shop";

/** The bound shop comes back from the browser: a uuid, or nothing is saved (never the first shop). */
const ShopIdSchema = z.uuid();

export async function saveDayAction(
  shopId: string,
  _previous: DayActionState,
  formData: FormData,
): Promise<DayActionState> {
  const context = await currentFloristContext();
  if (context === null) redirect(FLORIST_PATHS.signIn);
  const t = floristTranslator(context.locale);
  const shop = ShopIdSchema.safeParse(shopId);
  const partnerId = shop.success
    ? chosenShop(context.memberships, shop.data)?.partnerId
    : undefined;
  const form = dayFormOf(formData);
  let outcome: DayOutcome;
  if (form === null || partnerId === undefined) {
    outcome = { kind: "invalid" };
  } else {
    try {
      outcome = dayOutcomeOf(
        form,
        await runDayForm(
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
      case "reasonRequired":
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
