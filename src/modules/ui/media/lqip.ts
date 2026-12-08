/**
 * Soft loading's paint for a photograph box (spec 042 §5.3.4, idea 4, AC-15; TASK-310).
 *
 * A non-priority box paints its asset's `placeholder`, a tiny blurred WebP, as its background,
 * under the `<img>`; motion 11's fade then plays over it instead of over plain paper. The priority
 * box (the page's LCP image) paints only the asset's mean colour, never an image: a blurred box
 * that size could itself be reported as the LCP candidate (§13 Q10). An asset with no row (an
 * upload approved after the last `pnpm media:lqip`) keeps the paper box.
 *
 * The JSON is a typed build-time import, as `./manifest.ts` reads its files: no zod, no `sharp`
 * and no query on the render path (`MediaLqipFileSchema` and `pnpm seed:check` keep the file
 * honest). The data is server HTML, so the page is the same with JavaScript off.
 */
import type { CSSProperties } from "react";

import lqipFile from "../../../../seed/data/media-lqip.json" with { type: "json" };

import { interactions } from "@/config/interactions";

interface LqipEntry {
  readonly placeholder: string;
  readonly fill: readonly number[];
}

const lqipByAsset: ReadonlyMap<string, LqipEntry> = new Map(
  (lqipFile.rows as readonly (LqipEntry & { readonly assetId: string })[]).map(
    (row) => [row.assetId, row],
  ),
);

/** The box's inline background for this asset, or `undefined` for the paper box. */
export function softLoadingStyle(
  assetId: string,
  priority: boolean,
): CSSProperties | undefined {
  const entry = interactions.softLoading ? lqipByAsset.get(assetId) : undefined;
  if (entry === undefined) return undefined;
  if (priority) return { background: `rgb(${entry.fill.join(" ")})` };
  return { backgroundImage: `url(${entry.placeholder})` };
}
