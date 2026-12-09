/**
 * A post's cover image (spec 044 §2.9, AC-18; §14 A-orchestrator-2026-12-09e, AC-23; TASK-324).
 *
 *  - **What may be a cover.** A `media_asset` uploaded and reviewed through spec 012b §2.7, with
 *    `review_state = 'approved'` and `depicts` `context` or `brand`. The revision stores the asset id
 *    and its alt text; both are in the revision's hash (migration `0024`).
 *  - **What the page reads.** `BlogCoverAsset`, the facts of an attached asset the public role can
 *    see: its source and its derived variants. The database read returns one only for an approved,
 *    public `context` or `brand` asset with at least one variant (`./db/provider.ts`), and
 *    `BlogCoverAssetSchema` parses it at that boundary.
 *  - **What renders.** `blogCoverView()`: the cover only when spec 006's resolver would display it
 *    (approved, a page ladder, alt text that is not empty and not a file name), so the figure, the
 *    preload and `BlogPosting.image` read one answer. The AI note is chosen by the asset's
 *    `source`, never by what it depicts (A-orchestrator-2026-12-09e ruling 3).
 *
 * Pure: no database, no clock.
 */
import { z } from "zod";

import {
  type MediaManifest,
  type MediaSlot,
  resolveMedia,
} from "../../ui/index.ts";

/** What a cover may depict (§2.9): a place or our brand, never a product or a delivery. */
export const BLOG_COVER_DEPICTS = ["context", "brand"] as const;
export type BlogCoverDepicts = (typeof BLOG_COVER_DEPICTS)[number];

/** Whether an asset may be attached as a cover (AC-18): approved, and a place or our brand. */
export function isCoverEligible(asset: {
  readonly reviewState: string;
  readonly depicts: string;
}): boolean {
  return (
    asset.reviewState === "approved" &&
    (BLOG_COVER_DEPICTS as readonly string[]).includes(asset.depicts)
  );
}

const BlogCoverVariantSchema = z
  .object({
    variant: z.string().min(1),
    format: z.enum(["avif", "webp", "jpeg"]),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    bytes: z.number().int().positive(),
    objectKey: z.string().min(1),
  })
  .strict();

/** The public facts of an attached cover, as the database read returns them. */
export const BlogCoverAssetSchema = z
  .object({
    source: z.enum(["ai", "photo", "partner"]),
    depicts: z.enum(BLOG_COVER_DEPICTS),
    variants: z.array(BlogCoverVariantSchema).min(1),
  })
  .strict();
export type BlogCoverAsset = z.infer<typeof BlogCoverAssetSchema>;

/** The page box of each place a cover is shown (`../../ui/media/slots.ts`). */
export const BLOG_COVER_BOX = {
  /** The post's cover: above the fold, its single `priority` image. */
  post: "hero",
  /** The index's lazy thumbnail. */
  index: "thumb",
} as const satisfies Readonly<Record<string, MediaSlot>>;

/** One cover as the templates render it. */
export interface BlogCoverView {
  readonly mediaId: string;
  /** The revision's alt text: what the picture shows (AC-18). */
  readonly alt: string;
  /** `media.provenance.aiIllustration` renders as the figure's caption (AC-23). */
  readonly aiNote: boolean;
  /** A one-asset manifest `MediaAsset` resolves against. */
  readonly manifest: MediaManifest;
  /** The largest page variant's URL: `BlogPosting.image` (AC-11). */
  readonly url: string;
}

/** A one-asset manifest for the cover: its variants and its alt text in `locale`. */
export function coverManifest(
  mediaId: string,
  alt: string,
  asset: BlogCoverAsset,
  locale: string,
): MediaManifest {
  return {
    assets: [
      {
        id: mediaId,
        depicts: asset.depicts,
        // The crop `media.derive_variants` derives for each (`uploadSlotFor`): both map to the
        // `hero` box, the only above-the-fold box a cover needs.
        slot: asset.depicts === "context" ? "context" : "hero",
        source: asset.source,
        // The read returns approved assets only; the resolver checks this again.
        reviewState: "approved",
        sortOrder: 0,
        isPrimary: false,
      },
    ],
    variants: asset.variants.map((variant) => ({
      assetId: mediaId,
      ...variant,
    })),
    alt: { [locale]: { [mediaId]: alt } },
  };
}

/**
 * The cover of a revision in `locale`, or `undefined` when none renders: no cover attached, the
 * asset is not readable as an eligible cover, or the resolver would not display it.
 */
export function blogCoverView(
  mediaId: string | null,
  alt: string | null,
  asset: BlogCoverAsset | null,
  locale: string,
): BlogCoverView | undefined {
  if (mediaId === null || alt === null || asset === null) return undefined;
  const manifest = coverManifest(mediaId, alt, asset, locale);
  const resolved = resolveMedia({
    assetId: mediaId,
    locale,
    slot: BLOG_COVER_BOX.post,
    manifest,
  });
  if (resolved.kind !== "image") return undefined;
  return {
    mediaId,
    alt: resolved.alt,
    aiNote: asset.source === "ai",
    manifest,
    url: resolved.fallbackSrc,
  };
}
