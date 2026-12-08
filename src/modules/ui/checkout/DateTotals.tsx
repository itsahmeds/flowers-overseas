"use client";

/**
 * `DateTotalsScope`, `DateTotalsView` and `DateTotalsText` — step 1's summary follows the date
 * radios (spec 010 AC-16, spec 024 AC-8; TASK-553, TASK-554).
 *
 * The server renders the summary's money once per date fee (`StepScreen.dateTotals`), and the
 * checked date's into the HTML, so with JavaScript off the summary already carries that date's
 * fee. With it on, the scope follows the checked `deliveryDate` radio and each `DateTotalsView`
 * shows the server's view for that date's fee, and `DateTotalsText` the server's text for that
 * date (the panel's date line). Nothing is priced or formatted here. React
 * reconciles one view into the other in place, so the panel's `aria-live` total announces the
 * new figure once.
 */
import {
  type ReactElement,
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

/** The radios' field name (step 1's form). */
const DATE_FIELD = "deliveryDate";

/** The checked date and its fee key, as the scope follows them. */
export interface CheckedDate {
  readonly date: string | null;
  readonly key: string | null;
}

const Checked = createContext<CheckedDate>({ date: null, key: null });

/** The parts of a form control the scope reads. */
export interface DateControl {
  readonly name?: unknown;
  readonly value?: unknown;
  readonly checked?: unknown;
}

/** The date of a checked date radio; `null` for any other control. */
function radioDate(control: DateControl | null): string | null {
  return control?.name === DATE_FIELD &&
    control.checked === true &&
    typeof control.value === "string"
    ? control.value
    : null;
}

/** The fee key of a checked date radio; `null` for any other control or an unknown date. */
export function dateKeyOf(
  byDate: Readonly<Record<string, string>>,
  control: DateControl | null,
): string | null {
  const date = radioDate(control);
  return date === null ? null : (byDate[date] ?? null);
}

/**
 * What the scope holds after `control` changes: a checked date radio's date, and its fee key
 * (the previous key for a date with none); any other control leaves `current` as it is.
 */
export function followDate(
  byDate: Readonly<Record<string, string>>,
  current: CheckedDate,
  control: DateControl | null,
): CheckedDate {
  const date = radioDate(control);
  if (date === null) return current;
  return { date, key: byDate[date] ?? current.key };
}

export interface DateTotalsScopeProps {
  /** Each selectable date's fee key. */
  readonly byDate: Readonly<Record<string, string>>;
  /** The key of the date the server checked; `null` when none is. */
  readonly initial: string | null;
  /** The date the server checked; `null` when none is. */
  readonly initialDate: string | null;
  readonly children: ReactNode;
}

export function DateTotalsScope({
  byDate,
  initial,
  initialDate,
  children,
}: DateTotalsScopeProps): ReactElement {
  const [checked, setChecked] = useState<CheckedDate>({
    date: initialDate,
    key: initial,
  });
  useEffect(() => {
    const follow = (control: unknown): void => {
      setChecked((current) =>
        followDate(byDate, current, control as DateControl | null),
      );
    };
    // A restored form (back and forward) may hold another date than the server checked.
    follow(document.querySelector(`input[name="${DATE_FIELD}"]:checked`));
    const onChange = (event: Event): void => {
      follow(event.target);
    };
    document.addEventListener("change", onChange);
    return () => {
      document.removeEventListener("change", onChange);
    };
  }, [byDate]);
  return <Checked value={checked}>{children}</Checked>;
}

export interface DateTotalsViewProps {
  /** The server's view for each fee key. */
  readonly views: Readonly<Record<string, ReactNode>>;
  /** What the server drew, shown while no key has a view. */
  readonly fallback: ReactNode;
}

export function DateTotalsView({
  views,
  fallback,
}: DateTotalsViewProps): ReactNode {
  const { key } = useContext(Checked);
  return (key === null ? undefined : views[key]) ?? fallback;
}

export interface DateTotalsTextProps {
  /** The server's text for each selectable date. */
  readonly texts: Readonly<Record<string, string>>;
  /** What the server drew, shown while the checked date has no text. */
  readonly fallback: string;
}

/** The checked date's text: the summary's date line (TASK-554). */
export function DateTotalsText({
  texts,
  fallback,
}: DateTotalsTextProps): string {
  const { date } = useContext(Checked);
  return (date === null ? undefined : texts[date]) ?? fallback;
}
