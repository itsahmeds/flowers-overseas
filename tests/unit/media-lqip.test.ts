/**
 * T-17 (spec 042 AC-17; TASK-310): `pnpm media:lqip` writes one row per approved asset from the
 * **published** variants, with no `.local/` directory present and no path under it opened, and
 * `pnpm seed:check` fails on a missing row, a row for an unknown asset, or a placeholder over
 * 300 decoded bytes. Also T-15's unit half: every committed placeholder decodes to at most 300 B.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  type VariantLocation,
  generateLqip,
  publishedVariantLocation,
  readVariant,
  serialiseLqip,
} from "../../scripts/media-lqip.ts";
import {
  type SeedTree,
  checkSeedDataset,
  readSeedTree,
  seedDataFilePaths,
} from "../../seed/check.ts";
import { MediaLqipFileSchema } from "../../seed/schema/files.ts";
import {
  LQIP_DATA_URI_PREFIX,
  LQIP_MAX_DECODED_BYTES,
  lqipDecodedBytes,
} from "../../seed/schema/media.ts";
import { MEDIA_ORIGIN } from "../../src/lib/media-origin.ts";

const repoRoot = resolve(__dirname, "../..");
const LQIP = "media-lqip.json";
const TREE_TIMEOUT = 60_000;

const realMedia = JSON.parse(
  readFileSync(join(repoRoot, "seed/data/media.json"), "utf8"),
) as { rows: { id: string; reviewState: string }[] };
const realVariants = JSON.parse(
  readFileSync(join(repoRoot, "seed/data/media-variants.json"), "utf8"),
) as Record<string, unknown>;

/** The fixture's assets: two approved, one rejected (real rows, so the schema holds). */
const APPROVED = ["fo-bq-001-hero", "fo-bq-002-hero"] as const;
const REJECTED = "fo-pt-004-hero";

/** Each approved asset's solid colour, so its mean colour is known exactly. */
const COLOURS: Readonly<Record<string, readonly [number, number, number]>> = {
  "fo-bq-001-hero": [200, 100, 50],
  "fo-bq-002-hero": [20, 120, 220],
};

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

/** A 384 x 480 solid lossless WebP: a 4:5 product variant whose colour survives encoding. */
async function solidWebp(rgb: readonly [number, number, number]) {
  return await sharp({
    create: {
      width: 384,
      height: 480,
      channels: 3,
      background: { r: rgb[0], g: rgb[1], b: rgb[2] },
    },
  })
    .webp({ lossless: true })
    .toBuffer();
}

let root: string;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "fo-lqip-"));
  mkdirSync(join(root, "seed/data"), { recursive: true });
  const rows = realMedia.rows.filter((asset) =>
    [...APPROVED, REJECTED].includes(asset.id as (typeof APPROVED)[number]),
  );
  writeFileSync(
    join(root, "seed/data/media.json"),
    JSON.stringify({ ...realMedia, rows }),
  );
  const variantRows = [];
  for (const assetId of APPROVED) {
    const bytes = await solidWebp(COLOURS[assetId] ?? [0, 0, 0]);
    const objectKey = `media/${assetId}/384.webp`;
    mkdirSync(dirname(join(root, "public", objectKey)), { recursive: true });
    writeFileSync(join(root, "public", objectKey), bytes);
    variantRows.push({
      assetId,
      variant: "384",
      width: 384,
      height: 480,
      format: "webp",
      bytes: bytes.byteLength,
      checksumSha256: sha256(bytes),
      objectKey,
    });
  }
  writeFileSync(
    join(root, "seed/data/media-variants.json"),
    JSON.stringify({ ...realVariants, rows: variantRows }),
  );
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("`pnpm media:lqip` reads published variants only (AC-17)", () => {
  it("writes one row per approved asset, in `media.json`'s order, with no `.local/` present", async () => {
    expect(existsSync(join(root, ".local"))).toBe(false);
    const reads: VariantLocation[] = [];
    const rows = await generateLqip(root, async (location) => {
      reads.push(location);
      return await readVariant(location);
    });

    expect(rows.map((row) => row.assetId)).toEqual([...APPROVED]);
    expect(reads).toEqual(
      APPROVED.map((assetId) => ({
        kind: "file",
        path: join(root, "public", `media/${assetId}/384.webp`),
      })),
    );
    expect(
      reads.some((location) => JSON.stringify(location).includes(".local")),
    ).toBe(false);
  });

  it("makes a 16 x 20 WebP under the cap and the asset's mean colour", async () => {
    const rows = await generateLqip(root);
    for (const row of rows) {
      const bytes = Buffer.from(
        row.placeholder.slice(LQIP_DATA_URI_PREFIX.length),
        "base64",
      );
      expect(bytes.byteLength).toBeLessThanOrEqual(LQIP_MAX_DECODED_BYTES);
      const { width, height, format } = await sharp(bytes).metadata();
      expect([format, width, height]).toEqual(["webp", 16, 20]);
      expect(row.fill).toEqual(COLOURS[row.assetId]);
    }
  });

  it("writes a file `MediaLqipFileSchema` accepts", async () => {
    const text = await serialiseLqip(root, await generateLqip(root));
    const file = MediaLqipFileSchema.parse(JSON.parse(text));
    expect(file.rows).toHaveLength(APPROVED.length);
  });

  it("refuses bytes that are not the manifest's", async () => {
    await expect(
      generateLqip(root, async () => await solidWebp([1, 2, 3])),
    ).rejects.toThrow("checksum");
  });

  it("addresses a variant with no committed copy at the media origin, never at `.local/`", () => {
    const row = {
      assetId: "fo-bq-003-hero",
      variant: "384",
      width: 384,
      height: 480,
      format: "webp" as const,
      bytes: 1,
      checksumSha256: "0".repeat(64),
      objectKey: "media/fo-bq-003-hero/384.webp",
    };
    expect(publishedVariantLocation(root, row)).toEqual({
      kind: "url",
      url: `${MEDIA_ORIGIN}/media/fo-bq-003-hero/384.webp`,
    });
  });
});

describe("`pnpm seed:check` holds the placeholder file (AC-17)", () => {
  let tree: SeedTree;

  beforeAll(async () => {
    tree = await readSeedTree(repoRoot);
  }, TREE_TIMEOUT);

  const lqipFile = (): { rows: { assetId: string; placeholder: string }[] } =>
    structuredClone(tree.raw.get(LQIP)) as {
      rows: { assetId: string; placeholder: string }[];
    };

  const problemsWith = (file: unknown) =>
    checkSeedDataset({ ...tree, raw: new Map([...tree.raw, [LQIP, file]]) })
      .filter((problem) => problem.file === `seed/data/${LQIP}`)
      .map((problem) => `${problem.rule} ${problem.key}`);

  /** A placeholder URI that decodes to exactly `bytes` bytes. */
  const placeholderOf = (bytes: number): string =>
    `${LQIP_DATA_URI_PREFIX}${Buffer.alloc(bytes, 7).toString("base64")}`;

  it(
    "is clean on the committed file, and every placeholder decodes to at most 300 B (T-15)",
    () => {
      expect(problemsWith(lqipFile())).toEqual([]);
      const approved = realMedia.rows.filter(
        (asset) => asset.reviewState === "approved",
      );
      expect(lqipFile().rows).toHaveLength(approved.length);
      for (const row of lqipFile().rows) {
        expect(lqipDecodedBytes(row.placeholder)).toBeLessThanOrEqual(
          LQIP_MAX_DECODED_BYTES,
        );
      }
    },
    TREE_TIMEOUT,
  );

  it(
    "fails on a missing row",
    () => {
      const file = lqipFile();
      const [removed] = file.rows.splice(3, 1);
      expect(problemsWith(file)).toEqual([`lqip-missing ${removed?.assetId}`]);
    },
    TREE_TIMEOUT,
  );

  it(
    "fails on a row for an unknown or rejected asset",
    () => {
      const file = lqipFile();
      const first = file.rows[0];
      if (first === undefined) throw new Error("no rows");
      file.rows.push(
        { ...first, assetId: "fo-zz-999-hero" },
        { ...first, assetId: REJECTED },
      );
      expect(problemsWith(file)).toEqual([
        "lqip-unknown-asset fo-zz-999-hero",
        `lqip-unknown-asset ${REJECTED}`,
      ]);
    },
    TREE_TIMEOUT,
  );

  it(
    "fails on a placeholder of 301 B and passes one of exactly 300 B",
    () => {
      const over = lqipFile();
      const under = lqipFile();
      if (over.rows[5] === undefined || under.rows[5] === undefined) {
        throw new Error("no sixth row");
      }
      over.rows[5].placeholder = placeholderOf(LQIP_MAX_DECODED_BYTES + 1);
      under.rows[5].placeholder = placeholderOf(LQIP_MAX_DECODED_BYTES);
      expect(problemsWith(over)).toEqual(["schema rows.5.placeholder"]);
      expect(problemsWith(under)).toEqual([]);
    },
    TREE_TIMEOUT,
  );

  it("requires the file: `readSeedTree` reports it missing when it is not on disk", () => {
    expect(seedDataFilePaths({ copyLocales: [], altLocales: [] })).toContain(
      LQIP,
    );
  });
});
