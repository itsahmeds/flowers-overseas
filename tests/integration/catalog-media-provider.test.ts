/**
 * The catalogue's media provider against a migrated scratch database (spec 012b §2.7, AC-23's
 * render half; TASK-524).
 *
 * Four photos are attached to one product, read the way a page render reads them (`app_web`, the
 * public context): approved with variants, pending with variants, approved with no variant yet,
 * and approved but private. Only the first reaches the shop's manifest, with the editor's alt in
 * the locale that has one, and it replaces the product's seed photos. Then the derive job's tags:
 * a product priced in Poland that shows the photo re-renders with `product:{sku}`, `catalog:PL`
 * and `sitemap`.
 */
import { randomUUID } from "node:crypto";

import type { Sql } from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { DbTransaction } from "../../src/lib/db.ts";
import { derivedPhotoTags } from "../../src/modules/admin/media.ts";
import {
  type CatalogDbOptions,
  type CatalogDbRead,
  createDbMediaProvider,
} from "../../src/modules/catalog/db/index.ts";
import {
  altFor,
  assetsForProduct,
  committedMediaManifest,
} from "../../src/modules/ui/media/manifest.ts";

import { drizzleOver } from "./support/drizzle-tx.ts";
import * as make from "./support/rows.ts";
import {
  probeLocalServer,
  scratchDatabase,
  type ScratchDatabase,
} from "./support/scratch-db.ts";

vi.mock("@/lib/sentry", () => ({ captureGuardError: () => undefined }));

const server = await probeLocalServer();

const SKU = "FO-BQ-001";
const ALT_EN = "Twelve red garden roses tied with eucalyptus";

/** One read as a page render opens it: the public context, then `app_web`. */
function publicRead(pool: Sql): CatalogDbRead {
  return async <T>(query: (db: DbTransaction) => Promise<T>): Promise<T> =>
    (await pool.begin(async (tx) => {
      await tx.unsafe("SET LOCAL app.role = 'public'");
      await tx.unsafe("SET LOCAL app.request_id = 'catalog-media-provider'");
      await tx.unsafe("SET LOCAL ROLE app_web");
      return query(drizzleOver(tx, pool));
    })) as T;
}

/** One request's scope. */
function oneRequest(read: CatalogDbRead): CatalogDbOptions {
  const scope = new Map<string, Promise<unknown>>();
  return { read, scope: () => scope };
}

describe.skipIf(server.url === undefined)(
  `the catalogue's media provider (spec 012b §2.7)${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;
    let productId: string;
    const attachments = new Map<string, string>();
    const assets = new Map<string, string>();

    /** A product photo, approved through an attestation row when `approved`, with its variants. */
    async function photo(
      label: string,
      options: {
        approved: boolean;
        visibility: "public" | "private";
        variants: boolean;
      },
    ): Promise<void> {
      const assetId = randomUUID();
      const checksum = randomUUID().replaceAll("-", "").padEnd(64, "0");
      await scratch.sql.begin(async (tx) => {
        await tx`
          INSERT INTO media_asset (id, kind, bucket, object_key, mime, width, height, bytes,
                                   checksum_sha256, visibility, source, credit, licence, depicts,
                                   exif_stripped)
          VALUES (${assetId}, 'product', 'fo-media-private-test',
                  ${`originals/product/${assetId}`}, 'image/jpeg', 1200, 1500, 48213,
                  ${checksum}, ${options.visibility}, 'photo', 'Test Studio', 'CC-BY-4.0',
                  'product', true)`;
        if (options.approved) {
          await tx`
            INSERT INTO review_attestation (subject_kind, subject_ref, value_hash, decision,
                                            attester_name, channel)
            VALUES ('media_asset', ${checksum}, ${checksum}, 'approved', 'Test Reviewer',
                    'import')`;
          await tx`SELECT set_config('app.allow_review_write', 'on', true)`;
          await tx`
            UPDATE media_asset
               SET review_state = 'approved', reviewed_by = 'Test Reviewer', reviewed_at = now()
             WHERE id = ${assetId}`;
        }
        if (options.variants) {
          for (const [width, format] of [
            [384, "avif"],
            [384, "webp"],
            [1080, "avif"],
            [1080, "webp"],
          ] as const) {
            await tx`
              INSERT INTO media_variant (media_asset_id, variant, object_key, format, width,
                                         height, bytes, checksum_sha256)
              VALUES (${assetId}, ${String(width)},
                      ${`product/${assetId}/${String(width)}.${format}`}, ${format}, ${width},
                      ${width * 1.25}, 9000, ${"b".repeat(64)})`;
          }
        }
        const [attached] = await tx<{ id: string }[]>`
          INSERT INTO product_media (product_id, media_asset_id, sort, is_primary)
          VALUES (${productId}, ${assetId}, ${attachments.size},
                  ${options.approved && attachments.size === 0})
          RETURNING id`;
        const attachmentId = attached?.id ?? "";
        await tx`
          INSERT INTO product_media_alt (product_media_id, locale_code, alt)
          VALUES (${attachmentId}, 'en', ${`${ALT_EN} (${label})`})`;
        attachments.set(label, attachmentId);
        assets.set(label, assetId);
      });
    }

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url ?? "", "catalogmedia");
      await scratch.sql.begin(async (tx) => {
        const plId = await make.country(tx, "PL");
        await tx`INSERT INTO locale (code, bcp47, name) VALUES ('de', 'de-DE', 'Deutsch')
                 ON CONFLICT DO NOTHING`;
        const [product] = await tx<{ id: string }[]>`
          INSERT INTO product (sku, product_type, primary_flower, colour_primary, style,
                               price_tier, substitution_class, freshness_days)
          VALUES (${SKU}, 'bouquet', 'roses', 'red', 'classic', 'classic', 'main_flower', 5)
          RETURNING id`;
        productId = product?.id ?? "";
        await tx`INSERT INTO product_tier (product_id, tier_key, label_key, stems, sort, is_default)
                 VALUES (${productId}, 'stems_15', 'catalog.tier.stems', 15, 0, true)`;
        await tx`INSERT INTO country_price (product_id, country_id, tier_key, retail_minor,
                   currency_code, vat_rate_bp, active_from)
                 VALUES (${productId}, ${plId}, 'stems_15', 22900, 'PLN', 800, '2026-10-01')`;
      });
      await photo("approved", {
        approved: true,
        visibility: "public",
        variants: true,
      });
      await photo("pending", {
        approved: false,
        visibility: "public",
        variants: true,
      });
      await photo("underived", {
        approved: true,
        visibility: "public",
        variants: false,
      });
      await photo("private", {
        approved: true,
        visibility: "private",
        variants: true,
      });
    }, 180_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("serves only the approved, public, derived photo, in place of the product's seed photos", async () => {
      const photos = await createDbMediaProvider(
        oneRequest(publicRead(scratch.sql)),
      ).photos();
      expect(assetsForProduct(SKU, photos).map((asset) => asset.id)).toEqual([
        attachments.get("approved"),
      ]);
      expect(
        assetsForProduct(SKU, committedMediaManifest).length,
      ).toBeGreaterThan(0);
    });

    it("carries the editor's alt in its locale and none in another", async () => {
      const photos = await createDbMediaProvider(
        oneRequest(publicRead(scratch.sql)),
      ).photos();
      const id = attachments.get("approved") ?? "";
      expect(altFor(id, "en", photos)).toBe(`${ALT_EN} (approved)`);
      expect(altFor(id, "de", photos)).toBeUndefined();
    });

    it("carries the photo's variants under their stored object keys", async () => {
      const photos = await createDbMediaProvider(
        oneRequest(publicRead(scratch.sql)),
      ).photos();
      const id = attachments.get("approved") ?? "";
      const assetId = assets.get("approved") ?? "";
      expect(
        photos.variants
          .filter((variant) => variant.assetId === id)
          .map((variant) => variant.objectKey),
      ).toEqual([
        `product/${assetId}/384.avif`,
        `product/${assetId}/384.webp`,
        `product/${assetId}/1080.avif`,
        `product/${assetId}/1080.webp`,
      ]);
    });

    it("hands one request one manifest", async () => {
      const provider = createDbMediaProvider(
        oneRequest(publicRead(scratch.sql)),
      );
      expect(await provider.photos()).toBe(await provider.photos());
    });

    it("gives the derive job the tags of the products showing the photo", async () => {
      const tags = await scratch.sql.begin((tx) =>
        derivedPhotoTags(
          drizzleOver(tx, scratch.sql),
          assets.get("approved") ?? "",
        ),
      );
      expect(tags).toEqual(["catalog:PL", `product:${SKU}`, "sitemap"]);
    });
  },
);
