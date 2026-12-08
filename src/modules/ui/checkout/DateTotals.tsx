"use client";

/**
 * `DateTotalsScope` and `DateTotalsView` — step 1's summary follows the date radios (spec 010
 * AC-16, spec 024 AC-8; TASK-553).
 *
 * The server renders the summary's money once per date fee (`StepScreen.dateTotals`), and the
 * checked date's into the HTML, so with JavaScript off the summary already carries that date's
 * fee. With it on, the scope follows the checked `deliveryDate` radio and each `DateTotalsView`
 * shows the server's view for that date's fee. Nothing is priced or formatted here. React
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

const DateKey = createContext<string | null>(null);

/** The parts of a form control the scope reads. */
export interface DateControl {
  readonly name?: unknown;
  readonly value?: unknown;
  readonly checked?: unknown;
}

/** The fee key of a checked date radio; `null` for any other control or an unknown date. */
export function dateKeyOf(
  byDate: Readonly<Record<string, string>>,
  control: DateControl | null,
): string | null {
  if (
    control?.name !== DATE_FIELD ||
    control.checked !== true ||
    typeof control.value !== "string"
  ) {
    return null;
  }
  return byDate[control.value] ?? null;
}

export interface DateTotalsScopeProps {
  /** Each selectable date's fee key. */
  readonly byDate: Readonly<Record<string, string>>;
  /** The key of the date the server checked; `null` when none is. */
  readonly initial: string | null;
  readonly children: ReactNode;
}

export function DateTotalsScope({
  byDate,
  initial,
  children,
}: DateTotalsScopeProps): ReactElement {
  const [key, setKey] = useState(initial);
  useEffect(() => {
    const follow = (control: unknown): void => {
      const next = dateKeyOf(byDate, control as DateControl | null);
      if (next !== null) setKey(next);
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
  return <DateKey value={key}>{children}</DateKey>;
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
  const key = useContext(DateKey);
  return (key === null ? undefined : views[key]) ?? fallback;
}
