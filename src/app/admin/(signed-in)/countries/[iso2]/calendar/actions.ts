/**
 * @purpose POST /admin/countries/[iso2]/calendar: save, retire and suggest peak and closed days
 * @spec 024
 *
 * Thin (`plan/01` §5): `requirePermission("calendar.edit")` is each action's first statement,
 * then the form is read into the command's input (zod parses it there), then spec 024's command
 * (`upsertCalendarDay`, `retireCalendarDay`, `applyPeakSuggestions`; each one admin transaction,
 * audited by trigger, invalidating `delivery:{iso2}` and `catalog:{iso2}` after commit), then a
 * redirect back to the same month and date that names the outcome. A refusal writes nothing.
 * The query carries outcome codes and numbers only.
 */
"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { FormFieldsSchema, FormListsSchema } from "@/lib/boundary";
import { withAdminContext } from "@/lib/db";
import { requirePermission } from "@/modules/admin";
import { MonthSchema } from "@/modules/admin/calendar";
import { calendarDayInputOf } from "@/modules/admin/calendar-form";
import {
  type CalendarCommandResult,
  applyPeakSuggestions,
  retireCalendarDay,
  upsertCalendarDay,
} from "@/modules/geo/db/calendar-commands";

const Iso2Schema = z.string().regex(/^[A-Z]{2}$/u);
const DateSchema = z.iso.date();

function text(formData: FormData, name: string): string {
  const value = FormFieldsSchema.parse(formData)[name];
  return typeof value === "string" ? value.trim() : "";
}

/** The page the action returns to, with the outcome in its query. */
function back(
  formData: FormData,
  outcome: Readonly<Record<string, string>>,
): never {
  const fields = FormFieldsSchema.parse(formData);
  const iso2 = Iso2Schema.safeParse(fields["iso2"]?.trim());
  if (!iso2.success) redirect("/admin/countries");
  const params = new URLSearchParams();
  const month = MonthSchema.safeParse(fields["month"]?.trim());
  if (month.success) params.set("month", month.data);
  const date = DateSchema.safeParse(fields["date"]?.trim());
  if (date.success) params.set("date", date.data);
  for (const [key, value] of Object.entries(outcome)) params.set(key, value);
  redirect(`/admin/countries/${iso2.data}/calendar?${params.toString()}`);
}

function outcomeOf(
  result: CalendarCommandResult,
  saved: string,
): Record<string, string> {
  if (result.ok) return { result: saved };
  if (result.reason === "CAP_BELOW_HELD") {
    return { result: result.reason, held: String(result.held) };
  }
  return { result: result.reason };
}

export async function saveCalendarDayAction(formData: FormData): Promise<void> {
  const session = await requirePermission("calendar.edit");
  const result = await upsertCalendarDay(
    { userId: session.userId, roles: session.roles },
    calendarDayInputOf(formData),
  );
  back(formData, outcomeOf(result, "saved"));
}

export async function retireCalendarDayAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("calendar.edit");
  const result = await retireCalendarDay(
    { userId: session.userId, roles: session.roles },
    { countryIso: text(formData, "iso2"), id: text(formData, "id") },
  );
  back(formData, outcomeOf(result, "retired"));
}

export async function applyPeakSuggestionsAction(
  formData: FormData,
): Promise<void> {
  const session = await requirePermission("calendar.edit");
  const actor = { userId: session.userId, roles: session.roles };
  const input = calendarDayInputOf(formData);
  const results = await applyPeakSuggestions(
    actor,
    {
      iso2: text(formData, "iso2"),
      year: Number(text(formData, "year")),
      dates: FormListsSchema.parse(formData)["dates"] ?? [],
      defaults: {
        ...("surcharge" in input ? { surcharge: input["surcharge"] } : {}),
        ...("orderBy" in input ? { orderBy: input["orderBy"] } : {}),
        ...("orderCap" in input ? { orderCap: input["orderCap"] } : {}),
      },
    },
    (fn) =>
      withAdminContext(
        { userId: session.userId, action: "calendar.suggest" },
        fn,
      ),
  );
  const refused = results.find((result) => !result.ok);
  back(
    formData,
    refused === undefined
      ? {
          result: "applied",
          count: String(results.filter((result) => result.ok).length),
        }
      : outcomeOf(refused, "applied"),
  );
}
