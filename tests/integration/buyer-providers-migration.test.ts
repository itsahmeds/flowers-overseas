/**
 * T-71: migration `0059_buyer_providers` on a database (spec 018 §14 A-founder-2026-10-25a S.7;
 * AC-71; TASK-413).
 *
 * The two flags exist, global and off; `accounts.linked_at` and the two tables exist with RLS
 * enabled and only `system` admitted; the migration rolls back and applies again on a seeded
 * database. The sweep half of T-71 (one day past `expires_at` deleted, an hour before kept) is in
 * `retention-sweep.test.ts`.
 *
 * Local disposable server only (`support/scratch-db.ts`).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  asApp,
  probeLocalServer,
  rolledBack,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The migrate round trip below runs the real migration runner four runs (down, up, down, up). Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 3 069 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;

/** Every migration below this one (TASK-483's `0058` is kept when it lands). */
const BEFORE = "0058";

async function objects(sql: Sql | Tx) {
  const [row] = await sql<
    {
      linked_at: string | null;
      pending: string[] | null;
      claim: string[] | null;
      rls: string[] | null;
      flags: { key: string; on: boolean }[] | null;
      retention: { key: string; days: number; action: string }[] | null;
    }[]
  >`
    SELECT
      (SELECT data_type::text FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'accounts'
          AND column_name = 'linked_at') AS linked_at,
      (SELECT array_agg(column_name::text ORDER BY column_name) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'auth_pending_link') AS pending,
      (SELECT array_agg(column_name::text ORDER BY column_name) FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'buyer_email_claim') AS claim,
      (SELECT array_agg(relname::text ORDER BY relname) FROM pg_class
        WHERE relname IN ('auth_pending_link', 'buyer_email_claim')
          AND relrowsecurity) AS rls,
      (SELECT json_agg(json_build_object('key', key, 'on', enabled_default) ORDER BY key)
         FROM feature_flag
        WHERE key IN ('auth.provider.google', 'auth.provider.apple')) AS flags,
      (SELECT json_agg(json_build_object('key', key, 'days', retention_days, 'action', action)
                       ORDER BY key)
         FROM retention_policy
        WHERE key IN ('auth_pending_link', 'buyer_email_claim')) AS retention`;
  return row;
}

const HASH = "a".repeat(64);

describe.skipIf(server.url === undefined)(
  `spec 018 — migration 0059_buyer_providers${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url as string, "providers");
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("AC-71: the flags exist global and off, the column and both tables exist, RLS on, retention one day", async () => {
      const found = await objects(scratch.sql);
      expect(found).toEqual({
        linked_at: "timestamp with time zone",
        pending: [
          "cookie_hash",
          "created_at",
          "expires_at",
          "id",
          "identifier_hash",
          "provider",
          "provider_account_id",
        ],
        claim: [
          "created_at",
          "email_normalised",
          "expires_at",
          "id",
          "token_hash",
          "used_at",
          "user_id",
        ],
        rls: ["auth_pending_link", "buyer_email_claim"],
        flags: [
          { key: "auth.provider.apple", on: false },
          { key: "auth.provider.google", on: false },
        ],
        retention: [
          { key: "auth_pending_link", days: 1, action: "delete" },
          { key: "buyer_email_claim", days: 1, action: "delete" },
        ],
      });
      const [scopes] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM feature_flag_scope
        WHERE flag_key IN ('auth.provider.google', 'auth.provider.apple')`;
      expect(scopes?.n).toBe(0);
    });

    it("S.7: only `system` reads or writes either table; `customer` and `public` see nothing", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        await tx`INSERT INTO auth_pending_link
                   (cookie_hash, provider, provider_account_id, identifier_hash, expires_at)
                 VALUES (${HASH}, 'google', 'sub-1', ${HASH}, now() + interval '1 hour')`;
        for (const role of ["customer", "public", "admin"] as const) {
          await asApp(tx, {
            role,
            ...(role === "customer"
              ? { userId: "00000000-0000-4000-8000-000000000001" }
              : {}),
          });
          const seen = await tx<{ n: number }[]>`
            SELECT count(*)::int AS n FROM auth_pending_link`;
          expect([role, seen[0]?.n]).toEqual([role, 0]);
          await tx.unsafe("RESET ROLE");
        }
        await asApp(tx, { role: "system" });
        const seen = await tx<{ n: number }[]>`
          SELECT count(*)::int AS n FROM auth_pending_link`;
        expect(seen[0]?.n).toBe(1);
        await tx.unsafe("RESET ROLE");
      });
    });

    it("S.7: a provider outside google and apple is refused", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        await expect(
          tx`INSERT INTO auth_pending_link
               (cookie_hash, provider, provider_account_id, identifier_hash, expires_at)
             VALUES (${HASH}, 'facebook', 'sub-1', ${HASH}, now())`,
        ).rejects.toThrow(/auth_pending_link_provider_check/);
      });
    });

    it(
      "AC-71: rolls back (the accounts rows kept, the column gone) and applies again",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        const [user] = await scratch.sql<{ id: string }[]>`
        INSERT INTO users (email) VALUES ('round-trip@example.com') RETURNING id`;
        await scratch.sql`INSERT INTO accounts (user_id, type, provider, provider_account_id)
                        VALUES (${user?.id ?? ""}, 'oidc', 'google', 'sub-rt')`;
        await runner(scratch.url, ["--down", "--to", BEFORE]);
        expect(await objects(scratch.sql)).toEqual({
          linked_at: null,
          pending: null,
          claim: null,
          rls: null,
          flags: null,
          retention: null,
        });
        const [kept] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM accounts WHERE provider_account_id = 'sub-rt'`;
        expect(kept?.n).toBe(1);
        await runner(scratch.url);
        expect((await objects(scratch.sql))?.flags).toEqual([
          { key: "auth.provider.apple", on: false },
          { key: "auth.provider.google", on: false },
        ]);
        await runner(scratch.url, ["--down", "--to", BEFORE]);
        expect((await objects(scratch.sql))?.pending).toBeNull();
        await runner(scratch.url);
        expect((await objects(scratch.sql))?.linked_at).toBe(
          "timestamp with time zone",
        );
      },
    );
  },
);
