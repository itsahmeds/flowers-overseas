/**
 * Spec 011 §5.1's `demo_order` retention row (TASK-567, the orchestrator's ruling of 2026-12-09
 * on TASK-211's escalation): 30 days after a demo or test order was placed, `retention.sweep`
 * deletes its photos and other assets (the objects through the storage seam, then the rows) in a
 * non-production environment, and keeps the order and its append-only events. In `production`,
 * and with no environment given, the policy is refused and changes nothing.
 *
 * Every case builds its rows as the server's superuser inside a rolled-back transaction, runs the
 * real sweep as `system` with an in-memory storage fake (never a real bucket), then reads what
 * changed. Local, disposable server only (`support/scratch-db.ts`).
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { DeploymentEnvironment } from "../../src/lib/env.schema.ts";
import {
  runRetentionSweep,
  type PolicyOutcome,
  type RetentionDb,
} from "../../src/jobs/retention.ts";
import { InMemoryStorage } from "../../src/lib/storage.ts";
import { insertPlacedOrder } from "../fixtures/order-state.ts";
import * as make from "./support/rows.ts";
import {
  asApp,
  pgFailure,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();
const DAY_MS = 86_400_000;
const PRIVATE_BUCKET = "fo-media-test";

/** The sweep's clock: a whole millisecond, so an order can sit exactly on the cut-off. */
const NOW = new Date(Math.floor(Date.now() / 1000) * 1000);
const CUTOFF = new Date(NOW.getTime() - 30 * DAY_MS);

const dialect = new PgDialect();

function runnerOf(tx: Tx): RetentionDb {
  return {
    async execute(query: SQL) {
      const { sql, params } = dialect.sqlToQuery(query);
      return tx.unsafe(sql, params as never[]);
    },
  };
}

/** Runs the sweep as `system` inside `tx` and returns the `demo_order` outcome. */
async function sweepDemoOrder(
  tx: Tx,
  options: {
    environment?: DeploymentEnvironment;
    storage?: InMemoryStorage;
    dryRun?: boolean;
  },
): Promise<PolicyOutcome> {
  await asApp(tx, { role: "system" });
  const result = await runRetentionSweep(runnerOf(tx), {
    now: NOW,
    dryRun: options.dryRun ?? false,
    ...(options.environment === undefined
      ? {}
      : { environment: options.environment }),
    ...(options.storage === undefined
      ? {}
      : { privateStore: { storage: options.storage, bucket: PRIVATE_BUCKET } }),
  });
  await tx.unsafe("RESET ROLE");
  const outcome = result.policies.find(({ key }) => key === "demo_order");
  if (outcome === undefined) throw new Error("no demo_order outcome");
  return outcome;
}

async function order(
  tx: Tx,
  mode: "demo" | "test" | "live",
  createdAt: Date,
): Promise<string> {
  const parents = await make.orderParents(tx);
  return insertPlacedOrder(tx, { ...parents, mode, createdAt });
}

interface Stored {
  readonly assetId: string;
  readonly keys: readonly string[];
}

/** A stored object for each key, in the fake bucket. */
async function store(
  storage: InMemoryStorage,
  keys: readonly string[],
): Promise<void> {
  for (const objectKey of keys) {
    await storage.put({
      bucket: PRIVATE_BUCKET,
      objectKey,
      body: new Uint8Array([1, 2, 3]),
      mime: "image/jpeg",
    });
  }
}

/** The order's delivery photo, with one variant, its objects in `storage`. */
async function photo(
  tx: Tx,
  storage: InMemoryStorage,
  orderId: string,
): Promise<Stored> {
  const assetId = await make.mediaAsset(tx);
  const [asset] = await tx<{ object_key: string }[]>`
    SELECT object_key FROM media_asset WHERE id = ${assetId}`;
  const variant = `delivery-proof/${assetId}/w640.webp`;
  await tx`
    INSERT INTO media_variant (media_asset_id, variant, object_key, format, width, height, bytes,
                               checksum_sha256)
    VALUES (${assetId}, 'w640', ${variant}, 'webp', 640, 800, 2048, ${"b".repeat(64)})`;
  await tx`
    INSERT INTO delivery_proof (order_id, media_asset_id, uploaded_by)
    VALUES (${orderId}, ${assetId}, 'partner')`;
  const keys = [asset?.object_key ?? "", variant];
  await store(storage, keys);
  return { assetId, keys };
}

/** A substitution note on the order, with a photo (no variant), its object in `storage`. */
async function substitutionPhoto(
  tx: Tx,
  storage: InMemoryStorage,
  orderId: string,
): Promise<Stored & { noteId: string }> {
  const assetId = await make.mediaAsset(tx, { kind: "partner" });
  const [asset] = await tx<{ object_key: string }[]>`
    SELECT object_key FROM media_asset WHERE id = ${assetId}`;
  const [note] = await tx<{ id: string }[]>`
    INSERT INTO substitution_note (order_id, proposed_by, proposal_md, media_asset_id)
    VALUES (${orderId}, 'partner', 'Peonies instead of roses', ${assetId})
    RETURNING id`;
  const keys = [asset?.object_key ?? ""];
  await store(storage, keys);
  return { assetId, keys, noteId: note?.id ?? "" };
}

async function present(
  storage: InMemoryStorage,
  keys: readonly string[],
): Promise<boolean[]> {
  return Promise.all(
    keys.map(
      async (objectKey) =>
        (await storage.head({ bucket: PRIVATE_BUCKET, objectKey })) !== null,
    ),
  );
}

/**
 * The orders, their events and the asset rows, as JSON text (what a refused run must keep). The
 * snapshots are left out: the same sweep's `demo_order_personal` pseudonymises them.
 */
async function state(tx: Tx): Promise<string> {
  const [row] = await tx<{ state: string }[]>`
    SELECT json_build_object(
      'order', (SELECT json_agg(to_jsonb(t) - 'recipient_snapshot' - 'buyer_snapshot'
                                - 'updated_at' ORDER BY t.id) FROM "order" t),
      'order_event', (SELECT json_agg(to_jsonb(t) ORDER BY t.order_id, t.seq) FROM order_event t),
      'delivery_proof', (SELECT json_agg(to_jsonb(t) ORDER BY t.id) FROM delivery_proof t),
      'substitution_note', (SELECT json_agg(to_jsonb(t) ORDER BY t.id) FROM substitution_note t),
      'media_asset', (SELECT json_agg(to_jsonb(t) ORDER BY t.id) FROM media_asset t),
      'media_variant', (SELECT json_agg(to_jsonb(t) ORDER BY t.object_key) FROM media_variant t)
    )::text AS state`;
  return row?.state ?? "";
}

/** Only the orders and their events (what an applied run must keep, snapshots aside). */
async function orderHistory(tx: Tx, orderIds: readonly string[]) {
  const [row] = await tx<{ state: string }[]>`
    SELECT json_build_object(
      'order', (SELECT json_agg(to_jsonb(t) - 'recipient_snapshot' - 'buyer_snapshot'
                                - 'updated_at' ORDER BY t.id)
                  FROM "order" t WHERE t.id IN ${tx(orderIds)}),
      'order_event', (SELECT json_agg(to_jsonb(t) ORDER BY t.order_id, t.seq)
                        FROM order_event t WHERE t.order_id IN ${tx(orderIds)})
    )::text AS state`;
  return row?.state ?? "";
}

/**
 * Four orders: a demo order exactly on the cut-off with a photo and a substitution photo; a test
 * order 31 days old with a photo; a demo order one millisecond younger than the cut-off and a live
 * order 31 days old, each with a photo.
 */
async function fixture(tx: Tx, storage: InMemoryStorage) {
  const dueDemo = await order(tx, "demo", CUTOFF);
  const dueTest = await order(
    tx,
    "test",
    new Date(NOW.getTime() - 31 * DAY_MS),
  );
  const youngDemo = await order(tx, "demo", new Date(CUTOFF.getTime() + 1));
  const live = await order(tx, "live", new Date(NOW.getTime() - 31 * DAY_MS));
  return {
    orders: { dueDemo, dueTest, youngDemo, live },
    due: [
      await photo(tx, storage, dueDemo),
      await substitutionPhoto(tx, storage, dueDemo),
      await photo(tx, storage, dueTest),
    ],
    kept: [await photo(tx, storage, youngDemo), await photo(tx, storage, live)],
  };
}

describe.skipIf(server.url === undefined)(
  `spec 011 §5.1 demo_order: demo and test order assets after 30 days, outside production${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "demo_assets");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("0070 seeds the demo_order row: 30 days, delete, on media_asset", async () => {
      const [row] = await scratch.sql<
        { entity_table: string; retention_days: number; action: string }[]
      >`SELECT entity_table, retention_days, action FROM retention_policy
         WHERE key = 'demo_order'`;
      expect(row).toEqual({
        entity_table: "media_asset",
        retention_days: 30,
        action: "delete",
      });
    });

    it("on staging deletes the due assets' objects and rows; the orders, their events and the note's text stay", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const storage = new InMemoryStorage();
        const { orders, due, kept } = await fixture(tx, storage);
        const ids = Object.values(orders);
        const history = await orderHistory(tx, ids);

        const outcome = await sweepDemoOrder(tx, {
          environment: "staging",
          storage,
        });

        expect(outcome).toEqual({
          key: "demo_order",
          status: "applied",
          counts: { assets: 3, objects: 5 },
          skipped: {},
        });
        for (const asset of due) {
          expect(await present(storage, asset.keys)).toEqual(
            asset.keys.map(() => false),
          );
        }
        for (const asset of kept) {
          expect(await present(storage, asset.keys)).toEqual([true, true]);
        }
        const assets = await tx<{ id: string }[]>`
          SELECT id FROM media_asset
           WHERE id IN ${tx([...due, ...kept].map((asset) => asset.assetId))}
           ORDER BY id`;
        expect(assets.map((row) => row.id)).toEqual(
          kept.map((asset) => asset.assetId).sort(),
        );
        const proofs = await tx<{ order_id: string }[]>`
          SELECT order_id FROM delivery_proof WHERE order_id IN ${tx(ids)} ORDER BY order_id`;
        expect(proofs.map((row) => row.order_id)).toEqual(
          [orders.youngDemo, orders.live].sort(),
        );
        const [note] = await tx<
          { proposal_md: string; media_asset_id: string | null }[]
        >`SELECT proposal_md, media_asset_id FROM substitution_note WHERE order_id = ${orders.dueDemo}`;
        expect(note).toEqual({
          proposal_md: "Peonies instead of roses",
          media_asset_id: null,
        });
        expect(await orderHistory(tx, ids)).toBe(history);
      });
    });

    it.each(["development", "test", "preview"] as const)(
      "runs in %s as on staging",
      async (environment) => {
        await rolledBack(scratch.sql, async (tx) => {
          const storage = new InMemoryStorage();
          await fixture(tx, storage);
          const outcome = await sweepDemoOrder(tx, { environment, storage });
          expect([outcome.status, outcome.counts]).toEqual([
            "applied",
            { assets: 3, objects: 5 },
          ]);
        });
      },
    );

    it("refuses to run in production: nothing read, no row and no object deleted", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const storage = new InMemoryStorage();
        const { due, kept } = await fixture(tx, storage);
        const before = await state(tx);

        const outcome = await sweepDemoOrder(tx, {
          environment: "production",
          storage,
        });

        expect(outcome).toEqual({
          key: "demo_order",
          status: "environment_refused",
          counts: { assets: 0, objects: 0 },
          skipped: {},
        });
        expect(await state(tx)).toBe(before);
        for (const asset of [...due, ...kept]) {
          expect((await present(storage, asset.keys)).every(Boolean)).toBe(
            true,
          );
        }
      });
    });

    it("refuses when no environment is given (fail closed)", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const storage = new InMemoryStorage();
        await fixture(tx, storage);
        const before = await state(tx);
        const outcome = await sweepDemoOrder(tx, { storage });
        expect(outcome.status).toBe("environment_refused");
        expect(await state(tx)).toBe(before);
      });
    });

    it("a dry run reports the real run's counts and changes nothing; with no private store nothing is deleted", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const storage = new InMemoryStorage();
        const { due } = await fixture(tx, storage);
        const before = await state(tx);

        const dry = await sweepDemoOrder(tx, {
          environment: "staging",
          storage,
          dryRun: true,
        });
        expect([dry.status, dry.counts]).toEqual([
          "dry_run",
          { assets: 3, objects: 5 },
        ]);

        const blind = await sweepDemoOrder(tx, { environment: "staging" });
        expect(blind).toEqual({
          key: "demo_order",
          status: "storage_unavailable",
          counts: { assets: 0, objects: 0 },
          skipped: { storage_unavailable: 3 },
        });
        expect(await state(tx)).toBe(before);
        for (const asset of due) {
          expect((await present(storage, asset.keys)).every(Boolean)).toBe(
            true,
          );
        }
      });
    });

    it("is idempotent, and leaves the event log's DELETE guard in force", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const storage = new InMemoryStorage();
        const { orders } = await fixture(tx, storage);
        await sweepDemoOrder(tx, { environment: "staging", storage });

        const again = await sweepDemoOrder(tx, {
          environment: "staging",
          storage,
        });
        expect(again.counts).toEqual({ assets: 0, objects: 0 });

        const triggers = await tx<{ tgname: string; tgenabled: string }[]>`
          SELECT tgname, tgenabled FROM pg_trigger
           WHERE tgrelid = 'public.order_event'::regclass
             AND tgname LIKE 'order_event_append_only%'
           ORDER BY tgname`;
        expect(triggers).toEqual([
          { tgname: "order_event_append_only", tgenabled: "O" },
          { tgname: "order_event_append_only_statement", tgenabled: "O" },
        ]);
        const refused = await pgFailure(tx, async (sp) => {
          await asApp(sp, { role: "system" });
          await sp`DELETE FROM order_event WHERE order_id = ${orders.dueDemo}`;
        });
        expect(refused.raised).toBe("ORDER_EVENT_APPEND_ONLY");
      });
    });
  },
);
