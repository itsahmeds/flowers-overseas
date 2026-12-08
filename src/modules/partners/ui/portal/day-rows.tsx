/**
 * One "Your days" row in the florist's words (spec 024 §5.3, AC-30; TASK-498): the date's weekday
 * and day on the destination's clock (noon, so no DST change moves a date), the busy-day marker by
 * occasion name, "{booked} of {capacity} booked" or the state in words, the "Set by" badge, and
 * the editor for a date the florist may change. No price, no surcharge.
 */

import { OCCASIONS } from "@/config/catalogue/occasions.data";
import { instantAt } from "@/modules/geo";
import { formatDate, formatDateParts } from "@/modules/i18n";

import type { FloristTranslator } from "../../auth/copy.ts";
import type { FloristDayRow } from "../../capacity/view.ts";
import { DayEditForm, type DayEditFormProps } from "./DayEditForm.tsx";
import type { DayRowView } from "./DayList.tsx";

const NOON = 12 * 60;

/** The occasion's name, or none for a key the catalogue does not know. */
function occasionName(
  key: string | null,
  catalog: (key: string) => string,
): string | undefined {
  const occasion = OCCASIONS.find((candidate) => candidate.key === key);
  return occasion === undefined ? undefined : catalog(occasion.labelKey);
}

export function dayRowView(
  row: FloristDayRow,
  input: {
    readonly action: DayEditFormProps["action"];
    readonly t: FloristTranslator;
    readonly catalog: (key: string) => string;
    readonly locale: "en" | "pl" | "de";
    readonly zone: string;
    readonly usual: number;
  },
): DayRowView {
  const { t, locale, zone } = input;
  const instant = instantAt(row.date, NOON, zone);
  const parts = formatDateParts(instant, locale, zone, "deliveryDate");
  const label = formatDate(instant, locale, "deliveryDate", zone);
  const occasion = occasionName(row.occasionKey, input.catalog);
  const status = {
    open: t("florist.days.booked", {
      booked: row.booked,
      capacity: row.capacity,
    }),
    dayOff: t("florist.days.dayOff"),
    notSet: t("florist.days.busy", { occasion: occasion ?? "" }),
    noDelivery: t("florist.days.noDelivery"),
    holiday: t("florist.days.holiday"),
  }[row.state];
  const idBase = `day-${row.date}`;
  return {
    date: row.date,
    weekday: parts.weekday,
    day: parts.day,
    status,
    tone:
      row.state === "dayOff"
        ? "off"
        : row.state === "noDelivery" || row.state === "holiday"
          ? "na"
          : "plain",
    ...(occasion === undefined || row.state === "notSet"
      ? {}
      : { busy: t("florist.days.busy", { occasion }) }),
    ...(row.setBy === null
      ? {}
      : {
          badge:
            row.setBy === "florist"
              ? t("florist.days.setByYou")
              : t("florist.days.setByUs"),
        }),
    ...(row.state === "notSet" ? { note: t("florist.days.notSet") } : {}),
    ...(row.editable
      ? {
          edit: {
            summary:
              row.state === "notSet"
                ? t("florist.days.setNumber")
                : t("florist.days.change"),
            summaryLabel:
              row.state === "notSet"
                ? t("florist.days.setNumberLabel", { date: label })
                : t("florist.days.changeLabel", { date: label }),
            form: (
              <DayEditForm
                action={input.action}
                date={row.date}
                idBase={idBase}
                value={Math.max(row.capacity, row.booked)}
                min={row.booked}
                dayOff={row.state === "dayOff"}
                labels={{
                  label: t("florist.days.edit.label"),
                  have: t("florist.days.edit.have", {
                    committed: row.booked,
                  }),
                  hint: t("florist.days.edit.hint", { min: row.booked }),
                  save: t("florist.days.edit.save"),
                  saving: t("florist.days.edit.saving"),
                  useUsual: t("florist.days.edit.useUsual", {
                    usual: input.usual,
                  }),
                  dayOff: t("florist.days.edit.dayOff"),
                  reopen: t("florist.days.edit.reopen"),
                  fewer: t("florist.days.edit.fewer"),
                  more: t("florist.days.edit.more"),
                }}
              />
            ),
          },
        }
      : {}),
  };
}
