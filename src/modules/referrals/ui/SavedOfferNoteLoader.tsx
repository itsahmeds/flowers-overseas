"use client";

/**
 * @purpose The saved-offer note's lazy boundary: the one `import()` of its island
 * @spec 050
 *
 * Spec 050 §5.4 (TASK-486): the layout mounts `SavedOfferNote` inside
 * `<AfterPaint island="saved-offer-note" on="paint">`, so this loader, and the island's chunk,
 * load only after the LCP paint (spec 004 §14 A-founder-2026-10-15b; `deferredSet.ts`).
 *
 * The island's chunk is requested only while `fo_ref_n=1` is set (TASK-566): the note shows only
 * then, so a visitor without the cookie, Lighthouse included, never fetches it. That kept 826 B
 * of script transfer off every page load.
 */
import { type ComponentType, lazy } from "react";

import type { SavedOfferNoteIslandProps } from "./SavedOfferNoteIsland.tsx";

const Island = lazy<ComponentType<SavedOfferNoteIslandProps>>(
  async () => import("./SavedOfferNoteIsland.tsx"),
);

/** The note's cookie, set by the referral landing (spec 050 §5.4). */
const SAVED_OFFER_COOKIE = /(?:^|; )fo_ref_n=1(?:;|$)/u;

export function SavedOfferNoteLoader(props: SavedOfferNoteIslandProps) {
  return SAVED_OFFER_COOKIE.test(document.cookie) ? (
    <Island {...props} />
  ) : null;
}
