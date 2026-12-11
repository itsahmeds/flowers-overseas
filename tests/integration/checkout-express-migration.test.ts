/**
 * T-63: migration `0062_checkout_express_channel` on a database (spec 013 §14
 * A-founder-2026-10-25a X.10; AC-63; TASK-421).
 *
 * `"order".checkout_channel` exists, `checkout` by default, its CHECK admitting exactly `checkout`
 * and `checkout_express` (an order written with `checkout_express` is `express-checkout.test.ts`'s
 * AC-56 case); the five flags exist and are off with no scope row; the migration rolls back (the
 * column and the flags gone, so no order holds `checkout_express`) and applies again.
 *
 * Local disposable server only (`support/scratch-db.ts`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  probeLocalServer,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The migrate round trip below runs the real migration runner four runs (down, up, down, up). Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 1 054 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;

/** Every migration below this one. */
const BEFORE = "0061";

const FLAGS = [
  "checkout.express_checkout",
  "payments.method.apple_pay",
  "payments.method.card",
  "payments.method.google_pay",
  "payments.method.link",
];

async function objects(sql: Sql) {
  const [row] = await sql<
    {
      column: { type: string; nullable: string; default: string } | null;
      check: string | null;
      flags: { key: string; on: boolean }[] | null;
      scopes: number;
    }[]
  >`
    SELECT
      (SELECT json_build_object('type', data_type, 'nullable', is_nullable,
                                'default', column_default)
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'order'
          AND column_name = 'checkout_channel') AS column,
      (SELECT pg_get_constraintdef(oid) FROM pg_constraint
        WHERE conname = 'order_checkout_channel_check') AS check,
      (SELECT json_agg(json_build_object('key', key, 'on', enabled_default) ORDER BY key)
         FROM feature_flag WHERE key = ANY(${FLAGS})) AS flags,
      (SELECT count(*)::int FROM feature_flag_scope WHERE flag_key = ANY(${FLAGS})) AS scopes`;
  return row;
}

describe.skipIf(server.url === undefined)(
  `spec 013 — migration 0062_checkout_express_channel${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "express_channel");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    const APPLIED = {
      column: { type: "text", nullable: "NO", default: "'checkout'::text" },
      check:
        "CHECK ((checkout_channel = ANY (ARRAY['checkout'::text, 'checkout_express'::text])))",
      flags: FLAGS.map((key) => ({ key, on: false })),
      scopes: 0,
    };

    it("AC-63: the column takes checkout and checkout_express, and the five flags exist, off", async () => {
      expect(await objects(scratch.sql)).toEqual(APPLIED);
    });

    it(
      "AC-63: rolls back (no column, no flag) and applies again, twice",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        const gone = { column: null, check: null, flags: null, scopes: 0 };
        await runner(scratch.url, ["--down", "--to", BEFORE]);
        expect(await objects(scratch.sql)).toEqual(gone);
        await runner(scratch.url);
        expect(await objects(scratch.sql)).toEqual(APPLIED);
        await runner(scratch.url, ["--down", "--to", BEFORE]);
        expect(await objects(scratch.sql)).toEqual(gone);
        await runner(scratch.url);
        expect(await objects(scratch.sql)).toEqual(APPLIED);
      },
    );
  },
);
