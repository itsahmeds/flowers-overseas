/**
 * @purpose The admin Capacity tab's rows and editors: the florist screen's day row and editor in admin words
 * @spec 024
 *
 * The admin Capacity tab's rows and editors (spec 024 §5.3 last row: "same component as the
 * florist screen, admin copy"; TASK-498; artboards `admin-florist-capacity-desktop` and
 * `-mobile`). The florist screen's `DayRow` and `DayEditForm`, given admin words: the
 * calendar's Peak chip and the occasion name, "{booked} of {capacity} booked", "Set by florist"
 * or "Set by admin", the calendar's words for a day nobody delivers, and an editor only with
 * `capacity.edit`. The editor adds the audit note, the day-off question on a date with orders,
 * and "This florist marked the day as a day off." English only (spec 012 §13 Q9); dates on the
 * destination's clock at noon, so no DST change moves one.
 */
import { createTranslator } from "next-intl";
import type { ReactElement } from "react";

import { OCCASIONS } from "@/config/catalogue/occasions.data";
import { ADMIN_LOCALE, adminT } from "@/modules/admin";
import { addDays, instantAt } from "@/modules/geo";
import {
  formatDate,
  formatDateParts,
  formatList,
  loadMessages,
} from "@/modules/i18n";
import {
  type WeekdayRule,
  regularDeliveryDay,
} from "@/modules/partners/capacity/capacity";
import type { FloristDayRow } from "@/modules/partners/capacity/view";
import {
  DayEditForm,
  type DayEditFormProps,
} from "@/modules/partners/ui/portal/DayEditForm";
import type { DayRowView } from "@/modules/partners/ui/portal/DayList";
import { AdminChip } from "@/modules/ui/admin/AdminData";

const NOON = 12 * 60;

/** A Monday: the reference week the usual weekdays are named from. */
const A_MONDAY = "2024-01-01";

/** "Sun 14 Feb 2027": the date with its weekday and year, on the destination's clock. */
export function adminDayLabel(date: string, zone: string): string {
  const instant = instantAt(date, NOON, zone);
  const { weekday } = formatDateParts(
    instant,
    ADMIN_LOCALE,
    zone,
    "deliveryDate",
  );
  return `${weekday} ${formatDate(instant, ADMIN_LOCALE, "dayMonthYear", zone)}`;
}

/** The occasion's English name from the public catalogue, or none for an unknown key. */
function occasionName(key: string | null): string | undefined {
  const occasion = OCCASIONS.find((candidate) => candidate.key === key);
  if (occasion === undefined) return undefined;
  const catalog = createTranslator({
    locale: ADMIN_LOCALE,
    messages: loadMessages(ADMIN_LOCALE, ["catalog"]),
  }) as unknown as (key: string) => string;
  return catalog(occasion.labelKey);
}

/** The country's usual delivery weekdays in words: "Monday to Saturday", or a list. */
export function usualWeekdays(rule: WeekdayRule): string {
  const week = Array.from({ length: 7 }, (_, offset) =>
    addDays(A_MONDAY, offset),
  );
  const usual = week.flatMap((date, index) =>
    regularDeliveryDay(rule, date) ? [index] : [],
  );
  const name = (index: number) =>
    formatDateParts(
      instantAt(week[index] ?? A_MONDAY, NOON, "UTC"),
      ADMIN_LOCALE,
      "UTC",
    ).weekday;
  const first = usual[0];
  const last = usual.at(-1);
  const contiguous =
    first !== undefined &&
    last !== undefined &&
    usual.length > 2 &&
    last - first === usual.length - 1;
  return contiguous
    ? adminT("admin.partners.capacity.usual.weekdays", {
        first: name(first),
        last: name(last),
      })
    : formatList(usual.map(name), ADMIN_LOCALE);
}

export interface AdminDayRowInput {
  readonly action: DayEditFormProps["action"];
  readonly zone: string;
  readonly usual: number;
  /** `capacity.edit`: without it no row has an editor. */
  readonly canEdit: boolean;
}

function PeakMarker({ occasion }: { readonly occasion: string }): ReactElement {
  return (
    <span className="inline-flex flex-wrap items-center gap-[8px]">
      <AdminChip tone="warn">{adminT("admin.calendar.kind.peak")}</AdminChip>
      <span>{occasion}</span>
    </span>
  );
}

function rowEditor(
  row: FloristDayRow,
  input: AdminDayRowInput,
  label: string,
): DayRowView["edit"] {
  const dayOff = row.state === "dayOff";
  return {
    summary:
      row.state === "notSet"
        ? adminT("admin.partners.capacity.setNumber")
        : adminT("admin.calendar.edit"),
    summaryLabel: adminT("admin.partners.capacity.editLabel", { date: label }),
    form: (
      <DayEditForm
        action={input.action}
        date={row.date}
        idBase={`day-${row.date}`}
        value={Math.max(row.capacity, row.booked)}
        min={row.booked}
        dayOff={dayOff}
        labels={{
          label: adminT("admin.partners.capacity.edit.label"),
          have: adminT("admin.partners.capacity.edit.committed", {
            committed: row.booked,
          }),
          hint: adminT("admin.partners.capacity.edit.hint", {
            min: row.booked,
          }),
          save: adminT("admin.calendar.editor.save"),
          saving: adminT("admin.calendar.editor.save"),
          useUsual: adminT("admin.partners.capacity.edit.useUsual", {
            usual: input.usual,
          }),
          dayOff: adminT("admin.partners.capacity.edit.dayOff"),
          reopen: adminT("admin.partners.capacity.edit.reopen"),
          fewer: adminT("admin.partners.capacity.edit.fewer"),
          more: adminT("admin.partners.capacity.edit.more"),
          audit: adminT("admin.partners.capacity.edit.audit"),
          rerouteOpen: adminT("admin.partners.capacity.reroute.open"),
          ...(dayOff && row.setBy === "florist"
            ? {
                dayOffNote: adminT("admin.partners.capacity.edit.offByFlorist"),
              }
            : {}),
        }}
        {...(row.booked > 0
          ? {
              confirmDayOff: {
                title: adminT("admin.partners.capacity.dayOffDialog.title", {
                  date: label,
                }),
                body: adminT("admin.partners.capacity.dayOffDialog.body", {
                  count: row.booked,
                }),
                reason: adminT("admin.partners.capacity.dayOffDialog.reason"),
                keep: adminT("admin.partners.capacity.dayOffDialog.keep"),
                confirm: adminT("admin.partners.capacity.dayOffDialog.confirm"),
              },
            }
          : {})}
      />
    ),
  };
}

/** One Capacity tab row in admin words. */
export function adminDayRowView(
  row: FloristDayRow,
  input: AdminDayRowInput,
): DayRowView {
  const instant = instantAt(row.date, NOON, input.zone);
  const parts = formatDateParts(
    instant,
    ADMIN_LOCALE,
    input.zone,
    "deliveryDate",
  );
  const occasion = occasionName(row.occasionKey);
  const status = {
    open: adminT("admin.partners.capacity.booked", {
      booked: row.booked,
      capacity: row.capacity,
    }),
    dayOff: adminT("admin.partners.capacity.dayOff"),
    notSet: adminT("admin.partners.capacity.notSet"),
    noDelivery: adminT("admin.calendar.state.notDeliveryDay"),
    holiday: adminT("admin.calendar.suggestDialog.status.closedHoliday"),
  }[row.state];
  const edit =
    input.canEdit && row.editable
      ? rowEditor(row, input, adminDayLabel(row.date, input.zone))
      : undefined;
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
    ...(occasion === undefined
      ? {}
      : { marker: <PeakMarker occasion={occasion} /> }),
    ...(row.setBy === null
      ? {}
      : {
          badge:
            row.setBy === "florist"
              ? adminT("admin.partners.capacity.setByFlorist")
              : adminT("admin.partners.capacity.setByAdmin"),
        }),
    ...(edit === undefined ? {} : { edit }),
  };
}
