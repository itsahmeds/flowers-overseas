/**
 * T-92's integration half (spec 004 §14 A-founder-2026-10-24a item 3 "The waitlist", AC-86;
 * TASK-395), on a throwaway Postgres 16, never `.env.local`: migration `0050`'s
 * `waitlist_signup` with its RLS, the signup as the system role (one row per address and
 * country, unconfirmed), the confirm and stop stamps, the three sweeps on an injected clock, and
 * the migration's down and up again.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { runRetentionSweep } from "../../src/jobs/retention.ts";
import {
  confirmWaitlistSignup,
  stopWaitlistSignup,
  storeWaitlistSignup,
} from "../../src/modules/customers/waitlist.ts";
import { runnerOf } from "./support/sql-runner.ts";
import {
  asApp,
  probeLocalServer,
  rolledBack,
  scratchDatabase,
  type ScratchDatabase,
  type Tx,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

const MIGRATIONS = resolve(import.meta.dirname, "../../db/migrations");
const NOW = new Date("2030-06-01T03:00:00.000Z");
const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
const HASH = "a".repeat(64);

async function signup(tx: Tx, email: string) {
  await asApp(tx, { role: "system" });
  const row = await storeWaitlistSignup(runnerOf(tx), {
    email,
    iso2: "PT",
    locale: "en",
    consentTextHash: HASH,
  });
  await tx.unsafe("RESET ROLE");
  return row;
}

async function rows(tx: Tx) {
  return tx<
    {
      email: string;
      confirmed_at: Date | null;
      unsubscribed_at: Date | null;
    }[]
  >`SELECT email, confirmed_at, unsubscribed_at FROM waitlist_signup ORDER BY email`;
}

describe.skipIf(server.url === undefined)(
  `T-92 — the waitlist's rows, links and sweeps (spec 004 AC-86)${server.url === undefined ? ` — skipped: ${server.reason}` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(server.url ?? "", "waitlist");
      await scratch.sql`INSERT INTO locale (code, bcp47, name) VALUES ('en', 'en', 'English')`;
      // `0056_referrals` seeds the currencies (TASK-434).
      await scratch.sql`INSERT INTO currency (code, minor_unit_exponent) VALUES ('EUR', 2)
                        ON CONFLICT DO NOTHING`;
      await scratch.sql`INSERT INTO country (iso2, currency_code, vat_rate_bp, iana_zone)
                        VALUES ('PT', 'EUR', 2300, 'Europe/Lisbon')
                        ON CONFLICT (iso2) DO NOTHING`; // 0073 (spec 051) inserts PT
    }, 120_000);

    afterAll(async () => {
      await scratch.drop();
    });

    it("stores one unconfirmed row per address and country, whatever the case", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const first = await signup(tx, "anna@example.test");
        const again = await signup(tx, "ANNA@example.test");
        expect(first.confirmed).toBe(false);
        expect(again).toEqual(first);
        expect(await rows(tx)).toEqual([
          {
            email: "anna@example.test",
            confirmed_at: null,
            unsubscribed_at: null,
          },
        ]);
      });
    });

    it("confirming sets confirmed_at once; a later signup is already confirmed", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const { id } = await signup(tx, "anna@example.test");
        await asApp(tx, { role: "system" });
        const db = runnerOf(tx);
        expect(await confirmWaitlistSignup(db, id, daysAgo(2))).toEqual({
          iso2: "PT",
          locale: "en",
        });
        await confirmWaitlistSignup(db, id, NOW);
        await tx.unsafe("RESET ROLE");
        expect((await rows(tx))[0]?.confirmed_at).toEqual(daysAgo(2));
        expect((await signup(tx, "anna@example.test")).confirmed).toBe(true);
      });
    });

    it("stopping sets unsubscribed_at; the row confirms no more and frees the address", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const { id } = await signup(tx, "anna@example.test");
        await asApp(tx, { role: "system" });
        const db = runnerOf(tx);
        expect(await stopWaitlistSignup(db, id, NOW)).toEqual({
          iso2: "PT",
          locale: "en",
        });
        expect(await confirmWaitlistSignup(db, id, NOW)).toBeNull();
        await tx.unsafe("RESET ROLE");
        const fresh = await signup(tx, "anna@example.test");
        expect(fresh.id).not.toBe(id);
      });
    });

    it("is unreadable to the public and to a customer; an admin reads it", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        await signup(tx, "anna@example.test");
        for (const role of ["public", "customer"] as const) {
          await asApp(tx, { role });
          expect(await tx`SELECT id FROM waitlist_signup`).toHaveLength(0);
          await tx.unsafe("RESET ROLE");
        }
        await asApp(tx, { role: "admin" });
        expect(await tx`SELECT id FROM waitlist_signup`).toHaveLength(1);
        await tx.unsafe("RESET ROLE");
      });
    });

    it("sweeps: unconfirmed after 7 days, unsubscribed 7 days on, notified after 30, confirmed after 24 months", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const add = (
          email: string,
          created: Date,
          moments: {
            confirmed?: Date;
            notified?: Date;
            unsubscribed?: Date;
          } = {},
        ) => tx`INSERT INTO waitlist_signup (email, country_iso2, locale, consent_text_hash,
                  created_at, confirmed_at, notified_at, unsubscribed_at)
                VALUES (${email}, 'PT', 'en', ${HASH}, ${created},
                  ${moments.confirmed ?? null}, ${moments.notified ?? null},
                  ${moments.unsubscribed ?? null})`;
        await add("a-unconfirmed-8d@example.test", daysAgo(8));
        await add("b-unconfirmed-6d@example.test", daysAgo(6));
        await add("c-stopped-8d@example.test", daysAgo(100), {
          confirmed: daysAgo(99),
          unsubscribed: daysAgo(8),
        });
        await add("d-notified-31d@example.test", daysAgo(100), {
          confirmed: daysAgo(99),
          notified: daysAgo(31),
        });
        await add("e-notified-29d@example.test", daysAgo(100), {
          confirmed: daysAgo(99),
          notified: daysAgo(29),
        });
        await add("f-confirmed-731d@example.test", daysAgo(800), {
          confirmed: daysAgo(731),
        });
        await add("g-confirmed-729d@example.test", daysAgo(800), {
          confirmed: daysAgo(729),
        });
        await asApp(tx, { role: "system" });
        const result = await runRetentionSweep(runnerOf(tx), {
          now: NOW,
          dryRun: false,
        });
        await tx.unsafe("RESET ROLE");
        const counted = Object.fromEntries(
          result.policies
            .filter((outcome) => outcome.key.startsWith("waitlist_"))
            .map((outcome) => [outcome.key, outcome.counts]),
        );
        expect(counted).toEqual({
          waitlist_confirmed: { waitlist_signup: 1 },
          waitlist_notified: { waitlist_signup: 1 },
          waitlist_unconfirmed: { waitlist_signup: 2 },
        });
        expect((await rows(tx)).map((row) => row.email)).toEqual([
          "b-unconfirmed-6d@example.test",
          "e-notified-29d@example.test",
          "g-confirmed-729d@example.test",
        ]);
      });
    });

    it("rolls back and applies again (up, down, up)", async () => {
      const up = readFileSync(
        resolve(MIGRATIONS, "0050_commerce_structure.sql"),
        "utf8",
      );
      const down = readFileSync(
        resolve(MIGRATIONS, "0050_commerce_structure.down.sql"),
        "utf8",
      );
      await rolledBack(scratch.sql, async (tx) => {
        await tx.unsafe(down);
        const gone = await tx`
          SELECT to_regclass('public.waitlist_signup') AS t,
            (SELECT count(*)::int FROM information_schema.columns
              WHERE table_name IN ('country', 'product')
                AND column_name IN ('sort_weight', 'core_rank')) AS c,
            (SELECT count(*)::int FROM retention_policy WHERE key LIKE 'waitlist_%') AS p`;
        expect(gone[0]).toEqual({ t: null, c: 0, p: 0 });
        await tx.unsafe(up);
        const back = await tx`
          SELECT to_regclass('public.waitlist_signup')::text AS t,
            (SELECT count(*)::int FROM information_schema.columns
              WHERE table_name IN ('country', 'product')
                AND column_name IN ('sort_weight', 'core_rank')) AS c,
            (SELECT count(*)::int FROM retention_policy WHERE key LIKE 'waitlist_%') AS p`;
        expect(back[0]).toEqual({ t: "waitlist_signup", c: 2, p: 3 });
      });
    });

    it("refuses a core rank outside 1 to 20 and a second product at one rank", async () => {
      await rolledBack(scratch.sql, async (tx) => {
        const [check] = await tx<{ def: string }[]>`
          SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conname = 'product_core_rank_check'`;
        expect(check?.def).toBe(
          "CHECK (((core_rank >= 1) AND (core_rank <= 20)))",
        );
        const [index] = await tx<{ def: string }[]>`
          SELECT indexdef AS def FROM pg_indexes WHERE indexname = 'product_core_rank_key'`;
        expect(index?.def).toContain("UNIQUE INDEX");
        expect(index?.def).toContain("WHERE (core_rank IS NOT NULL)");
      });
    });
  },
);
