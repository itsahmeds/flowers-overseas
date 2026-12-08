/**
 * `pnpm media:lqip`: the soft-loading placeholders, written from the published variants (spec 042
 * §5.1, §5.2, AC-17; spec 006 §14 A-founder-2026-10-20a; TASK-310).
 *
 * For every approved asset in `seed/data/media.json` it reads the asset's smallest published WebP
 * (a file `seed/data/media-variants.json` lists), checks it against the manifest's SHA-256, and
 * writes one row of `seed/data/media-lqip.json`: a WebP of at most 20 px on its long side and at
 * most 300 decoded bytes (16 x 20 for a 4:5 asset), and the asset's mean colour.
 *
 * **Published variants only, never `.local/`** (advisor memo 2026-10-20, F5). A variant is read
 * from its committed copy under `public/` where one exists (the home hero's ladder) and otherwise
 * from the media origin, by the manifest's own object key. So the command runs the same in any
 * worktree, with no originals and no derived tree. It fetches over the network, so it is a by-hand
 * generator like `media:variants`, not a CI step (spec 006 clause 2's reading); CI holds the
 * committed file to its rows and its cap through `pnpm seed:check`.
 *
 * `sharp` runs here only, never on the render path (`src/modules/ui/media/lqip.ts` reads the JSON).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { format as formatWithPrettier, resolveConfig } from "prettier";
import sharp from "sharp";

import {
  MediaFileSchema,
  MediaLqipFileSchema,
  MediaVariantsFileSchema,
  SEED_DATA_DIR,
} from "../seed/schema/files.ts";
import { SEED_DATASET_VERSION, SEED_SOURCE } from "../seed/schema/header.ts";
import {
  LQIP_DATA_URI_PREFIX,
  LQIP_MAX_DECODED_BYTES,
  type MediaLqipRow,
  type MediaVariantManifest,
} from "../seed/schema/media.ts";
import { mediaUrl } from "../src/lib/media-origin.ts";

/** The file this command writes, relative to the repository root. */
export const LQIP_MANIFEST_PATH = `${SEED_DATA_DIR}/media-lqip.json`;

/** The placeholder's long side in pixels: 16 x 20 for the 4:5 product photographs. */
export const LQIP_LONG_SIDE = 20;

/** WebP qualities tried in turn until the placeholder fits the cap. */
const QUALITIES = [50, 40, 30, 20, 10, 1] as const;

/** Where one published variant is read from. */
export type VariantLocation =
  | { readonly kind: "file"; readonly path: string }
  | { readonly kind: "url"; readonly url: string };

/** Reads a variant's bytes; the default reads the file or fetches the URL. */
export type VariantReader = (location: VariantLocation) => Promise<Uint8Array>;

/**
 * The committed copy of a variant, `public/{objectKey}`, where it exists; otherwise the media
 * origin's URL for the same key. No path here can name `.local/`.
 */
export function publishedVariantLocation(
  root: string,
  variant: MediaVariantManifest,
): VariantLocation {
  const path = join(root, "public", variant.objectKey);
  return existsSync(path)
    ? { kind: "file", path }
    : { kind: "url", url: mediaUrl(variant.objectKey) };
}

export const readVariant: VariantReader = async (location) => {
  if (location.kind === "file") return readFileSync(location.path);
  const response = await fetch(location.url);
  if (!response.ok) {
    throw new Error(`${location.url}: HTTP ${String(response.status)}`);
  }
  return new Uint8Array(await response.arrayBuffer());
};

/** An asset's smallest WebP variant: the cheapest published file that still holds its colours. */
export function sourceVariant(
  assetId: string,
  variants: readonly MediaVariantManifest[],
): MediaVariantManifest | undefined {
  return variants
    .filter((row) => row.assetId === assetId && row.format === "webp")
    .sort((a, b) => a.width - b.width)[0];
}

/** The placeholder's box: the variant's aspect ratio with its long side at `LQIP_LONG_SIDE`. */
export function lqipSize(
  width: number,
  height: number,
): { readonly width: number; readonly height: number } {
  const scale = LQIP_LONG_SIDE / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** One row from one variant's bytes: the highest-quality WebP under the cap, and the mean colour. */
export async function lqipRow(
  assetId: string,
  bytes: Uint8Array,
): Promise<MediaLqipRow> {
  const { width = 0, height = 0 } = await sharp(bytes).metadata();
  const size = lqipSize(width, height);
  for (const quality of QUALITIES) {
    const webp = await sharp(bytes)
      .resize(size.width, size.height, { fit: "cover" })
      .webp({ quality, effort: 6 })
      .toBuffer();
    if (webp.byteLength > LQIP_MAX_DECODED_BYTES) continue;
    const { channels } = await sharp(bytes).stats();
    const mean = (index: number): number =>
      Math.round(channels[index]?.mean ?? 0);
    return {
      assetId,
      placeholder: `${LQIP_DATA_URI_PREFIX}${webp.toString("base64")}`,
      fill: [mean(0), mean(1), mean(2)],
    };
  }
  throw new Error(
    `${assetId}: no WebP of ${String(size.width)} x ${String(size.height)} fits ${String(LQIP_MAX_DECODED_BYTES)} B`,
  );
}

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** Every approved asset's row, in `media.json`'s order, from its published variant. */
export async function generateLqip(
  root: string,
  read: VariantReader = readVariant,
): Promise<readonly MediaLqipRow[]> {
  const assets = MediaFileSchema.parse(
    JSON.parse(readFileSync(join(root, SEED_DATA_DIR, "media.json"), "utf8")),
  ).rows.filter((asset) => asset.reviewState === "approved");
  const variants = MediaVariantsFileSchema.parse(
    JSON.parse(
      readFileSync(join(root, SEED_DATA_DIR, "media-variants.json"), "utf8"),
    ),
  ).rows;

  const rows: MediaLqipRow[] = [];
  for (const asset of assets) {
    const variant = sourceVariant(asset.id, variants);
    if (variant === undefined) {
      throw new Error(
        `${asset.id}: approved with no WebP variant in media-variants.json; run \`pnpm media:variants\` first`,
      );
    }
    const bytes = await read(publishedVariantLocation(root, variant));
    if (sha256(bytes) !== variant.checksumSha256) {
      throw new Error(
        `${variant.objectKey}: the published bytes do not match the manifest's checksum`,
      );
    }
    rows.push(await lqipRow(asset.id, bytes));
  }
  return rows;
}

/** The file, as `pnpm format:check` expects it, validated by its own schema first. */
export async function serialiseLqip(
  root: string,
  rows: readonly MediaLqipRow[],
): Promise<string> {
  const value = MediaLqipFileSchema.parse({
    version: SEED_DATASET_VERSION,
    source: SEED_SOURCE,
    entity: "media_lqip",
    origin: "authored",
    rows,
  });
  const filepath = join(root, LQIP_MANIFEST_PATH);
  const config = await resolveConfig(filepath);
  return await formatWithPrettier(JSON.stringify(value, null, 2), {
    ...(config ?? {}),
    filepath,
  });
}

const isMain =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const root = process.cwd();
  const rows = await generateLqip(root);
  writeFileSync(
    join(root, LQIP_MANIFEST_PATH),
    await serialiseLqip(root, rows),
  );
  process.stdout.write(
    `${LQIP_MANIFEST_PATH}: ${String(rows.length)} placeholder(s)\n`,
  );
}
