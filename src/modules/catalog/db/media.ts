/**
 * `dbMediaProvider`: the shop's photos with the approved uploads from Postgres (spec 012b §2.2,
 * §2.7, AC-23; TASK-524).
 *
 * One statement per request (`scopedRead`, `./read.ts`) reads every photo attached to a product
 * that a page may show: `review_state = 'approved'` (only `attest()` sets it, spec 012b §2.4),
 * `visibility = 'public'` (RLS hides the rest from `app_web` and `app_build` as well), a product
 * photo, with at least one derived variant. Each row carries its variants and its alt text per
 * locale, and `withUploadedPhotos()` (`../uploaded-photos.ts`) joins them to the committed seed
 * manifest. A pending or rejected photo is never read, so it cannot render.
 *
 * Rows are parsed at this boundary (`CLAUDE.md`: zod at every boundary); one that does not parse
 * fails the read, and the render with it, as every database provider does (spec 012b §2.0 item 2).
 */
import { sql } from "drizzle-orm";
import { z } from "zod";

import type { DbTransaction } from "@/lib/db";
import { SkuSchema } from "@/config/catalogue/schemas";
import { type MediaManifest, committedMediaManifest } from "@/modules/ui";

import type { MediaProvider } from "../providers";
import { type UploadedPhotoRow, withUploadedPhotos } from "../uploaded-photos";

import { type CatalogDbOptions, scopedRead } from "./read";

const UploadedPhotoRowSchema = z
  .object({
    attachmentId: z.uuid(),
    sku: SkuSchema,
    source: z.enum(["ai", "photo", "partner"]),
    sort: z.number().int(),
    isPrimary: z.boolean(),
    variants: z
      .array(
        z
          .object({
            variant: z.string().min(1),
            format: z.enum(["avif", "webp", "jpeg"]),
            width: z.number().int().positive(),
            height: z.number().int().positive(),
            bytes: z.number().int().positive(),
            objectKey: z.string().min(1),
          })
          .strict(),
      )
      .min(1),
    alt: z.record(z.string(), z.string()),
  })
  .strict();

/** The approved, derived product photos attached to products, in the editor's order. */
export const UPLOADED_PHOTOS_QUERY = sql`
  SELECT pm.id::text AS "attachmentId",
         p.sku,
         a.source,
         pm.sort,
         pm.is_primary AS "isPrimary",
         (SELECT json_agg(json_build_object(
                   'variant', v.variant, 'format', v.format, 'width', v.width,
                   'height', v.height, 'bytes', v.bytes, 'objectKey', v.object_key)
                 ORDER BY v.width, v.format)
            FROM public.media_variant v WHERE v.media_asset_id = a.id) AS variants,
         coalesce((SELECT json_object_agg(al.locale_code, al.alt)
                     FROM public.product_media_alt al
                    WHERE al.product_media_id = pm.id), '{}'::json) AS alt
    FROM public.product_media pm
    JOIN public.media_asset a ON a.id = pm.media_asset_id
    JOIN public.product p ON p.id = pm.product_id
   WHERE a.review_state = 'approved'
     AND a.visibility = 'public'
     AND a.depicts = 'product'
     AND EXISTS (SELECT 1 FROM public.media_variant v WHERE v.media_asset_id = a.id)
   ORDER BY p.sku, pm.is_primary DESC, pm.sort, pm.id`;

async function uploadedPhotoRows(
  db: DbTransaction,
): Promise<readonly UploadedPhotoRow[]> {
  const rows = await db.execute(UPLOADED_PHOTOS_QUERY);
  return Array.from(rows as Iterable<unknown>, (row) =>
    UploadedPhotoRowSchema.parse(row),
  );
}

/** The provider over one set of options (a test passes its own runner and scope). */
export function createDbMediaProvider(
  options: CatalogDbOptions,
): MediaProvider {
  // Keyed on the request's frozen rows, so every read in one render hands out one manifest.
  const manifests = new WeakMap<readonly UploadedPhotoRow[], MediaManifest>();
  return {
    async photos() {
      const rows = await scopedRead(
        options,
        "media.uploaded",
        uploadedPhotoRows,
      );
      const known = manifests.get(rows);
      if (known !== undefined) return known;
      const manifest = withUploadedPhotos(committedMediaManifest, rows);
      manifests.set(rows, manifest);
      return manifest;
    },
  };
}
