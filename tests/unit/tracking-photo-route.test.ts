/**
 * The buyer's tracking photo route reaches the private bucket (spec 018 AC-6; TASK-584, ORD-2).
 *
 * `GET /{locale}/track/{token}/photo` used to pass a constant `undefined` storage, so every
 * delivered order's photo answered 404 and the tracking page drew a broken image. The route now
 * hands `photoResponse` the R2 store over `R2_PRIVATE_BUCKET`, and where that bucket (or R2 as a
 * whole) is not configured it hands `undefined`, which `photoResponse` answers with its bare 404
 * (the integration suite's `noStorage` case) instead of throwing.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { R2Storage } from "../../src/lib/storage-r2.ts";

const calls: { token: string; storage: unknown }[] = [];

vi.mock("next-intl/server", () => ({ getTranslations: vi.fn() }));

vi.mock(
  "../../src/app/[locale]/(track)/track/[token]/tracking-routes.ts",
  async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    photoResponse: (token: string, dependencies: { storage: unknown }) => {
      calls.push({ token, storage: dependencies.storage });
      return Promise.resolve(new Response(null, { status: 204 }));
    },
  }),
);

const R2 = {
  R2_S3_ENDPOINT:
    "https://0123456789abcdef0123456789abcdef.eu.r2.cloudflarestorage.com",
  R2_ACCESS_KEY_ID: "fixture-access-key-id",
  R2_SECRET_ACCESS_KEY: "fixture-secret-access-key",
  R2_BUCKET: "flowersoverseas-media",
  R2_BACKUPS_BUCKET: "flowersoverseas-backups",
};

const { GET } =
  await import("../../src/app/[locale]/(track)/track/[token]/photo/route.ts");
const { trackingPhotoStorage } =
  await import("../../src/app/[locale]/(track)/track/[token]/tracking-routes.ts");

async function get(): Promise<unknown> {
  calls.length = 0;
  await GET(new Request("https://example.test/en-gb/track/T/photo"), {
    params: Promise.resolve({ locale: "en-gb", token: "T" }),
  });
  expect(calls).toHaveLength(1);
  return calls[0]?.storage;
}

describe("tracking photo route storage (AC-6, ORD-2)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("passes the R2 store over the private bucket when it is configured", async () => {
    for (const [key, value] of Object.entries(R2)) vi.stubEnv(key, value);
    vi.stubEnv("R2_PRIVATE_BUCKET", "flowersoverseas-private");
    expect(await get()).toBeInstanceOf(R2Storage);
  });

  it("passes no storage, without throwing, when R2_PRIVATE_BUCKET is unset", async () => {
    for (const [key, value] of Object.entries(R2)) vi.stubEnv(key, value);
    vi.stubEnv("R2_PRIVATE_BUCKET", "");
    expect(await get()).toBeUndefined();
  });

  it("passes no storage, without throwing, when R2 is not configured at all", () => {
    expect(trackingPhotoStorage({})).toBeUndefined();
  });

  it("the store it builds may read the private bucket", () => {
    const storage = trackingPhotoStorage({
      ...R2,
      R2_PRIVATE_BUCKET: "flowersoverseas-private",
    });
    expect(storage).toBeInstanceOf(R2Storage);
  });
});
