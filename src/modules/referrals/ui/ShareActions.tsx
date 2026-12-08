"use client";

/**
 * @purpose The share block's one island: Copy link and the device share sheet
 * @spec 050
 *
 * Spec 050 §5.3, §5.4, AC-6 (TASK-486; `confirmation-*` ShareBlock). It renders nothing on the
 * server and on the hydrating render, so with JavaScript off the block keeps only the read-only
 * link and the WhatsApp link. `copy` writes exactly `link` and its label turns to `copied`, said
 * once through its own `aria-live` text; `share` appears only where `navigator.share` exists. It
 * sends nothing anywhere itself. At most 1 024 B Brotli.
 */
import { type ReactElement, useState, useSyncExternalStore } from "react";

const unchanging = () => () => {};

export interface ShareActionsProps {
  readonly kind: "copy" | "share";
  readonly link: string;
  readonly label: string;
  readonly copied: string;
  readonly className: string;
}

export function ShareActions({
  kind,
  link,
  label,
  copied,
  className,
}: ShareActionsProps): ReactElement | null {
  // False on the server and while hydrating; then whether this control can act here.
  const ready = useSyncExternalStore(
    unchanging,
    () => kind === "copy" || typeof navigator.share === "function",
    () => false,
  );
  const [done, setDone] = useState(false);
  if (!ready) return null;
  const press = async (): Promise<void> => {
    try {
      if (kind === "share") await navigator.share({ url: link });
      else {
        await navigator.clipboard.writeText(link);
        setDone(true);
      }
    } catch {
      // Dismissed or refused: nothing changes.
    }
  };
  return (
    <button className={className} onClick={() => void press()} type="button">
      <span aria-live="polite">{done ? copied : label}</span>
    </button>
  );
}
