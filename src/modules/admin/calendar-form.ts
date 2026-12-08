/**
 * The admin calendar editor's form, read into `CalendarDayInputSchema`'s shape (spec 024 §5.2,
 * §5.3, AC-31; TASK-498). Pure: the command's schema is the boundary, so a field that is not a
 * value reaches it as `NaN` and is refused there with the rest. Blanks are absent; a closed day
 * carries no surcharge, order-by or cap however the form was filled; the surcharge is typed in
 * major units of the country's currency and becomes integer minor units here.
 */
import { isCurrencyCode } from "@/config/currencies";
import { FormFieldsSchema } from "@/lib/boundary";

import { amountTextToMinor } from "./discounts";

function text(formData: FormData, name: string): string {
  return (FormFieldsSchema.parse(formData)[name] ?? "").trim();
}

/** A whole number typed in a field; absent when blank, `NaN` (refused by the schema) when not. */
function whole(formData: FormData, name: string): number | undefined {
  const value = text(formData, name);
  if (value === "") return undefined;
  return /^\d{1,6}$/u.test(value) ? Number(value) : Number.NaN;
}

/** The editor's fields as `CalendarDayInputSchema` reads them; blanks are absent. */
export function calendarDayInputOf(
  formData: FormData,
): Record<string, unknown> {
  const kind = text(formData, "kind");
  const currency = text(formData, "currency");
  const surchargeText = text(formData, "surcharge");
  const surcharge =
    surchargeText === ""
      ? undefined
      : isCurrencyCode(currency)
        ? amountTextToMinor(surchargeText, currency)
        : -1;
  const daysBefore = whole(formData, "orderByDays");
  const localTime = text(formData, "orderByTime");
  const orderCap = whole(formData, "orderCap");
  const occasionKey = text(formData, "occasionKey");
  const note = text(formData, "note");
  const peak = kind === "peak";
  return {
    countryIso: text(formData, "iso2"),
    date: text(formData, "date"),
    kind,
    ...(peak && occasionKey !== "" ? { occasionKey } : {}),
    ...(peak && surcharge !== undefined && surcharge !== null
      ? { surcharge: { amountMinor: surcharge < 0 ? Number.NaN : surcharge } }
      : {}),
    ...(peak && (daysBefore !== undefined || localTime !== "")
      ? { orderBy: { daysBefore, localTime } }
      : {}),
    ...(peak && orderCap !== undefined ? { orderCap } : {}),
    ...(note === "" ? {} : { note }),
  };
}
