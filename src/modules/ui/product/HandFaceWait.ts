/**
 * Caveat waits for the buyer on the product page (TASK-650, finding LH-4; `docs/decisions/
 * 2026-12-11-product-lcp-fonts-photo.md`; spec 004 §14 A21 clause 3: Caveat is never preloaded).
 *
 * `PrintedCardPreview` draws the product page's card with `data-fo-hand-wait`, and while scripts
 * run `globals.css` sets that card's lines in the local fallback faces, so a phone's first paint
 * fetches no Caveat file and the page's LCP does not wait on it. The card island
 * (`CardMessageField`) runs `useHandFaceWait()`, which lets Caveat in (removes the attribute) once
 * the card is within `HAND_FACE_LEAD` of the viewport, or once the card's field takes focus,
 * whichever comes first; the browser then fetches the face and swaps it into the
 * sample's fixed four-line box, which moves nothing (TASK-642). Without `IntersectionObserver` it
 * lets Caveat in at once. Without JavaScript the `scripting` query does not match and the card is
 * in Caveat from the first paint, as before.
 *
 * Its own module so the island's byte budgets can tell its bytes from spec 042 idea 2's
 * (`tests/unit/interactions-budget.test.ts`). No network API, no storage: the face is fetched by the
 * browser's own CSS font loading.
 */
import { useEffect } from "react";

/**
 * The mark `PrintedCardPreview` puts on the product page's card while Caveat waits (the literal is
 * repeated there and in `globals.css`; `tests/unit/card-hand-face-wait.test.tsx` pins all three).
 */
export const HAND_FACE_WAIT = "data-fo-hand-wait";

/**
 * How far below the viewport the card lets Caveat in: 100 px of lead, so the face is usually there
 * by the time the sample scrolls into view, while a phone's first screen (the card starts about
 * 1,050 px down at 412 × 823) asks for no Caveat file.
 */
export const HAND_FACE_LEAD = "0px 0px 100px 0px";

/** Lets Caveat into every waiting card on the page. */
export function letHandFaceIn(): void {
  for (const card of document.querySelectorAll(`[${HAND_FACE_WAIT}]`)) {
    card.removeAttribute(HAND_FACE_WAIT);
  }
}

/**
 * Watches the waiting cards: lets Caveat in once one is within `HAND_FACE_LEAD` of the viewport, or
 * once the field a card mirrors (its words line's `data-fo-mirror` id) takes focus.
 */
export function useHandFaceWait(): void {
  useEffect(() => {
    const cards = [...document.querySelectorAll(`[${HAND_FACE_WAIT}]`)];
    if (cards.length === 0) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      letHandFaceIn();
      return undefined;
    }
    const fields = new Set(
      cards.map((card) =>
        card.querySelector("[data-fo-mirror]")?.getAttribute("data-fo-mirror"),
      ),
    );
    const stop = (): void => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocus);
    };
    const letIn = (): void => {
      letHandFaceIn();
      stop();
    };
    const onFocus = (event: FocusEvent): void => {
      if (fields.has((event.target as Element | null)?.id)) letIn();
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) letIn();
      },
      { rootMargin: HAND_FACE_LEAD },
    );
    for (const card of cards) observer.observe(card);
    document.addEventListener("focusin", onFocus);
    return stop;
  }, []);
}
