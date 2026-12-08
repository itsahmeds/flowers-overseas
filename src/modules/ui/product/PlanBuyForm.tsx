"use client";

/**
 * The plan page's buy form (spec 049 §5.3; AC-1, AC-4; TASK-482): sizes, lengths and first dates
 * as server-rendered radios, the price line, the Continue button and the schedule.
 *
 * Complete without JavaScript: every radio is in the HTML with the default selection checked, and
 * Continue posts the choice to spec 010's start route, which prices and checks it again. With
 * JavaScript the island only swaps text the server printed: every price and every date string
 * comes in `cells` and `schedules`, formatted on the server from `planPriceProjection()` and
 * `planSchedule()`, so nothing is computed in the browser. The total sits in a polite live region.
 * It lives in the design system with `PlanPage`, which renders it, as the product page's islands
 * do: the catalogue module ships no client JavaScript (spec 005 AC-3).
 */
import { type ReactElement, useState } from "react";

export interface PlanBuyCell {
  readonly totalMinor: number;
  readonly total: string;
  readonly line: string;
  readonly button: string;
}

export interface PlanBuyFormProps {
  readonly action: string;
  /** The start route's fixed fields: locale, destination, product, kind, currency. */
  readonly hidden: Readonly<Record<string, string>>;
  readonly legends: {
    readonly size: string;
    readonly length: string;
    readonly firstDate: string;
  };
  readonly tiers: readonly {
    readonly tierKey: string;
    readonly label: string;
    readonly each: string;
  }[];
  readonly lengths: readonly {
    readonly deliveries: number;
    readonly label: string;
  }[];
  readonly firstDates: readonly {
    readonly date: string;
    readonly weekday: string;
    readonly day: string;
    readonly label: string;
    readonly selectable: boolean;
    readonly reason?: string;
  }[];
  /** `${tierKey}:${deliveries}` to the strings of that choice. */
  readonly cells: Readonly<Record<string, PlanBuyCell>>;
  /** `${firstDate}:${deliveries}` to the heading and dates of that schedule. */
  readonly schedules: Readonly<
    Record<
      string,
      { readonly heading: string; readonly dates: readonly string[] }
    >
  >;
  /** "VAT and delivery included. Paid once. No automatic renewal." */
  readonly included: string;
  readonly selection: {
    readonly tierKey: string;
    readonly deliveries: number;
    readonly firstDate?: string;
  };
  /** Absent: the destination does not take plans yet, so no Continue renders. */
  readonly closedNotice?: string;
}

const FIELDSET = "m-0 grid min-w-0 gap-[10px] border-0 p-0";
const LEGEND = "text-ink m-0 mb-[10px] p-0 font-bold";
const CHIP =
  "bg-card text-ink rounded-field has-[:checked]:shadow-[inset_0_0_0_2px_var(--color-link)] has-[:focus-visible]:outline-focus grid cursor-pointer gap-[2px] px-[14px] py-[10px] shadow-[inset_0_0_0_1px_var(--color-rule)] has-[:checked]:font-bold has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60";

export function PlanBuyForm(props: PlanBuyFormProps): ReactElement {
  const [tierKey, setTierKey] = useState(props.selection.tierKey);
  const [deliveries, setDeliveries] = useState(props.selection.deliveries);
  const [firstDate, setFirstDate] = useState(props.selection.firstDate);
  const cell = props.cells[`${tierKey}:${String(deliveries)}`];
  const schedule =
    firstDate === undefined
      ? undefined
      : props.schedules[`${firstDate}:${String(deliveries)}`];
  const reasons = props.firstDates.filter((date) => date.reason !== undefined);

  return (
    <form
      action={props.action}
      className="grid gap-[22px]"
      data-fo-plan-form
      method="post"
    >
      {Object.entries(props.hidden).map(([name, value]) => (
        <input key={name} name={name} type="hidden" value={value} />
      ))}
      <input
        name="expectedTotalMinor"
        type="hidden"
        value={cell === undefined ? "" : String(cell.totalMinor)}
      />

      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{props.legends.size}</legend>
        <div className="grid grid-cols-3 gap-[8px]">
          {props.tiers.map((tier) => (
            <label className={CHIP} key={tier.tierKey}>
              <input
                checked={tier.tierKey === tierKey}
                className="sr-only"
                name="tierKey"
                onChange={() => {
                  setTierKey(tier.tierKey);
                }}
                type="radio"
                value={tier.tierKey}
              />
              <span>{tier.label}</span>
              <bdi className="num text-ink-muted text-sm">{tier.each}</bdi>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{props.legends.length}</legend>
        <div className="grid grid-cols-3 gap-[8px]">
          {props.lengths.map((length) => (
            <label className={CHIP} key={length.deliveries}>
              <input
                checked={length.deliveries === deliveries}
                className="sr-only"
                name="deliveries"
                onChange={() => {
                  setDeliveries(length.deliveries);
                }}
                type="radio"
                value={String(length.deliveries)}
              />
              <span>{length.label}</span>
              <bdi className="num text-ink-muted text-sm">
                {props.cells[`${tierKey}:${String(length.deliveries)}`]?.total}
              </bdi>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={FIELDSET}>
        <legend className={LEGEND}>{props.legends.firstDate}</legend>
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(66px,1fr))] gap-[8px] p-0">
          {props.firstDates.map((date) => (
            <li key={date.date}>
              <label className={`${CHIP} text-center`}>
                <input
                  aria-label={
                    date.reason === undefined
                      ? date.label
                      : `${date.label}. ${date.reason}`
                  }
                  checked={date.date === firstDate}
                  className="sr-only"
                  disabled={!date.selectable}
                  name="date"
                  onChange={() => {
                    setFirstDate(date.date);
                  }}
                  type="radio"
                  value={date.date}
                />
                <span className="text-sm">{date.weekday}</span>
                <span className="num">{date.day}</span>
              </label>
            </li>
          ))}
        </ul>
        {reasons.length === 0 ? null : (
          <ul className="text-ink-muted m-0 grid list-none gap-[4px] p-0 text-sm">
            {[...new Set(reasons.map((date) => date.reason))].map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        )}
      </fieldset>

      <div className="grid gap-[6px]">
        <p
          aria-live="polite"
          className="text-ink m-0 font-bold"
          data-fo-plan-total
        >
          {cell?.line}
        </p>
        <p className="text-ink-muted m-0 text-sm">{props.included}</p>
      </div>

      {props.closedNotice === undefined ? (
        <button
          className="bg-accent text-on-accent hover:bg-accent-strong inline-grid min-h-[56px] w-full cursor-pointer place-items-center rounded-full px-[20px] text-center font-bold"
          disabled={cell === undefined || firstDate === undefined}
          type="submit"
        >
          {cell?.button}
        </button>
      ) : (
        <p className="bg-surface-muted text-ink-muted m-0 grid min-h-[56px] place-items-center rounded-full px-[20px] text-center font-bold">
          {props.closedNotice}
        </p>
      )}

      {schedule === undefined ? null : (
        <section className="grid gap-[8px]" data-fo-plan-schedule>
          <h2 className="text-ink m-0 text-base font-bold">
            {schedule.heading}
          </h2>
          <ol className="m-0 grid gap-[4px] ps-[20px]">
            {schedule.dates.map((date) => (
              <li key={date}>{date}</li>
            ))}
          </ol>
        </section>
      )}
    </form>
  );
}
