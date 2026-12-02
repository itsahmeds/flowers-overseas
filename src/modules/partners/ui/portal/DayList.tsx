/**
 * "Your days" (spec 024 §5.3, AC-29, AC-30; TASK-498; artboards `florist-days-desktop` and
 * `-mobile`): the title and intro, the usual number card, then the next 60 days as one list per
 * month (`.dy-list`), each date a labelled row (`.dy-row`): the date, the busy-day marker, the
 * booked count or the day's state in words, the "Set by" badge, and "Change" that opens the
 * row's editor in place. The disclosure is a native `<details>`, so it opens by keyboard and with
 * JavaScript off; the whole row is its summary, so its name carries the date, the count and
 * "Change, Sun 14 Feb".
 *
 * Server-rendered and presentational: every word arrives in the props; the editors are the
 * page's `DayEditForm` islands. States are words, never colour alone. Logical properties only.
 * One column on a phone; from the container's desktop width the usual number sits beside the
 * list. `DayMonths` and `DayRow` are the admin Capacity tab's list too (spec 024 §5.3 last row:
 * the same component, admin words).
 */
import type { ReactElement, ReactNode } from "react";

export interface DayRowView {
  readonly date: string;
  readonly weekday: string;
  readonly day: string;
  readonly busy?: string;
  /** In place of the busy pill: the admin tab's Peak chip and occasion name. */
  readonly marker?: ReactNode;
  /** "12 of 40 booked", or the state in words. */
  readonly status: string;
  readonly badge?: string;
  /** `off` a day off, `na` a day nobody delivers. */
  readonly tone: "plain" | "off" | "na";
  /** The row's own line under the status (a busy Sunday with no number). */
  readonly note?: string;
  /** Present when the florist may change the date. */
  readonly edit?: {
    readonly summary: string;
    /** What assistive technology reads for the summary's word ("Change, Sun 14 Feb"). */
    readonly summaryLabel: string;
    readonly form: ReactNode;
  };
}

export interface DayListProps {
  readonly title: string;
  readonly intro: string;
  readonly notice?: ReactNode;
  readonly usual?: {
    readonly title: string;
    readonly value: string;
    readonly note: string;
    readonly change: string;
    readonly changeLabel: string;
    readonly form: ReactNode;
  };
  readonly range: string;
  readonly months: readonly {
    readonly heading: string;
    readonly rows: readonly DayRowView[];
  }[];
  /** Shown instead of the list when the florist has no delivery area. */
  readonly empty?: string;
}

const TONE: Readonly<Record<DayRowView["tone"], string>> = {
  plain: "",
  off: "bg-paper-2",
  na: "bg-paper-2",
};

const SUMMARY =
  "text-link text-ui inline-flex min-h-(--target-min) cursor-pointer list-none items-center underline decoration-[1.5px] underline-offset-[5px] [&::-webkit-details-marker]:hidden";

export function DayRow({ row }: { readonly row: DayRowView }): ReactElement {
  const head = (
    <>
      <span className="grid leading-[1.1] tabular-nums">
        <span className="text-ink-3 text-sm">{row.weekday}</span>
        <span
          className={`font-display text-h3 ${row.tone === "na" ? "text-ink-3" : ""}`}
        >
          {row.day}
        </span>
      </span>
      <span className="grid min-w-0 justify-items-start gap-[4px] @4xl:grid-flow-col @4xl:items-center @4xl:justify-start @4xl:gap-[16px]">
        {row.marker ??
          (row.busy === undefined ? null : (
            <span className="bg-butter text-ink inline-flex items-center rounded-full px-[10px] py-[2px] text-sm font-bold">
              {row.busy}
            </span>
          ))}
        <span
          className={`text-ui tabular-nums ${row.tone === "off" ? "font-bold" : ""} ${row.tone === "na" ? "text-ink-3" : ""}`}
        >
          {row.status}
        </span>
        {row.badge === undefined ? null : (
          <span className="text-sky-strong text-sm font-bold">{row.badge}</span>
        )}
        {row.note === undefined ? null : (
          <span className="text-ink-2 text-sm">{row.note}</span>
        )}
      </span>
    </>
  );
  const grid =
    "grid grid-cols-[58px_minmax(0,1fr)_auto] items-center gap-x-[12px] gap-y-[4px] @4xl:grid-cols-[96px_minmax(0,1fr)_auto]";
  return (
    <li
      className={`border-rule min-h-[68px] border-b px-[14px] py-[10px] last:border-b-0 @4xl:px-[22px] ${TONE[row.tone]} has-[details[open]]:bg-sage-wash`}
      data-fo-day={row.date}
    >
      {row.edit === undefined ? (
        <div className={grid}>{head}</div>
      ) : (
        <details className="group">
          <summary
            className={`${grid} list-none [&::-webkit-details-marker]:hidden`}
          >
            {head}
            <span className={SUMMARY}>
              <span aria-hidden="true">{row.edit.summary}</span>
              <span className="sr-only">{row.edit.summaryLabel}</span>
            </span>
          </summary>
          <div className="border-field-edge mt-[8px] grid max-w-[560px] gap-[14px] border-t border-dashed pt-[14px] pb-[6px]">
            {row.edit.form}
          </div>
        </details>
      )}
    </li>
  );
}

/** The days as one labelled list per month, under the month's heading. */
export function DayMonths({
  months,
}: {
  readonly months: DayListProps["months"];
}): ReactElement {
  return (
    <>
      {months.map((month) => (
        <section
          key={month.heading}
          aria-label={month.heading}
          className="grid gap-[10px]"
        >
          <h3 className="text-ink-2 m-0 text-xs font-bold tracking-(--tracking-label) uppercase">
            {month.heading}
          </h3>
          <ul className="bg-card m-0 grid list-none overflow-hidden rounded-(--radius-photo-s) p-0 shadow-[inset_0_0_0_1px_var(--color-rule)]">
            {month.rows.map((row) => (
              <DayRow key={row.date} row={row} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function DayList({
  title,
  intro,
  notice,
  usual,
  range,
  months,
  empty,
}: DayListProps): ReactElement {
  return (
    <div className="grid content-start gap-[24px]">
      <header className="grid gap-[8px]">
        <h1 className="font-display text-2xl-s m-0 leading-[1.1] font-normal">
          {title}
        </h1>
        <p className="text-ink-2 m-0">{intro}</p>
      </header>
      {notice}
      {empty !== undefined ? (
        <p className="bg-paper-2 text-ink-2 m-0 rounded-(--radius-field) px-[18px] py-[16px]">
          {empty}
        </p>
      ) : (
        <div className="grid items-start gap-[24px] @4xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)] @4xl:gap-[32px]">
          <section aria-labelledby="days-range" className="grid gap-[16px]">
            <h2
              id="days-range"
              className="font-display text-h3 m-0 leading-[1.2] font-normal"
            >
              {range}
            </h2>
            <DayMonths months={months} />
          </section>
          {usual === undefined ? null : (
            <aside className="bg-card max-@4xl:order-first grid gap-[8px] rounded-(--radius-photo-s) px-[18px] py-[16px] shadow-[inset_0_0_0_1px_var(--color-rule),var(--shadow-xs)] @4xl:sticky @4xl:top-[24px] @4xl:order-last">
              <h2 className="text-ink-3 m-0 font-sans text-xs font-bold tracking-(--tracking-label) uppercase">
                {usual.title}
              </h2>
              <p className="font-display text-md m-0 leading-[1.2]">
                {usual.value}
              </p>
              <p className="text-ink-2 m-0 text-sm">{usual.note}</p>
              <details>
                <summary className={SUMMARY} aria-label={usual.changeLabel}>
                  {usual.change}
                </summary>
                <div className="mt-[8px] grid gap-[14px]">{usual.form}</div>
              </details>
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
