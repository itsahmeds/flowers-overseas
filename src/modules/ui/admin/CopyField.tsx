"use client";

/**
 * @purpose A read-only value with a Copy button and a polite "copied" status, for the admin feeds pages
 * @spec 046
 *
 * Spec 046 §5.3, §8 "Accessibility" (artboards `admin-feeds-*`, `admin-feed-detail-*`: the
 * proposed `CopyField`; TASK-455). The value is server-rendered text; the button appears only
 * once hydrated where the clipboard can be written (a control that cannot act is absent, spec 004
 * §14 A20). After a copy the `role="status"` line says so once; the button keeps its name, which
 * starts with its visible word.
 */
import { type ReactElement, useState, useSyncExternalStore } from "react";

import { adminButtonClass } from "./AdminControls";

const unchanging = () => () => {};

export interface CopyFieldProps {
  readonly value: string;
  /** The button's visible word ("Copy"). */
  readonly label: string;
  /** Its accessible name, which starts with `label` ("Copy the pl-pl feed address"). */
  readonly accessibleLabel: string;
  /** The status line after a copy. */
  readonly copied: string;
}

export function CopyField({
  value,
  label,
  accessibleLabel,
  copied,
}: CopyFieldProps): ReactElement {
  const ready = useSyncExternalStore(
    unchanging,
    () => typeof navigator.clipboard?.writeText === "function",
    () => false,
  );
  const [done, setDone] = useState(false);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
    } catch {
      // Refused by the browser: nothing changes.
    }
  };
  return (
    <div className="grid min-w-0 gap-[4px]">
      <div className="flex min-w-0 flex-wrap items-center gap-[8px]">
        <code className="min-w-0 text-[13px] [overflow-wrap:anywhere]">
          {value}
        </code>
        {ready ? (
          <button
            type="button"
            aria-label={accessibleLabel}
            className={adminButtonClass("ghost")}
            onClick={() => void copy()}
          >
            {label}
          </button>
        ) : null}
      </div>
      <p role="status" className="text-ink-3 m-0 text-[13px]">
        {done ? copied : ""}
      </p>
    </div>
  );
}
