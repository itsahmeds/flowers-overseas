"use client";

/**
 * @purpose The saved-offer note's lazy boundary: the one `import()` of its island
 * @spec 050
 *
 * Spec 050 §5.4 (TASK-486): the layout mounts `SavedOfferNote` inside
 * `<AfterPaint island="saved-offer-note" on="paint">`, so this loader, and the island's chunk,
 * load only after the LCP paint (spec 004 §14 A-founder-2026-10-15b; `deferredSet.ts`).
 */
import { type ComponentType, lazy } from "react";

import type { SavedOfferNoteIslandProps } from "./SavedOfferNoteIsland.tsx";

const Island = lazy<ComponentType<SavedOfferNoteIslandProps>>(
  async () => import("./SavedOfferNoteIsland.tsx"),
);

export function SavedOfferNoteLoader(props: SavedOfferNoteIslandProps) {
  return <Island {...props} />;
}
