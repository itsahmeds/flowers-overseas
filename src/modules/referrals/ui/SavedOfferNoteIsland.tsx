"use client";

/**
 * @purpose The saved-offer note: a fixed, dismissible "your friend's offer is saved" line
 * @spec 050
 *
 * Spec 050 §2.3, §5.3 "Public pages", §5.4; AC-11 (TASK-486; `saved-offer-note-*` `.gr-son`).
 * Loaded after the LCP paint by `SavedOfferNoteLoader`; shows only while `fo_ref_n=1`, makes no
 * request, never takes focus, and is `position: fixed` so it shifts nothing. Close deletes
 * `fo_ref_n` and leaves `fo_ref`. At most 512 B Brotli.
 */
import { type ReactElement, useState } from "react";

export interface SavedOfferNoteIslandProps {
  readonly text: string;
  readonly close: string;
  /** The note's and the Close button's classes, from the server: they stay out of this chunk. */
  readonly box: string;
  readonly button: string;
}

export default function SavedOfferNoteIsland({
  text,
  close,
  box,
  button,
}: SavedOfferNoteIslandProps): ReactElement | null {
  const [shown, setShown] = useState(() =>
    /(?:^|; )fo_ref_n=1(?:;|$)/u.test(document.cookie),
  );
  if (!shown) return null;
  return (
    <section aria-label={text} className={box} data-fo-saved-offer-note="">
      <p className="m-0 flex-1 pt-[2px]">{text}</p>
      <button
        aria-label={close}
        className={button}
        onClick={() => {
          document.cookie =
            "fo_ref_n=; Max-Age=0; Path=/; Secure; SameSite=Lax";
          setShown(false);
        }}
        type="button"
      >
        <svg aria-hidden="true" className="size-[18px]" viewBox="0 0 18 18">
          <path
            d="M4 4l10 10M14 4L4 14"
            stroke="currentColor"
            strokeWidth="1.8"
          />
        </svg>
      </button>
    </section>
  );
}
