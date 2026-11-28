/**
 * Approved uploaded photos joined to the seed media manifest (spec 012b §2.2, §2.7, AC-23;
 * TASK-524).
 *
 * The shop resolves every photograph through spec 006's manifest (`@/modules/ui`'s
 * `assetsForProduct`, `altFor`, `resolveMedia`). With the database source on, the catalogue's media
 * provider (`./db/media.ts`) reads the photos admin attached to products and hands them here as
 * rows; this file turns them into manifest entries. Pure: no database, no clock, no environment.
 *
 * **One rule: a product's uploaded photos replace its seed photos.** A product with at least one
 * approved upload that has variants shows those, in the editor's order (primary first, then
 * `sort`), and none of its seed photos; every other product keeps the seed manifest's. The editor's
 * Photos tab is the only place a product's photos are chosen, and it lists uploads only, so a
 * product never shows a mix the editor cannot see.
 *
 * An entry's id is the **attachment** (`product_media.id`), not the media asset: alt text is per
 * attachment (`product_media_alt`), so one photo on two products keeps each product's own alt.
 */
import type {
  MediaAssetEntry,
  MediaManifest,
  MediaVariantEntry,
  VariantFormat,
} from "@/modules/ui";

/**
 * The crop slot of an uploaded product photo: the ladder `media.derive_variants` derives for
 * `depicts = 'product'` (`uploadSlotFor()` in `src/jobs/media-derive-variants.ts`).
 */
export const UPLOADED_PRODUCT_PHOTO_SLOT = "productHero";

/** One derived file of an uploaded photo, as `media_variant` holds it. */
export interface UploadedPhotoVariant {
  readonly variant: string;
  readonly format: VariantFormat;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly objectKey: string;
}

/** One approved photo attached to a product, with its variants and its alt text by locale. */
export interface UploadedPhotoRow {
  readonly attachmentId: string;
  readonly sku: string;
  /** `ai`, `photo` or `partner`: `ai` obliges the page's provenance note (spec 006 AC-17). */
  readonly source: string;
  readonly sort: number;
  readonly isPrimary: boolean;
  readonly variants: readonly UploadedPhotoVariant[];
  /** Alt text keyed by locale code, exactly as the editor saved it. */
  readonly alt: Readonly<Record<string, string>>;
}

function assetOf(row: UploadedPhotoRow): MediaAssetEntry {
  return {
    id: row.attachmentId,
    depicts: "product",
    slot: UPLOADED_PRODUCT_PHOTO_SLOT,
    source: row.source,
    // The provider reads approved photos only; the resolver checks this field again.
    reviewState: "approved",
    productSku: row.sku,
    sortOrder: row.sort,
    isPrimary: row.isPrimary,
  };
}

function variantsOf(row: UploadedPhotoRow): MediaVariantEntry[] {
  return row.variants.map((variant) => ({
    assetId: row.attachmentId,
    ...variant,
  }));
}

/** `seed` with `uploads` in place of the seed photos of every product they belong to. */
export function withUploadedPhotos(
  seed: MediaManifest,
  uploads: readonly UploadedPhotoRow[],
): MediaManifest {
  if (uploads.length === 0) return seed;
  const replaced = new Set(uploads.map((row) => row.sku));
  const alt: Record<string, Record<string, string>> = {};
  for (const [locale, index] of Object.entries(seed.alt)) {
    alt[locale] = { ...index };
  }
  for (const row of uploads) {
    for (const [locale, text] of Object.entries(row.alt)) {
      (alt[locale] ??= {})[row.attachmentId] = text;
    }
  }
  return {
    assets: [
      ...seed.assets.filter(
        (asset) =>
          asset.productSku === undefined || !replaced.has(asset.productSku),
      ),
      ...uploads.map(assetOf),
    ],
    variants: [...seed.variants, ...uploads.flatMap(variantsOf)],
    alt,
  };
}
