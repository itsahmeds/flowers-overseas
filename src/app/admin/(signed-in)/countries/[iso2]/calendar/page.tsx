/**
 * @purpose GET /admin/countries/[iso2]/calendar: one country's month of peak and closed days, capacity per date, the florist breakdown and the day editor
 * @spec 024
 *
 * Spec 024 §2 "Admin calendar", §5.3 (AC-29, AC-31; TASK-498), after
 * `docs/design/wireframes/admin-country-calendar-desktop.dc.html` and `-mobile`. Admin layout,
 * English, SSR `no-store`; any admin role reads it. Per date: kind, occasion, surcharge,
 * order-by (the instant buyers see, in the country's zone named by city), cap, florist sum, held,
 * remaining and state; for the chosen date (`?date=`) the florists behind the number. Without
 * `calendar.edit` the editor, Retire and Suggest are absent with one sentence why. A `demo`
 * country, or a live one with `delivery.capacity` off, keeps its capacity columns blank and stays
 * editable. Query keys: `month` (`YYYY-MM`), `date` (`YYYY-MM-DD`) and the actions' outcome codes.
 */
import { notFound } from "next/navigation";
import type { ReactElement, ReactNode } from "react";
import { z } from "zod";

import { OCCASIONS } from "@/config/catalogue/occasions.data";
import { isCurrencyCode } from "@/config/currencies";
import {
  adminRequestId,
  adminT,
  can,
  catalogueBackupWarning,
  minorToAmountText,
  requireAdminPage,
  zoneCity,
} from "@/modules/admin";
import {
  type CalendarMonthDay,
  type CountryCalendarView,
  MonthSchema,
  countryCalendar,
} from "@/modules/admin/calendar";
import { addDays, instantAt, minuteOfDay, zonedDate } from "@/modules/geo";
import { suggestPeakDays } from "@/modules/geo/db/calendar-commands";
import { withAdminContext } from "@/lib/db";
import {
  formatDate,
  formatDateParts,
  formatMoney,
  formatNumber,
  formatRegionName,
} from "@/modules/i18n";
import { AdminActionDialog } from "@/modules/ui/admin/AdminActionDialog";
import {
  AdminButton,
  AdminRefusal,
  AdminToast,
  adminButtonClass,
} from "@/modules/ui/admin/AdminControls";
import {
  AdminCell,
  AdminChip,
  AdminCode,
  AdminField,
  AdminRow,
  AdminTable,
  adminControlClass,
} from "@/modules/ui/admin/AdminData";
import {
  AdminBackLink,
  AdminBanner,
  AdminCard,
  AdminKeyValues,
  AdminQuiet,
  AdminRecordHead,
  AdminSection,
} from "@/modules/ui/admin/AdminRecord";

import { AdminFrame } from "../../../frame";
import { CountryStatusChip } from "../../status";
import {
  applyPeakSuggestionsAction,
  retireCalendarDayAction,
  saveCalendarDayAction,
} from "./actions";

export const dynamic = "force-dynamic";

const QuerySchema = z
  .object({
    month: MonthSchema.optional().catch(undefined),
    date: z.iso.date().optional().catch(undefined),
    result: z
      .enum([
        "saved",
        "retired",
        "applied",
        "CAP_BELOW_HELD",
        "invalid",
        "not_found",
        "forbidden",
      ])
      .optional()
      .catch(undefined),
    held: z.coerce.number().int().nonnegative().optional().catch(undefined),
    count: z.coerce.number().int().nonnegative().optional().catch(undefined),
  })
  .catch({});
type Query = z.infer<typeof QuerySchema>;

const NOON = 12 * 60;

/** The calendar's view of one date in the country's zone: weekday, day, and the date in words. */
function dateWords(date: string, zone: string) {
  const instant = instantAt(date, NOON, zone);
  return {
    parts: formatDateParts(instant, "en", zone, "deliveryDate"),
    short: formatDate(instant, "en", "deliveryDate", zone),
    long: formatDate(instant, "en", "dayMonthYear", zone),
  };
}

function occasionName(key: string | null): string | undefined {
  const occasion = OCCASIONS.find((candidate) => candidate.key === key);
  return occasion === undefined
    ? undefined
    : adminT(occasion.labelKey as Parameters<typeof adminT>[0]);
}

function surchargeText(
  day: CalendarMonthDay,
  currency: string,
): string | undefined {
  const amount = day.row?.surchargeMinor ?? null;
  return amount === null || !isCurrencyCode(currency)
    ? undefined
    : formatMoney({ amountMinor: amount, currency }, "en");
}

/** The order-by as the instant buyers see it: "Fri 12 Feb, 18:00 Warsaw time". */
function orderByText(day: CalendarMonthDay, zone: string): string | undefined {
  const rule = day.row?.orderBy ?? null;
  if (rule === null) return undefined;
  const instant = instantAt(
    addDays(day.date, -rule.daysBefore),
    minuteOfDay(rule.localTime),
    zone,
  );
  return adminT("admin.calendar.orderByAt", {
    date: formatDate(instant, "en", "deliveryDate", zone),
    time: rule.localTime,
    city: zoneCity(zone),
  });
}

function stateText(day: CalendarMonthDay): string | undefined {
  return day.state === null
    ? undefined
    : adminT(`admin.calendar.state.${day.state}`);
}

const STATE_TONE = {
  open: "ok",
  full: "bad",
  noFlorists: "warn",
  notDeliveryDay: "plain",
} as const;

function monthHref(iso2: string, month: string, date?: string): string {
  const params = new URLSearchParams({ month });
  if (date !== undefined) params.set("date", date);
  return `/admin/countries/${iso2}/calendar?${params.toString()}`;
}

/** The month grid: a table, Monday first, each date a link that selects it. */
function MonthGrid({
  view,
  month,
  selected,
}: {
  readonly view: CountryCalendarView;
  readonly month: string;
  readonly selected: string;
}): ReactElement {
  const first = view.days[0];
  const lead = first === undefined ? 0 : isoWeekdayIndex(first.date);
  const cells: (CalendarMonthDay | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...view.days,
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) =>
    cells.slice(index * 7, index * 7 + 7),
  );
  const headers = view.days
    .slice(0, 7)
    .toSorted((a, b) => isoWeekdayIndex(a.date) - isoWeekdayIndex(b.date))
    .map((day) => dateWords(day.date, view.timeZone).parts.weekday);
  const monthName = formatDate(
    instantAt(`${month}-01`, NOON, view.timeZone),
    "en",
    "monthYear",
    view.timeZone,
  );
  return (
    <div className="bg-card overflow-x-auto rounded-[12px] shadow-[inset_0_0_0_1px_var(--color-rule)]">
      <table className="w-full table-fixed border-collapse text-[13px]">
        <caption className="text-ink-3 px-[14px] py-[10px] text-start text-[13px]">
          {adminT("admin.calendar.caption", { month: monthName })}
        </caption>
        <thead>
          <tr>
            {headers.map((name) => (
              <th
                key={name}
                scope="col"
                className="bg-paper-2 border-rule text-ink-3 border-y px-[8px] py-[6px] text-start text-[12px] font-bold uppercase"
              >
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, row) => (
            <tr key={week.find((day) => day !== null)?.date ?? row}>
              {week.map((day, column) =>
                day === null ? (
                  <td
                    key={`blank-${row}-${column}`}
                    className="border-rule border-b"
                  />
                ) : (
                  <GridCell
                    key={day.date}
                    day={day}
                    view={view}
                    month={month}
                    selected={day.date === selected}
                  />
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Monday 0 to Sunday 6. */
function isoWeekdayIndex(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}

function GridCell({
  day,
  view,
  month,
  selected,
}: {
  readonly day: CalendarMonthDay;
  readonly view: CountryCalendarView;
  readonly month: string;
  readonly selected: boolean;
}): ReactElement {
  const words = dateWords(day.date, view.timeZone);
  const occasion = occasionName(day.row?.occasionKey ?? null);
  const surcharge = surchargeText(day, view.currency);
  const held =
    day.capacity === null || !day.deliveryDay
      ? undefined
      : adminT("admin.calendar.held", {
          held: formatNumber(day.capacity.held, "en"),
          capacity: formatNumber(day.capacity.effective, "en"),
        });
  const kind = adminT(`admin.calendar.kind.${day.kind}`);
  const state = stateText(day);
  const name = [words.long, kind, occasion, held, state]
    .filter((part) => part !== undefined)
    .join(", ");
  return (
    <td className="border-rule h-[84px] border-s border-b p-0 align-top">
      <a
        href={monthHref(view.iso2, month, day.date)}
        aria-label={name}
        {...(selected ? { "aria-current": "date" as const } : {})}
        className={`grid h-full content-start gap-[2px] p-[6px] no-underline ${
          selected
            ? "bg-sage-wash shadow-[inset_0_0_0_2px_var(--color-ink)]"
            : ""
        } ${day.kind === "peak" ? "bg-butter" : ""}`}
      >
        <span className="text-[15px] font-bold tabular-nums">
          {words.parts.day}
        </span>
        {day.kind === "regular" ? null : (
          <span className="text-[12px] font-bold">{kind}</span>
        )}
        {occasion === undefined ? null : (
          <span className="text-[12px]">{occasion}</span>
        )}
        {surcharge === undefined ? null : (
          <span className="text-[12px] tabular-nums">+{surcharge}</span>
        )}
        {held === undefined ? null : (
          <span className="text-ink-2 text-[12px] tabular-nums">{held}</span>
        )}
        {state === undefined || day.state === null ? null : (
          <span>
            <AdminChip tone={STATE_TONE[day.state]}>{state}</AdminChip>
          </span>
        )}
      </a>
    </td>
  );
}

function capacityCells(
  day: CalendarMonthDay,
): readonly [ReactNode, ReactNode, ReactNode, ReactNode] {
  const blank = (
    <span className="text-ink-3">
      <span aria-hidden="true">·</span>
      <span className="sr-only">{adminT("admin.calendar.notCounted")}</span>
    </span>
  );
  if (day.capacity === null) return [blank, blank, blank, blank];
  const state =
    day.state === null ? (
      blank
    ) : (
      <AdminChip tone={STATE_TONE[day.state]}>{stateText(day)}</AdminChip>
    );
  if (!day.deliveryDay) return [blank, blank, blank, state];
  return [
    formatNumber(day.capacity.floristCapacity, "en"),
    formatNumber(day.capacity.held, "en"),
    formatNumber(day.capacity.remaining, "en"),
    state,
  ];
}

function MonthList({
  view,
  monthName,
}: {
  readonly view: CountryCalendarView;
  readonly monthName: string;
}): ReactElement {
  return (
    <AdminSection title={adminT("admin.calendar.list", { month: monthName })}>
      <div className="overflow-x-auto">
        <AdminTable
          caption={adminT("admin.calendar.list", { month: monthName })}
          columns={[
            { key: "date", label: adminT("admin.calendar.column.date") },
            { key: "kind", label: adminT("admin.calendar.column.kind") },
            { key: "occ", label: adminT("admin.calendar.column.occasion") },
            {
              key: "sur",
              label: adminT("admin.calendar.column.surcharge"),
              align: "end",
            },
            { key: "by", label: adminT("admin.calendar.column.orderBy") },
            {
              key: "cap",
              label: adminT("admin.calendar.column.cap"),
              align: "end",
            },
            {
              key: "flo",
              label: adminT("admin.calendar.column.florists"),
              align: "end",
            },
            {
              key: "held",
              label: adminT("admin.calendar.column.held"),
              align: "end",
            },
            {
              key: "rem",
              label: adminT("admin.calendar.column.remaining"),
              align: "end",
            },
            { key: "state", label: adminT("admin.calendar.column.state") },
          ]}
        >
          {view.days.map((day) => {
            const [florists, held, remaining, state] = capacityCells(day);
            return (
              <AdminRow key={day.date} highlight={day.kind === "peak"}>
                <AdminCell nowrap>
                  {dateWords(day.date, view.timeZone).short}
                </AdminCell>
                <AdminCell>
                  {adminT(`admin.calendar.kind.${day.kind}`)}
                </AdminCell>
                <AdminCell>
                  {occasionName(day.row?.occasionKey ?? null) ?? ""}
                </AdminCell>
                <AdminCell align="end">
                  {surchargeText(day, view.currency) ?? ""}
                </AdminCell>
                <AdminCell nowrap>
                  {orderByText(day, view.timeZone) ?? ""}
                </AdminCell>
                <AdminCell align="end">
                  {day.row?.orderCap === null || day.row === null
                    ? ""
                    : formatNumber(day.row.orderCap, "en")}
                </AdminCell>
                <AdminCell align="end">{florists}</AdminCell>
                <AdminCell align="end">{held}</AdminCell>
                <AdminCell align="end">{remaining}</AdminCell>
                <AdminCell>{state}</AdminCell>
              </AdminRow>
            );
          })}
        </AdminTable>
      </div>
      {view.days.every((day) => day.row === null) ? (
        <AdminQuiet>
          {adminT("admin.calendar.empty.title", { month: monthName })}.{" "}
          {adminT("admin.calendar.empty.body")}
        </AdminQuiet>
      ) : null}
    </AdminSection>
  );
}

/** The selected date: its facts, and the editor where the admin may change it. */
function SelectedDay({
  view,
  day,
  month,
  mayEdit,
  query,
}: {
  readonly view: CountryCalendarView;
  readonly day: CalendarMonthDay;
  readonly month: string;
  readonly mayEdit: boolean;
  readonly query: Query;
}): ReactElement {
  const words = dateWords(day.date, view.timeZone);
  const none = adminT("admin.calendar.none");
  const notCounted = adminT("admin.calendar.notCounted");
  const kindText =
    day.row === null
      ? adminT("admin.calendar.kind.regular")
      : [
          adminT(`admin.calendar.kind.${day.row.kind}`),
          occasionName(day.row.occasionKey),
        ]
          .filter((part) => part !== undefined)
          .join(" · ");
  const counted = day.capacity !== null && day.deliveryDay;
  const hidden = (
    <>
      <input type="hidden" name="iso2" value={view.iso2} />
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="date" value={day.date} />
    </>
  );
  const currency = view.currency;
  const capError =
    query.result === "CAP_BELOW_HELD" && query.held !== undefined
      ? adminT("admin.calendar.refused.capBelowHeld", { held: query.held })
      : undefined;
  return (
    <AdminCard title={words.long}>
      <AdminKeyValues
        items={[
          {
            key: "kind",
            label: adminT("admin.calendar.column.kind"),
            value: kindText,
          },
          {
            key: "sur",
            label: adminT("admin.calendar.column.surcharge"),
            value: surchargeText(day, currency) ?? none,
            numeric: true,
          },
          {
            key: "by",
            label: adminT("admin.calendar.column.orderBy"),
            value: orderByText(day, view.timeZone) ?? none,
          },
          {
            key: "cap",
            label: adminT("admin.calendar.column.cap"),
            value:
              day.row?.orderCap === null || day.row === null
                ? none
                : formatNumber(day.row.orderCap, "en"),
            numeric: true,
          },
          {
            key: "flo",
            label: adminT("admin.calendar.column.florists"),
            value: counted
              ? formatNumber(day.capacity?.floristCapacity ?? 0, "en")
              : notCounted,
            numeric: true,
          },
          {
            key: "held",
            label: adminT("admin.calendar.column.held"),
            value: counted
              ? formatNumber(day.capacity?.held ?? 0, "en")
              : notCounted,
            numeric: true,
          },
          {
            key: "rem",
            label: adminT("admin.calendar.column.remaining"),
            value: counted
              ? formatNumber(day.capacity?.remaining ?? 0, "en")
              : notCounted,
            numeric: true,
          },
          {
            key: "state",
            label: adminT("admin.calendar.column.state"),
            value: stateText(day) ?? notCounted,
          },
        ]}
      />
      {mayEdit ? (
        <form
          action={saveCalendarDayAction}
          className="grid gap-[12px] md:grid-cols-2"
        >
          {hidden}
          <input type="hidden" name="currency" value={currency} />
          <fieldset className="col-span-full grid gap-[4px]">
            <legend className="text-ink-3 text-[12px] font-bold tracking-[0.08em] uppercase">
              {adminT("admin.calendar.editor.kind")}
            </legend>
            <div className="flex gap-[16px]">
              {(["peak", "closed"] as const).map((kind) => (
                <label
                  key={kind}
                  className="inline-flex min-h-[36px] items-center gap-[6px]"
                >
                  <input
                    type="radio"
                    name="kind"
                    value={kind}
                    defaultChecked={(day.row?.kind ?? "peak") === kind}
                  />
                  {adminT(`admin.calendar.kind.${kind}`)}
                </label>
              ))}
            </div>
            <p className="text-ink-3 text-[13px]">
              {adminT("admin.calendar.editor.closedHint")}
            </p>
          </fieldset>
          <AdminField
            id="cal-occasion"
            label={adminT("admin.calendar.editor.occasion")}
          >
            <select
              id="cal-occasion"
              name="occasionKey"
              defaultValue={day.row?.occasionKey ?? ""}
              className={adminControlClass(false)}
            >
              <option value="">
                {adminT("admin.calendar.editor.occasionNone")}
              </option>
              {OCCASIONS.map((occasion) => (
                <option key={occasion.key} value={occasion.key}>
                  {occasionName(occasion.key)}
                </option>
              ))}
            </select>
          </AdminField>
          <AdminField
            id="cal-surcharge"
            label={adminT("admin.calendar.editor.surcharge", { currency })}
            hint={adminT("admin.calendar.editor.surchargeHint")}
          >
            <input
              id="cal-surcharge"
              name="surcharge"
              inputMode="decimal"
              aria-describedby="cal-surcharge-hint"
              defaultValue={
                day.row?.surchargeMinor === null ||
                day.row === null ||
                !isCurrencyCode(currency)
                  ? ""
                  : minorToAmountText(day.row.surchargeMinor, currency)
              }
              className={adminControlClass(false)}
            />
          </AdminField>
          <AdminField
            id="cal-cap"
            label={adminT("admin.calendar.editor.cap")}
            hint={
              counted
                ? adminT("admin.calendar.editor.capHeld", {
                    held: day.capacity?.held ?? 0,
                  })
                : adminT("admin.calendar.editor.capHint")
            }
            error={capError}
          >
            <input
              id="cal-cap"
              name="orderCap"
              inputMode="numeric"
              aria-describedby={
                capError === undefined
                  ? "cal-cap-hint"
                  : "cal-cap-error cal-cap-hint"
              }
              {...(capError === undefined ? {} : { "aria-invalid": true })}
              defaultValue={
                day.row?.orderCap === null || day.row === null
                  ? ""
                  : String(day.row.orderCap)
              }
              className={adminControlClass(capError !== undefined)}
            />
          </AdminField>
          <AdminField
            id="cal-days"
            label={adminT("admin.calendar.editor.orderByDays")}
            hint={adminT("admin.calendar.editor.orderByDaysHint")}
          >
            <input
              id="cal-days"
              name="orderByDays"
              type="number"
              min={0}
              max={14}
              aria-describedby="cal-days-hint"
              defaultValue={day.row?.orderBy?.daysBefore ?? ""}
              className={adminControlClass(false)}
            />
          </AdminField>
          <AdminField
            id="cal-time"
            label={adminT("admin.calendar.editor.orderByTime", {
              city: zoneCity(view.timeZone),
            })}
          >
            <input
              id="cal-time"
              name="orderByTime"
              type="time"
              defaultValue={day.row?.orderBy?.localTime ?? ""}
              className={adminControlClass(false)}
            />
          </AdminField>
          <AdminField
            id="cal-note"
            label={adminT("admin.calendar.editor.note")}
            hint={adminT("admin.calendar.editor.noteHint")}
            full
          >
            <textarea
              id="cal-note"
              name="note"
              maxLength={500}
              rows={2}
              aria-describedby="cal-note-hint"
              defaultValue={day.row?.note ?? ""}
              className={adminControlClass(false)}
            />
          </AdminField>
          <div className="col-span-full flex flex-wrap items-center gap-[12px]">
            <AdminButton tone="primary">
              {adminT("admin.calendar.editor.save")}
            </AdminButton>
            <AdminQuiet>{adminT("admin.calendar.editor.saveNote")}</AdminQuiet>
          </div>
        </form>
      ) : null}
      {mayEdit && day.row !== null ? (
        <AdminActionDialog
          id="cal-retire"
          openLabel={adminT("admin.calendar.retire.open")}
          openTone="danger"
          inline
          title={adminT("admin.calendar.retire.title", { date: words.long })}
          closeLabel={adminT("admin.calendar.retire.keep")}
        >
          <p className="text-[14px]">{adminT("admin.calendar.retire.body")}</p>
          <form action={retireCalendarDayAction}>
            {hidden}
            <input type="hidden" name="id" value={day.row.id} />
            <AdminButton tone="dangerFill">
              {adminT("admin.calendar.retire.confirm")}
            </AdminButton>
          </form>
        </AdminActionDialog>
      ) : null}
    </AdminCard>
  );
}

function Breakdown({
  view,
  day,
  name,
}: {
  readonly view: CountryCalendarView;
  readonly day: CalendarMonthDay;
  readonly name: string;
}): ReactElement | null {
  if (!view.capacityCounted) return null;
  const date = dateWords(day.date, view.timeZone).long;
  const n = (value: number): string => formatNumber(value, "en");
  const yes = adminT("admin.calendar.breakdown.yes");
  const no = adminT("admin.calendar.breakdown.no");
  return (
    <AdminSection title={adminT("admin.calendar.breakdown.title", { date })}>
      {view.florists.length === 0 ? (
        <AdminQuiet>
          {adminT("admin.calendar.breakdown.empty", { country: name })}
        </AdminQuiet>
      ) : (
        <div className="overflow-x-auto">
          <AdminTable
            caption={adminT("admin.calendar.breakdown.title", { date })}
            columns={[
              { key: "f", label: adminT("admin.calendar.breakdown.florist") },
              { key: "c", label: adminT("admin.calendar.breakdown.city") },
              {
                key: "u",
                label: adminT("admin.calendar.breakdown.usual"),
                align: "end",
              },
              {
                key: "t",
                label: adminT("admin.calendar.breakdown.thisDay"),
                align: "end",
              },
              { key: "s", label: adminT("admin.calendar.breakdown.setBy") },
              { key: "o", label: adminT("admin.calendar.breakdown.dayOff") },
              {
                key: "n",
                label: adminT("admin.calendar.breakdown.counts"),
                align: "end",
              },
              {
                key: "m",
                label: adminT("admin.calendar.breakdown.committed"),
                align: "end",
              },
            ]}
            foot={
              day.capacity === null ? undefined : (
                <span className="text-[13px] tabular-nums">
                  {adminT("admin.calendar.breakdown.foot", {
                    florists: n(day.capacity.floristCapacity),
                    cap:
                      day.capacity.orderCap === null
                        ? adminT("admin.calendar.none")
                        : n(day.capacity.orderCap),
                    capacity: n(day.capacity.effective),
                    held: n(day.capacity.held),
                    remaining: n(day.capacity.remaining),
                  })}
                </span>
              )
            }
          >
            {view.florists.map((florist) => (
              <AdminRow key={florist.code}>
                <AdminCell>
                  <AdminCode>{florist.code}</AdminCode>
                </AdminCell>
                <AdminCell>{florist.cityLabel}</AdminCell>
                <AdminCell align="end">{n(florist.usual)}</AdminCell>
                <AdminCell align="end">
                  {florist.override === null ? "" : n(florist.override)}
                </AdminCell>
                <AdminCell>
                  {florist.setBy === "florist"
                    ? adminT("admin.calendar.breakdown.byFlorist")
                    : florist.setBy === "admin"
                      ? adminT("admin.calendar.breakdown.byAdmin")
                      : adminT("admin.calendar.breakdown.byUsual")}
                </AdminCell>
                <AdminCell>{florist.dayOff ? yes : no}</AdminCell>
                <AdminCell align="end">{n(florist.effective)}</AdminCell>
                <AdminCell align="end">{n(florist.committed)}</AdminCell>
              </AdminRow>
            ))}
          </AdminTable>
        </div>
      )}
      <AdminQuiet>{adminT("admin.calendar.breakdown.note")}</AdminQuiet>
    </AdminSection>
  );
}

async function SuggestDialog({
  view,
  month,
  date,
  name,
  userId,
}: {
  readonly view: CountryCalendarView;
  readonly month: string;
  readonly date: string;
  readonly name: string;
  readonly userId: string;
}): Promise<ReactElement> {
  const year = Number(month.slice(0, 4));
  const suggestions = await withAdminContext(
    { userId, action: "calendar.suggest" },
    (db) => suggestPeakDays(db, view.iso2, year),
  );
  return (
    <AdminActionDialog
      id="cal-suggest"
      openLabel={adminT("admin.calendar.suggest", { year })}
      openTone="ghost"
      inline
      size="medium"
      title={adminT("admin.calendar.suggest", { year })}
      closeLabel={adminT("admin.calendar.suggestDialog.cancel")}
    >
      <p className="text-[14px]">
        {adminT("admin.calendar.suggestDialog.intro", { country: name })}
      </p>
      {suggestions.length === 0 ? (
        <AdminQuiet>
          {adminT("admin.calendar.suggestDialog.none", { country: name, year })}
        </AdminQuiet>
      ) : (
        <form action={applyPeakSuggestionsAction} className="grid gap-[12px]">
          <input type="hidden" name="iso2" value={view.iso2} />
          <input type="hidden" name="month" value={month} />
          <input type="hidden" name="date" value={date} />
          <input type="hidden" name="year" value={year} />
          <input type="hidden" name="kind" value="peak" />
          <input type="hidden" name="currency" value={view.currency} />
          <ul className="grid gap-[6px]">
            {suggestions.map((suggestion) => {
              const label = `${occasionName(suggestion.occasionKey) ?? suggestion.occasionKey}, ${dateWords(suggestion.date, view.timeZone).long}`;
              const status = adminT(
                `admin.calendar.suggestDialog.status.${suggestion.status}`,
              );
              return (
                <li
                  key={suggestion.date}
                  className="grid gap-[2px] text-[14px]"
                >
                  {suggestion.status === "new" ? (
                    <label className="inline-flex min-h-[36px] items-center gap-[8px]">
                      <input
                        type="checkbox"
                        name="dates"
                        value={suggestion.date}
                        defaultChecked
                      />
                      {label}
                      <AdminChip tone="sky">{status}</AdminChip>
                    </label>
                  ) : (
                    <span className="inline-flex min-h-[36px] items-center gap-[8px]">
                      {label}
                      <AdminChip
                        tone={
                          suggestion.status === "closedHoliday"
                            ? "warn"
                            : "plain"
                        }
                      >
                        {status}
                      </AdminChip>
                    </span>
                  )}
                  {suggestion.status === "closedHoliday" ? (
                    <span className="text-ink-3 text-[13px]">
                      {adminT("admin.calendar.suggestDialog.closedNote")}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <AdminField
            id="sug-surcharge"
            label={adminT("admin.calendar.editor.surcharge", {
              currency: view.currency,
            })}
          >
            <input
              id="sug-surcharge"
              name="surcharge"
              inputMode="decimal"
              className={adminControlClass(false)}
            />
          </AdminField>
          <div className="grid grid-cols-2 gap-[12px]">
            <AdminField
              id="sug-days"
              label={adminT("admin.calendar.editor.orderByDays")}
            >
              <input
                id="sug-days"
                name="orderByDays"
                type="number"
                min={0}
                max={14}
                className={adminControlClass(false)}
              />
            </AdminField>
            <AdminField
              id="sug-time"
              label={adminT("admin.calendar.editor.orderByTime", {
                city: zoneCity(view.timeZone),
              })}
            >
              <input
                id="sug-time"
                name="orderByTime"
                type="time"
                className={adminControlClass(false)}
              />
            </AdminField>
          </div>
          <AdminField
            id="sug-cap"
            label={adminT("admin.calendar.editor.cap")}
            hint={adminT("admin.calendar.editor.capHint")}
          >
            <input
              id="sug-cap"
              name="orderCap"
              inputMode="numeric"
              aria-describedby="sug-cap-hint"
              className={adminControlClass(false)}
            />
          </AdminField>
          <div>
            <AdminButton tone="primary">
              {adminT("admin.calendar.suggestDialog.submit")}
            </AdminButton>
          </div>
        </form>
      )}
    </AdminActionDialog>
  );
}

function Outcome({ query }: { readonly query: Query }): ReactElement | null {
  switch (query.result) {
    case "saved":
      return <AdminToast>{adminT("admin.calendar.saved")}</AdminToast>;
    case "retired":
      return <AdminToast>{adminT("admin.calendar.retired")}</AdminToast>;
    case "applied":
      return (
        <AdminToast>
          {adminT("admin.calendar.applied", { count: query.count ?? 0 })}
        </AdminToast>
      );
    case "CAP_BELOW_HELD":
      return (
        <AdminRefusal>
          {adminT("admin.calendar.refused.capBelowHeld", {
            held: query.held ?? 0,
          })}
        </AdminRefusal>
      );
    case "invalid":
      return (
        <AdminRefusal>{adminT("admin.calendar.refused.invalid")}</AdminRefusal>
      );
    case "not_found":
      return (
        <AdminRefusal>{adminT("admin.calendar.refused.notFound")}</AdminRefusal>
      );
    case "forbidden":
      return (
        <AdminRefusal>
          {adminT("admin.calendar.refused.forbidden")}
        </AdminRefusal>
      );
    case undefined:
      return null;
  }
}

export default async function CountryCalendarPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ iso2: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const session = await requireAdminPage();
  const { iso2: raw } = await params;
  const iso2 = raw.toUpperCase();
  if (!/^[A-Z]{2}$/u.test(iso2)) notFound();
  const query = QuerySchema.parse(await searchParams);
  const actor = { userId: session.userId, requestId: await adminRequestId() };
  const read = (month: string, date: string) =>
    countryCalendar(actor, { iso2, month, date });
  // The month and date default to today in the country's zone, known once the country is read.
  const asked = query.month ?? query.date?.slice(0, 7);
  const readMonth = asked ?? new Date().toISOString().slice(0, 7);
  const readDate = query.date ?? `${readMonth}-01`;
  let view = await read(readMonth, readDate);
  if (view === undefined) notFound();
  const today = zonedDate(new Date(), view.timeZone);
  const month = asked ?? today.slice(0, 7);
  if (month !== readMonth) view = (await read(month, `${month}-01`)) ?? view;
  const firstPeak = view.days.find((day) => day.kind === "peak")?.date;
  const date =
    query.date !== undefined && query.date.startsWith(month)
      ? query.date
      : (firstPeak ?? (today.startsWith(month) ? today : `${month}-01`));
  if (view.capacityCounted && date !== readDate) {
    view = (await read(month, date)) ?? view;
  }
  const selected = view.days.find((day) => day.date === date) ?? view.days[0];
  if (selected === undefined) notFound();
  const name = formatRegionName(iso2, "en");
  const mayEdit = can(session.roles, "calendar.edit");
  const monthName = formatDate(
    instantAt(`${month}-01`, NOON, view.timeZone),
    "en",
    "monthYear",
    view.timeZone,
  );
  const previous = addDays(`${month}-01`, -1).slice(0, 7);
  const next = addDays(`${month}-28`, 4).slice(0, 7);

  return (
    <AdminFrame
      session={session}
      current="countries"
      backupWarning={await catalogueBackupWarning()}
    >
      <div className="grid gap-[20px]">
        <AdminBackLink href={`/admin/countries/${iso2}`}>
          {adminT("admin.calendar.back", { country: name })}
        </AdminBackLink>
        <AdminRecordHead
          title={`${name} · ${adminT("admin.calendar.title")}`}
          sub={
            <>
              <CountryStatusChip status={view.status} />
              <AdminCode>{iso2}</AdminCode>
              <span>
                {adminT("admin.calendar.sub", {
                  city: zoneCity(view.timeZone),
                  currency: view.currency,
                })}
              </span>
            </>
          }
        />
        <Outcome query={query} />
        {mayEdit ? null : (
          <AdminBanner>{adminT("admin.calendar.readOnly")}</AdminBanner>
        )}
        {view.status === "demo" ? (
          <AdminBanner>
            {adminT("admin.calendar.demo", { country: name })}
          </AdminBanner>
        ) : view.status === "live" && !view.flagOn ? (
          <AdminBanner tone="warn">
            {adminT("admin.calendar.flagOff", { country: name })}
          </AdminBanner>
        ) : null}
        <nav
          aria-label={adminT("admin.calendar.monthNav")}
          className="flex flex-wrap items-center gap-[12px]"
        >
          <a
            href={monthHref(iso2, previous)}
            className={adminButtonClass("ghost")}
          >
            <span aria-hidden="true">‹</span>
            <span className="sr-only">
              {adminT("admin.calendar.month.previous")}
            </span>
          </a>
          <h2 className="text-[20px]">{monthName}</h2>
          <a href={monthHref(iso2, next)} className={adminButtonClass("ghost")}>
            <span aria-hidden="true">›</span>
            <span className="sr-only">
              {adminT("admin.calendar.month.next")}
            </span>
          </a>
          {mayEdit ? (
            <>
              <SuggestDialog
                view={view}
                month={month}
                date={date}
                name={name}
                userId={session.userId}
              />
              <form method="get" className="flex items-end gap-[8px]">
                <input type="hidden" name="month" value={month} />
                <AdminField
                  id="cal-add"
                  label={adminT("admin.calendar.add.field")}
                >
                  <input
                    id="cal-add"
                    name="date"
                    type="date"
                    min={`${month}-01`}
                    max={view.days.at(-1)?.date}
                    required
                    className={adminControlClass(false)}
                  />
                </AdminField>
                <AdminButton tone="ghost">
                  {adminT("admin.calendar.add.submit")}
                </AdminButton>
              </form>
            </>
          ) : null}
        </nav>
        <MonthGrid view={view} month={month} selected={date} />
        <AdminQuiet>{adminT("admin.calendar.legend")}</AdminQuiet>
        <div className="grid items-start gap-[20px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <SelectedDay
            view={view}
            day={selected}
            month={month}
            mayEdit={mayEdit}
            query={query}
          />
          <Breakdown view={view} day={selected} name={name} />
        </div>
        <MonthList view={view} monthName={monthName} />
      </div>
    </AdminFrame>
  );
}
