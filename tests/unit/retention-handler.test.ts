/**
 * The production `retention.sweep` handler (`src/jobs/handlers.ts`; spec 002 AC-20; TASK-025,
 * breaker hole 1 on PR 245): the job's `dryRun` reaches the sweep, the sweep runs as `system`
 * under the job's own name, and a dry run issues no `UPDATE`, `DELETE` or `INSERT`.
 *
 * `withSystemContext` is replaced by one that hands the handler a recording database whose
 * reads return a policy table and one due row per count, so a sweep that ignored `dryRun` would
 * issue the `DELETE`s of `fraud_signals` and `consent_records` here.
 *
 * The `delivery_photo` block (TASK-584, ORD-3): the handler hands the sweep the private bucket's
 * store as its photo `storage`, so a photo two years old is deleted (objects, then rows); with no
 * private bucket configured nothing is deleted and the policy says `storage_unavailable`.
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { InMemoryStorage, type ObjectLocation } from "../../src/lib/storage";

const dialect = new PgDialect();
const executed: string[] = [];
const params: unknown[][] = [];
const contexts: string[] = [];

const POLICIES = [
  { key: "consent_records", retention_days: 1825, action: "delete" },
  { key: "fraud_signals", retention_days: 365, action: "delete" },
  { key: "invoice_archive", retention_days: 3650, action: "keep" },
];

const PHOTO_POLICY = [
  { key: "delivery_photo", retention_days: 730, action: "delete" },
];

const PRIVATE = "flowersoverseas-private";

interface PhotoRow {
  readonly id: string;
  readonly asset_id: string;
  readonly bucket: string;
  readonly object_key: string;
  readonly variant_keys: string[] | null;
  readonly dispute: boolean;
}

const state: {
  policies: readonly object[];
  photos: readonly PhotoRow[];
  store: { storage: InMemoryStorage; bucket: string } | undefined;
} = { policies: POLICIES, photos: [], store: undefined };

vi.mock("../../src/jobs/privacy-runtime", () => ({
  optionalPrivateStore: () => Promise.resolve(state.store),
}));

vi.mock("../../src/lib/db", () => ({
  withSystemContext: async (
    job: string,
    fn: (db: { execute: (query: SQL) => Promise<unknown> }) => Promise<unknown>,
  ) => {
    contexts.push(job);
    return fn({
      async execute(query: SQL) {
        const rendered = dialect.sqlToQuery(query);
        const text = rendered.sql;
        executed.push(text);
        params.push(rendered.params);
        if (text.includes("FROM public.retention_policy"))
          return state.policies;
        if (text.includes("FROM public.delivery_proof p")) return state.photos;
        if (text.includes("count(*)")) return [{ count: 1 }];
        return [];
      },
    });
  },
}));

// The handlers module is large: load it once, outside any one test's 5 s budget.
beforeAll(async () => {
  await import("../../src/jobs/handlers");
}, 60_000);

const writes = () =>
  executed.filter((text) => /^\s*(UPDATE|DELETE|INSERT)\b/i.test(text));

describe("JOB_HANDLERS['retention.sweep'] (AC-20, hole 1)", () => {
  beforeEach(() => {
    executed.length = 0;
    params.length = 0;
    contexts.length = 0;
    state.policies = POLICIES;
    state.photos = [];
    state.store = undefined;
  });

  it("a dry run reads and writes nothing", async () => {
    const { JOB_HANDLERS } = await import("../../src/jobs/handlers");
    await JOB_HANDLERS["retention.sweep"]?.(
      { dryRun: true },
      { jobId: "j1", requestId: "system:test" },
    );
    expect(contexts).toEqual(["retention.sweep"]);
    expect(executed.length).toBeGreaterThan(0);
    expect(writes()).toEqual([]);
  });

  it("a real run deletes what is due", async () => {
    const { JOB_HANDLERS } = await import("../../src/jobs/handlers");
    await JOB_HANDLERS["retention.sweep"]?.(
      { dryRun: false },
      { jobId: "j2", requestId: "system:test" },
    );
    expect(writes().length).toBe(2);
  });
});

const NOW = new Date("2028-11-02T03:00:00.000Z");
/** Exactly two years (730 days, `retention_policy.delivery_photo`) before `NOW`. */
const TWO_YEARS_AGO = "2026-11-03T03:00:00.000Z";

function photo(id: string, dispute = false): PhotoRow {
  return {
    id: `00000000-0000-4000-8000-00000000000${id}`,
    asset_id: `00000000-0000-4000-8000-0000000000a${id}`,
    bucket: PRIVATE,
    object_key: `originals/delivery_proof/asset-${id}`,
    variant_keys: [`variants/delivery_proof/asset-${id}/w640.webp`],
    dispute,
  };
}

async function sweepPhotos(): Promise<void> {
  const { JOB_HANDLERS } = await import("../../src/jobs/handlers");
  await JOB_HANDLERS["retention.sweep"]?.(
    { dryRun: false },
    { jobId: "j3", requestId: "system:test" },
  );
}

async function put(
  storage: InMemoryStorage,
  location: ObjectLocation,
): Promise<void> {
  await storage.put({
    ...location,
    body: new Uint8Array([1, 2, 3]),
    mime: "image/jpeg",
  });
}

describe("JOB_HANDLERS['retention.sweep']: delivery photos (TASK-584, ORD-3)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    executed.length = 0;
    params.length = 0;
    state.policies = PHOTO_POLICY;
    state.photos = [];
    state.store = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("selects every photo uploaded at or before exactly two years ago", async () => {
    state.store = { storage: new InMemoryStorage(), bucket: PRIVATE };
    await sweepPhotos();
    const select = executed.findIndex((text) =>
      text.includes("FROM public.delivery_proof p"),
    );
    expect(executed[select]).toMatch(/p\.uploaded_at <= \$\d+::timestamptz/u);
    expect(params[select]).toContain(TWO_YEARS_AGO);
  });

  it("deletes a due photo's variant and original from the private bucket, then its rows", async () => {
    const storage = new InMemoryStorage();
    state.store = { storage, bucket: PRIVATE };
    const due = photo("1");
    state.photos = [due];
    const original = { bucket: PRIVATE, objectKey: due.object_key };
    const variant = { bucket: PRIVATE, objectKey: due.variant_keys?.[0] ?? "" };
    await put(storage, original);
    await put(storage, variant);

    await sweepPhotos();

    expect(await storage.head(original)).toBeNull();
    expect(await storage.head(variant)).toBeNull();
    expect(writes()).toEqual([
      "DELETE FROM public.delivery_proof WHERE id = $1::uuid",
      "DELETE FROM public.media_asset WHERE id = $1::uuid",
    ]);
  });

  it("keeps the photo of an order under dispute, objects and rows", async () => {
    const storage = new InMemoryStorage();
    state.store = { storage, bucket: PRIVATE };
    const disputed = photo("2", true);
    state.photos = [disputed];
    const original = { bucket: PRIVATE, objectKey: disputed.object_key };
    await put(storage, original);

    await sweepPhotos();

    expect(await storage.head(original)).not.toBeNull();
    expect(writes()).toEqual([]);
  });

  it("deletes the rows of a due photo whose objects are already gone", async () => {
    state.store = { storage: new InMemoryStorage(), bucket: PRIVATE };
    state.photos = [photo("3")];
    await sweepPhotos();
    expect(writes()).toEqual([
      "DELETE FROM public.delivery_proof WHERE id = $1::uuid",
      "DELETE FROM public.media_asset WHERE id = $1::uuid",
    ]);
  });

  it("deletes nothing, and still succeeds, when no private bucket is configured", async () => {
    state.photos = [photo("4")];
    await sweepPhotos();
    expect(writes()).toEqual([]);
  });
});
