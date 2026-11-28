/**
 * The `media.derive_variants` handler re-renders the products showing a photo once its variants
 * land (spec 012b §5.4; TASK-524): the shop shows an approved upload only with variants, so a
 * photo approved before they existed appears when the job writes them. A run that wrote nothing
 * invalidates nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  outcome: {} as Record<string, unknown>,
  invalidated: [] as (readonly string[])[],
  tagsAskedFor: [] as string[],
}));

vi.mock("../../src/lib/logger", () => ({
  logger: {
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  },
}));
vi.mock("../../src/lib/db", () => ({
  withSystemContext: (_job: string, fn: (db: unknown) => Promise<unknown>) =>
    fn({}),
}));
vi.mock("../../src/lib/cache", () => ({
  invalidate: (tags: readonly string[]) => {
    state.invalidated.push(tags);
    return Promise.resolve();
  },
}));
vi.mock("../../src/jobs/media-derive-variants", () => ({
  deriveAssetVariants: () => Promise.resolve(state.outcome),
}));
vi.mock("../../src/modules/admin/media", () => ({
  derivedPhotoTags: (_db: unknown, assetId: string) => {
    state.tagsAskedFor.push(assetId);
    return Promise.resolve(["catalog:PL", "product:FO-BQ-001", "sitemap"]);
  },
}));

const R2 = {
  R2_S3_ENDPOINT:
    "https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com",
  R2_ACCESS_KEY_ID: "fixture-access-key-id",
  R2_SECRET_ACCESS_KEY: "fixture-secret-access-key",
  R2_BUCKET: "flowersoverseas-media",
  R2_BACKUPS_BUCKET: "flowersoverseas-backups",
};

const ASSET = "6f1c2a4e-8d5b-4c3a-9e7f-0a1b2c3d4e5f";

async function run(): Promise<void> {
  const { JOB_HANDLERS } = await import("../../src/jobs/handlers");
  await JOB_HANDLERS["media.derive_variants"]?.(
    { assetId: ASSET, reason: "upload" },
    { jobId: "j1", requestId: "system:test" },
  );
}

describe("JOB_HANDLERS['media.derive_variants'] and the shop's cache", () => {
  beforeEach(() => {
    state.invalidated.length = 0;
    state.tagsAskedFor.length = 0;
    for (const [key, value] of Object.entries(R2)) vi.stubEnv(key, value);
  });

  it("invalidates the tags of the products showing the photo once variants are written", async () => {
    state.outcome = { status: "derived", inserted: 4, uploaded: 4, encoded: 4 };
    await run();
    expect(state.tagsAskedFor).toEqual([ASSET]);
    expect(state.invalidated).toEqual([
      ["catalog:PL", "product:FO-BQ-001", "sitemap"],
    ]);
  });

  it("invalidates nothing when the ladder was already current", async () => {
    state.outcome = { status: "current", inserted: 0, uploaded: 0, encoded: 0 };
    await run();
    expect(state.invalidated).toEqual([]);
  });
});
