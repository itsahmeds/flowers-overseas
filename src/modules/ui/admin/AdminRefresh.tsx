"use client";

/**
 * A list page's quiet re-render (spec 025 §5.3 "polling"; TASK-490): every `intervalMs` while the
 * tab is visible it asks Next to re-render the **server** page in place (`router.refresh()`), so the
 * list is never built in the browser. After 15 minutes without an interaction it stops for good,
 * as the order queue's poll does (spec 012 §2.6), and offers "Resume" (a reload). Every word is a
 * prop from the admin catalogue.
 */
import { useRouter } from "next/navigation";
import { type ReactElement, startTransition, useEffect, useState } from "react";

import { IDLE_PAUSE_MS } from "./queue-poll";

export interface AdminRefreshProps {
  readonly intervalMs: number;
  /** This view as it is: "Resume" reloads it and the refresh starts again. */
  readonly resumeHref: string;
  readonly checkingLabel: string;
  readonly pausedLabel: string;
  readonly resumeLabel: string;
}

const ACTIVITY_EVENTS = [
  "pointerdown",
  "keydown",
  "scroll",
  "focusin",
] as const;

export function AdminRefresh({
  intervalMs,
  resumeHref,
  checkingLabel,
  pausedLabel,
  resumeLabel,
}: AdminRefreshProps): ReactElement {
  const router = useRouter();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    let lastActivity = Date.now();
    const wake = (): void => {
      lastActivity = Date.now();
    };
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity >= IDLE_PAUSE_MS) {
        window.clearInterval(timer);
        setPaused(true);
        return;
      }
      if (document.visibilityState === "visible") {
        startTransition(() => {
          router.refresh();
        });
      }
    }, intervalMs);
    for (const type of ACTIVITY_EVENTS) {
      window.addEventListener(type, wake, { passive: true });
    }
    return () => {
      window.clearInterval(timer);
      for (const type of ACTIVITY_EVENTS) {
        window.removeEventListener(type, wake);
      }
    };
  }, [router, intervalMs]);

  return (
    <span
      aria-live="polite"
      className={`text-ink-2 inline-flex flex-wrap items-center gap-[8px] text-[13px] before:size-[8px] before:shrink-0 before:rounded-full before:content-[''] ${
        paused
          ? "before:bg-ink-3 before:shadow-[0_0_0_3px_var(--color-paper-3)]"
          : "before:bg-stem before:shadow-[0_0_0_3px_var(--color-leaf-wash)]"
      }`}
    >
      {paused ? (
        <span>
          {pausedLabel}{" "}
          <a
            href={resumeHref}
            className="text-link inline-flex min-h-[24px] items-center text-[14px] font-bold underline underline-offset-[3px]"
          >
            {resumeLabel}
          </a>
        </span>
      ) : (
        <span>{checkingLabel}</span>
      )}
    </span>
  );
}
