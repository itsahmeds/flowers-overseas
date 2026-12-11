/**
 * `DateChip` — one day of the delivery grid, with its money **before** it is chosen (spec 009 §2,
 * §5.3, AC-7's render half, AC-9; `docs/design/system/components.dc.html` "Date chip"; TASK-126).
 *
 * Three states, decided by the view model and by nothing here:
 *
 *  - **included** — a selectable date with no fee prints "included". The fee is printed even when
 *    it is nothing, so "included" and "+£5.00" are the same element in two states.
 *  - **surcharge** — the exact amount the view model carries (`DeliveryDate.surcharge`, which
 *    `productView()` derived from `dateSurcharges()` as the difference of two projected totals),
 *    through `formatMoney`, on the chip, before selection. On a selectable date it is signed
 *    ("+£5.00"); on a closed one it is the destination's fact ("18 zł").
 *  - **closed** — a `disabled` radio **and** the reason in words, never colour or opacity alone
 *    (WCAG 1.4.1). The reason is part of the `<label>`, so it is in the radio's accessible name.
 *    The one exception is `delivery.reason.notOrderable`, the `preview` state's shared reason:
 *    spec 009 §13 design round Q6 rules that those chips **share one sentence**, so they print
 *    none of their own and their radio's `aria-labelledby` names the chip **and** the picker's
 *    notice, which is visible above the grid. The reason is then visible once and in every
 *    chip's accessible name.
 *    In `preview` a **past-cutoff** chip shares it too (spec 009 §14 A8, TASK-171 ruling E-1): its
 *    own sentence names a cutoff time, and `preview` states none because no florist has agreed to
 *    one. The calendar's `pastCutoff` reason is unchanged and stays on `data-fo-date-reason`; in
 *    `live` the chip still prints "Ordering closed at 14:00 in Warsaw".
 *
 * An occasion observed on the day is marked with its own name (`catalog.facet.occasion.*`), on a
 * closed date too: an occasion is a fact about the destination's calendar, the closure is a fact
 * about us. No date literal exists here; the date is the view model's, formatted by `formatDate`
 * and `formatDateParts`, and drawn as two fixed lines, the weekday over the day and month.
 */
import { useTranslations } from "next-intl";
import type { ReactElement } from "react";

import { occasionByKey } from "@/config/catalogue/occasions.data";
import type { ProductView } from "@/modules/catalog";
import { formatDate, formatDateParts, formatMoney } from "@/modules/i18n";

import { instantOf, localeOf, messageFor, zoneCity } from "./labels.ts";

export type ProductDeliveryDate = ProductView["delivery"]["dates"][number];

/** The shared `preview` reason (spec 009 §13 design round Q6). Mirrors `geo`'s constant. */
export const SHARED_REASON_KEY = "delivery.reason.notOrderable";

/** The one calendar reason whose sentence names the cutoff time (`{time}`). */
const CUTOFF_REASON_KEY = "delivery.reason.pastCutoff";

/** Spec 024's capacity reason: printed inside the chip, never moved under the row (§5.3). */
export const FULLY_BOOKED_REASON_KEY = "delivery.reason.fullyBooked";

/** "Order by {date}, {time} {city} time" (spec 024 §5.3): the line under the row and in the name. */
export function orderByText(
  t: Parameters<typeof messageFor>[0],
  orderBy: NonNullable<ProductDeliveryDate["orderBy"]>,
  locale: string,
  timeZone: string | undefined,
): string {
  return messageFor(t, "delivery.peak.orderBy", {
    date: formatDate(
      instantOf(orderBy.date),
      localeOf(locale),
      "deliveryDate",
      "UTC",
    ),
    time: orderBy.localTime,
    city: timeZone === undefined ? "" : zoneCity(timeZone),
  });
}

/** The cutoff a date's `pastCutoff` names: its peak order-by when it has one, else the regular. */
export function cutoffTimeOf(
  date: ProductDeliveryDate,
  cutoffLocal: string | undefined,
): string {
  return date.orderBy?.localTime ?? cutoffLocal ?? "";
}

/**
 * Whether a chip prints no reason of its own and is named by the picker's notice instead: the
 * shared `notOrderable` reason in any state, and a past-cutoff day in `preview` (§14 A8, E-1).
 */
export function sharesNotice(
  reasonKey: string | undefined,
  pickerState: "preview" | "live",
): boolean {
  if (reasonKey === SHARED_REASON_KEY) return true;
  return pickerState === "preview" && reasonKey === CUTOFF_REASON_KEY;
}

export type DateChipState = "included" | "surcharge" | "closed";

/** Which of the three drawn states a date is in — a reading of the value, not a decision. */
export function dateChipState(date: ProductDeliveryDate): DateChipState {
  if (!date.selectable) return "closed";
  return date.surcharge === undefined ? "included" : "surcharge";
}

export interface DateChipProps {
  readonly date: ProductDeliveryDate;
  readonly locale: string;
  /** Whether this is the date the page is pricing (live state only). */
  readonly checked?: boolean;
  /** The destination inside its preposition ("w Polsce"), for the reasons that name it (AC-56). */
  readonly inCountry: string;
  /** The destination's authored cutoff and zone, for `pastCutoff`'s sentence. */
  readonly cutoffLocal?: string;
  readonly timeZone?: string;
  /** The picker notice's id: the shared reason of a `notOrderable` chip (Q6). */
  readonly sharedReasonId: string;
  /**
   * The picker's state. In `preview` a past-cutoff chip prints no time and shares the notice
   * (§14 A8). Defaults to `live`, the state in which a chip's own reason is always printed.
   */
  readonly pickerState?: "preview" | "live";
  /** The form field name; `date` is `ProductSearchParamsSchema`'s (TASK-128). */
  readonly name?: string;
  /**
   * v3's buy column (TASK-197): the id of the picker's caption line that states this chip's own
   * reason, under the row. The chip then prints no reason of its own, so every chip in the row is
   * the same small card (the artboard's `.pv-day`), and the radio is named by the date and that
   * line together: the reason is still visible words, beside the date it names, and in the
   * accessible name (spec 009 AC-7). Absent: the reason prints inside the chip (v2).
   */
  readonly reasonId?: string;
  /** v3's buy column: the shorter chip, which fills its row's height. */
  readonly compact?: boolean;
}

export function DateChip({
  date,
  locale,
  checked = false,
  inCountry,
  cutoffLocal,
  timeZone,
  sharedReasonId,
  pickerState = "live",
  name = "date",
  reasonId,
  compact = false,
}: DateChipProps): ReactElement {
  const t = useTranslations();
  const product = useTranslations("product");
  const code = localeOf(locale);
  const state = dateChipState(date);
  const chipId = `date-${date.date}`;
  const day = instantOf(date.date);
  const shared = sharesNotice(date.reasonKey, pickerState);
  const outside =
    reasonId !== undefined && date.reasonKey !== undefined && !shared;
  const occasions = date.occasionKeys.map((key) =>
    messageFor(t, occasionByKey(key).labelKey),
  );

  // v2's date chip (product artboards; components sheet "Date chip"): card white with a hairline
  // inset, the chip radius. Checked is the cornflower fill. An occasion day carries a poppy inset
  // and its name as a tag on the chip's top edge, in the Fraunces italic.
  //
  // A chip that cannot be chosen **looks it** (TASK-230; spec 009 AC-7, AC-28): every disabled
  // radio's chip (a closed day, and every `preview` day) is muted — the muted band, the subtle ink
  // (ink-3 on paper-3 is a body-text pair of the contrast manifest) and a dashed edge in place of
  // the solid one, a shape cue as well as a colour. The muted look is **added to** the reason in
  // words beside the date (the caption line or the picker's notice, both in the radio's name), it
  // never replaces it, and a closed day is never struck through (AC-21; README 2026-10-14 ruling).
  const muted = state === "closed" || pickerState === "preview";
  const tone = muted
    ? "bg-surface-muted text-ink-subtle cursor-not-allowed"
    : "bg-card text-ink cursor-pointer has-[:checked]:bg-selected has-[:checked]:text-on-selected has-[:checked]:shadow-none";
  const edge = muted
    ? `border-[1.5px] border-dashed ${occasions.length > 0 ? "border-accent" : "border-rule"}`
    : occasions.length > 0
      ? "shadow-[inset_0_0_0_1.5px_var(--color-accent)]"
      : "shadow-[inset_0_0_0_1.5px_var(--color-rule)]";

  return (
    <label
      id={chipId}
      className={`${tone} ${edge} rounded-chip has-[:focus-visible]:outline-focus relative flex ${compact ? "min-h-[64px] w-full" : "min-h-[92px]"} flex-col items-center justify-start gap-[2px] px-[4px] py-[10px] text-center text-xs has-[:focus-visible]:outline-[2.5px] has-[:focus-visible]:outline-offset-2`}
      data-fo-date={date.date}
      data-fo-date-state={state}
      data-fo-date-muted={muted ? "" : undefined}
      // Motion 7 (TASK-194): the selection ring settles when a live date is chosen.
      data-fo-ring="selected"
      {...(date.reasonKey === undefined
        ? {}
        : { "data-fo-date-reason": date.reasonKey })}
    >
      <input
        className="sr-only"
        defaultChecked={checked}
        // Every `preview` date is `selectable: false` (the view's schema refuses anything else), so
        // each radio is closed on its own; the picker no longer disables its `<fieldset>`, which
        // would take the v3 date scroller out of the tab order (spec 004 AC-49; axe
        // `scrollable-region-focusable`; TASK-197).
        disabled={!date.selectable}
        name={name}
        type="radio"
        value={date.date}
        {...(shared
          ? { "aria-labelledby": `${chipId} ${sharedReasonId}` }
          : outside
            ? { "aria-labelledby": `${chipId} ${reasonId}` }
            : {})}
      />
      {/* The date in fixed lines, the weekday over the day and month (the `d1210` board's
          `.pv-day`; TASK-654, finding FONT-1): each line is one unbreakable line, so the swap
          from the metric-matched fallback to Fraunces re-measures no line break and moves
          nothing. One centred, balanced "Tue, 15 Dec" broke at a different place in each face.
          The radio's name is the one `deliveryDate` string, read once; the two drawn lines are
          hidden from it. */}
      <span className="sr-only" data-fo-date-name>
        {formatDate(day, code, "deliveryDate", "UTC")}
      </span>
      <span
        aria-hidden="true"
        className="block leading-[1.2] whitespace-nowrap"
        data-fo-date-weekday
      >
        {formatDateParts(day, code, "UTC", "deliveryDate").weekday}
      </span>
      <b
        aria-hidden="true"
        className="display text-h3-s block leading-[1.15] font-normal whitespace-nowrap"
        data-fo-date-day
      >
        {formatDate(day, code, "dayMonthShort", "UTC")}
      </b>
      {date.surcharge === undefined ? (
        state === "included" ? (
          <span
            className="text-ink-muted [label:has(:checked)_&]:text-on-selected"
            data-fo-date-fee="included"
          >
            {product("included")}
          </span>
        ) : null
      ) : (
        <bdi
          className="text-accent-strong [label:has(:checked)_&]:text-on-selected text-[12px] font-bold tabular-nums"
          data-fo-date-fee="surcharge"
        >
          {formatMoney(date.surcharge, code, {
            signDisplay: date.selectable ? "always" : "auto",
          })}
        </bdi>
      )}
      {date.reasonKey === undefined || shared || outside ? null : (
        <span
          className="text-ink-muted text-[11px] leading-[1.15]"
          data-fo-date-why
        >
          {messageFor(t, date.reasonKey, {
            inCountry,
            time: cutoffTimeOf(date, cutoffLocal),
            city: timeZone === undefined ? "" : zoneCity(timeZone),
          })}
        </span>
      )}
      {date.selectable && date.orderBy !== undefined ? (
        // The order-by is in the radio's name; its visible line sits under the row (§5.3).
        <span className="sr-only" data-fo-date-order-by>
          {", "}
          {orderByText(t, date.orderBy, locale, timeZone)}
        </span>
      ) : null}
      {occasions.length === 0 ? null : (
        <b
          className="display-em text-accent bg-surface absolute -start-[12px] -end-[12px] -top-[10px] z-1 rounded-md py-px text-center text-[13px] leading-none font-light whitespace-nowrap"
          data-fo-date-occasion
        >
          {occasions.join(" · ")}
        </b>
      )}
    </label>
  );
}
