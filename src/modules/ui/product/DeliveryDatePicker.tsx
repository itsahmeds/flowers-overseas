/**
 * `DeliveryDatePicker` — the date grid in the one state the data allows (spec 009 §2 "Three states,
 * chosen by data", §5.3, AC-7's render half, AC-8, AC-9, AC-10; `docs/design/system/
 * components.dc.html` "Date picker"; TASK-126).
 *
 * The state is `delivery.state`, which `pickerState()` decided upstream from (`operations` present,
 * `hasActivePartners`). This component **reads** it and branches only on what each state is
 * allowed to say — there is no country anywhere in this file:
 *
 *  - **`unavailable`** — a disabled `<fieldset>`, **no dates at all**, the state's own sentence
 *    (`delivery.picker.unavailable`) and a link to the destination's corridor guide where one is
 *    published. No cutoff, no calendar, no "next available".
 *  - **`preview`** — the full computed grid with **every date disabled**, under the sentence that
 *    says what it is (`delivery.picker.preview`), which is also the shared reason of every chip
 *    closed only because we are not taking orders (§13 design round Q6), and of a day past the
 *    cutoff, whose own sentence would name a time (TASK-171 ruling E-1). **No cutoff time**
 *    (spec 009 §14 A8): no florist has agreed to one, and the delivery-facts row on the same page
 *    says exactly that, so a time here would contradict it.
 *  - **`live`** — selectable dates, the earliest preselected by the view model, the cutoff line in
 *    the present tense, and the "Use this date" submit — rendered **only** when a date can be
 *    chosen, because a button that submits nothing selectable is the same lie as a checkbox that
 *    does nothing.
 *
 * The cutoff is an **absolute** wall-clock time with its zone named by its city — the authored
 * `sameDayCutoffLocal`, and the exemplar city of the `ianaZone` the calendar computed in
 * (`zoneCity()`) — and never a countdown or a relative day label (§13 Q4): this HTML is served
 * from cache.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import type { ProductView } from "@/modules/catalog";

import { Button } from "../primitives/Button.tsx";
import { HorizontalScroller } from "../primitives/HorizontalScroller.tsx";

import { formatDate, formatList } from "@/modules/i18n";

import {
  DateChip,
  FULLY_BOOKED_REASON_KEY,
  cutoffTimeOf,
  orderByText,
  sharesNotice,
} from "./DateChip.tsx";
import { instantOf, localeOf, messageFor, zoneCity } from "./labels.ts";
import { StepLegend } from "./StepLegend.tsx";

export interface DeliveryDatePickerProps {
  readonly delivery: ProductView["delivery"];
  readonly selectedDate?: string;
  readonly locale: string;
  /** The destination's name in this locale, for the guide link. */
  readonly country: string;
  /**
   * The destination inside its preposition, in this locale's case ("w Polsce", "in Polen"): the
   * state line and the closed-day reasons name the country through it (spec 003 §14
   * A-orchestrator-2026-12-10c clause 3, AC-56).
   */
  readonly inCountry: string;
  /** The corridor guide, where one is published (`ProductView.country.corridorPath`). */
  readonly corridorPath?: string;
  /** A page-unique id prefix, so two pickers on `/dev/components` do not share ids. */
  readonly idPrefix?: string;
  /** The step number the v2 page draws beside the legend (decorative; `StepLegend`). */
  readonly step?: number;
  /** `buy` (v3, TASK-197): the round-2 buy column's plain legend, no step number. */
  readonly look?: "step" | "buy";
}

/** v2's picker note: the cornflower wash, 16 px inline padding, the field radius (TASK-179). */
const NOTE =
  "bg-sage-wash text-ink rounded-field text-ui m-0 px-[16px] py-[12px] leading-[1.4]";

/** Spec 024 §5.3: every date shown is fully booked, the sentence then names the next one. */
const ALL_BOOKED_KEY = "delivery.picker.allBooked";

/**
 * How far after the grid's last date the all-booked sentence may name the next one (spec 009 §14
 * A-orchestrator-2026-12-10k clause 2, AC-41): further out, it says only that every date shown is
 * fully booked, and invents no date.
 */
export const NEXT_DATE_SHOWN_DAYS = 60;

const MS_PER_DAY = 86_400_000;

/**
 * The next date the all-booked sentence names: the calendar's `nextDate` when it lies within
 * `NEXT_DATE_SHOWN_DAYS` after the grid's last date, else none. Calendar dates, compared as UTC
 * days, so no zone or DST night moves the boundary.
 */
export function shownNextDate(
  delivery: Pick<ProductView["delivery"], "dates" | "nextDate">,
): string | undefined {
  const next = delivery.nextDate;
  const last = delivery.dates.at(-1)?.date;
  if (next === undefined || last === undefined) return undefined;
  const after = (Date.parse(next) - Date.parse(last)) / MS_PER_DAY;
  return after > 0 && after <= NEXT_DATE_SHOWN_DAYS ? next : undefined;
}

/** v3's buy column draws the picker's sentence as a plain caption (`.pv-cap`), not a wash box. */
const NOTE_BUY = "text-ink-muted text-sm m-0 leading-[1.35]";

export function DeliveryDatePicker({
  delivery,
  selectedDate,
  locale,
  country,
  inCountry,
  corridorPath,
  idPrefix = "delivery",
  step,
  look = "step",
}: DeliveryDatePickerProps): ReactElement {
  const t = useTranslations();
  const d = useTranslations("delivery");
  const noticeId = `${idPrefix}-notice`;
  const city =
    delivery.timeZone === undefined ? "" : zoneCity(delivery.timeZone);
  const allBooked = delivery.noticeKey === ALL_BOOKED_KEY;
  const nextDate = shownNextDate(delivery);
  const notice = allBooked
    ? messageFor(t, ALL_BOOKED_KEY, {
        hasNext: nextDate === undefined ? "no" : "yes",
        inCountry,
        date:
          nextDate === undefined
            ? ""
            : formatDate(
                instantOf(nextDate),
                localeOf(locale),
                "deliveryDate",
                "UTC",
              ),
      })
    : messageFor(t, delivery.noticeKey, {
        inCountry,
        time: delivery.cutoffLocal ?? "",
        city,
      });
  const fieldset = "m-0 flex min-w-0 flex-col gap-[10px] border-0 p-0";
  const note = look === "buy" ? NOTE_BUY : NOTE;
  const legend = (
    <StepLegend
      look={look === "buy" ? "buy" : "step"}
      step={look === "buy" ? undefined : step}
    >
      {d("legend")}
    </StepLegend>
  );

  if (delivery.state === "unavailable") {
    return (
      <fieldset
        className={fieldset}
        data-fo-picker-state="unavailable"
        disabled
      >
        {legend}
        <p className={note} id={noticeId}>
          {notice}
        </p>
        {corridorPath === undefined ? null : (
          <p className="text-ui m-0">
            <a
              className="text-link hover:text-link-strong font-bold underline underline-offset-4"
              href={corridorPath}
            >
              {d("corridorLink", { country })}
            </a>
          </p>
        )}
      </fieldset>
    );
  }

  const live = delivery.state === "live";
  const anySelectable = delivery.dates.some((date) => date.selectable);
  // A cutoff renders only in `live` (spec 009 §14 A8): in `preview` no florist has agreed to one.
  const showCutoff =
    live &&
    delivery.cutoffLocal !== undefined &&
    delivery.timeZone !== undefined;
  const pickerState = live ? "live" : "preview";
  const buy = look === "buy";

  // v3 (TASK-197): in the buy column a closed day's own reason leaves the chip for one caption
  // line under the row, one line per reason with the dates it closes ("Sun 18 Oct · We do not
  // deliver on Sundays in Poland."), so every chip is the same card. Each closed chip's radio is
  // named by its date and its line (spec 009 AC-7: visible words beside the date, in the name).
  // A peak date past its own order-by names its own time, so lines group by reason and time.
  // "Fully booked" stays inside its chip (spec 024 §5.3: visible text in the chip).
  const reasons = new Map<
    string,
    { id: string; reasonKey: string; time: string; dates: string[] }
  >();
  const reasonOf = new Map<string, string>();
  if (buy) {
    for (const date of delivery.dates) {
      if (date.reasonKey === undefined) continue;
      if (sharesNotice(date.reasonKey, pickerState)) continue;
      if (date.reasonKey === FULLY_BOOKED_REASON_KEY) continue;
      const time = cutoffTimeOf(date, delivery.cutoffLocal);
      const group = `${date.reasonKey}|${time}`;
      const line = reasons.get(group) ?? {
        id: `${idPrefix}-why-${String(reasons.size + 1)}`,
        reasonKey: date.reasonKey,
        time,
        dates: [],
      };
      line.dates.push(date.date);
      reasons.set(group, line);
      reasonOf.set(date.date, line.id);
    }
  }
  // Spec 024 §5.3: each open peak date's order-by, one line under the row (`.k24-cap`).
  const orderByLines = live
    ? delivery.dates.flatMap((date) =>
        date.selectable && date.orderBy !== undefined
          ? [{ date: date.date, orderBy: date.orderBy }]
          : [],
      )
    : [];

  return (
    <fieldset className={fieldset} data-fo-picker-state={delivery.state}>
      {legend}
      {live ? null : (
        <p className={`${note} self-start`} id={noticeId}>
          {notice}
        </p>
      )}
      {/* Every date shown is fully booked: the sentence alone, in the wash, as a status (spec 009
          §14 A-orchestrator-2026-12-10k, AC-41; `d1210` `.d10-note`); the page then offers no
          purchase control. Otherwise the live cutoff line. */}
      {live && allBooked ? (
        <p
          className={`${NOTE} self-start`}
          data-fo-all-booked
          id={noticeId}
          role="status"
        >
          {notice}
        </p>
      ) : showCutoff ? (
        <div className={`${NOTE} self-start`} data-fo-cutoff id={noticeId}>
          <p className="m-0 font-bold">{notice}</p>
        </div>
      ) : null}
      {/* The date row is a real horizontal scroller at every width (spec 004 §14 A24 clause 4
          (c), AC-49): the 390 artboard's rail of 66 px chips, and from `md` the week's seven
          columns with the rest of the window one scroll away, so the buy column stays one row
          tall (AC-46). `overflow-x: auto`, never the artboards' `hidden`; with no focusable chip
          (every date closed) the row itself takes focus and is named by the legend's question.
          The block padding leaves room for an occasion tag on a chip's top edge.
          From `md` the row is as wide as the whole 66 px chips (and their 8 px gaps) that fit the
          column, `round(down, 100% + 8px, 74px) - 8px`, so its visible end never cuts a chip
          (QA 2026-10-18 Q1-09: "Fri 23 Oct" cut at 1440); the rest stays one scroll away. The
          artboard's seven 48-55 px columns do not hold the absolute date spec 009 prints
          (`docs/design/README.md`, the TASK-197 row, item (h)). */}
      <div data-fo-date-grid>
        <HorizontalScroller
          className="pt-[10px] pb-[4px] md:w-[calc(round(down,100%_+_8px,74px)_-_8px)] [&>li]:flex [&>li]:w-[66px]"
          items={delivery.dates.map((date) => ({
            key: date.date,
            node: (
              <DateChip
                checked={live && date.date === selectedDate}
                date={date}
                inCountry={inCountry}
                locale={locale}
                pickerState={pickerState}
                sharedReasonId={noticeId}
                compact={buy}
                {...(reasonOf.get(date.date) === undefined
                  ? {}
                  : { reasonId: reasonOf.get(date.date) ?? "" })}
                {...(delivery.cutoffLocal === undefined
                  ? {}
                  : { cutoffLocal: delivery.cutoffLocal })}
                {...(delivery.timeZone === undefined
                  ? {}
                  : { timeZone: delivery.timeZone })}
              />
            ),
          }))}
          itemsFocusable={live && anySelectable}
          label={d("legend")}
        />
      </div>
      {orderByLines.map((line) => (
        <p className={NOTE_BUY} data-fo-date-order-by-line key={line.date}>
          {formatDate(
            instantOf(line.date),
            localeOf(locale),
            "deliveryDate",
            "UTC",
          )}
          {": "}
          <bdi>{orderByText(t, line.orderBy, locale, delivery.timeZone)}</bdi>
        </p>
      ))}
      {[...reasons.entries()].map(([group, line]) => (
        <p className={NOTE_BUY} data-fo-date-why-line key={group}>
          {formatList(
            line.dates.map((day) =>
              formatDate(
                instantOf(day),
                localeOf(locale),
                "deliveryDate",
                "UTC",
              ),
            ),
            localeOf(locale),
          )}
          {" · "}
          <span data-fo-date-why id={line.id}>
            {messageFor(t, line.reasonKey, {
              inCountry,
              time: line.time,
              city,
            })}
          </span>
        </p>
      ))}
      {live && anySelectable ? (
        <Button
          className="self-start"
          size="sm"
          type="submit"
          variant="secondary"
        >
          {d("submit")}
        </Button>
      ) : null}
    </fieldset>
  );
}
