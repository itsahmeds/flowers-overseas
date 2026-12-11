/**
 * Spec 014 AC-27 (TASK-501): migration `0065_payments_fallback` and its rollback. After migrate an
 * `airwallex` payment inserts, an `airwallex` inbox row without its mode or type is refused and a
 * `resend` row without both inserts; the two flags exist, off; the rollback refuses with a live
 * Airwallex payment present and changes nothing, and otherwise round-trips twice.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { insertPlacedOrder } from "../fixtures/order-state.ts";
import { base, country, customer, recipient } from "./support/rows.ts";
import {
  pgFailure,
  probeLocalServer,
  runner,
  scratchDatabase,
  type ScratchDatabase,
  type Sql,
} from "./support/scratch-db.ts";

const server = await probeLocalServer();

/**
 * The migrate walk's budget (TASK-645, INT-3). The two migrate cases below run the real migration runner: one refused down; four runs (down, up, twice). Each run is a child process
 * that first waits for the runner lock behind any other file's migrate, so its time is mostly the
 * queue: 1 702 ms at most when green on the shared CI runner (seven runs), and past Vitest's 5 000 ms
 * default on a busy one (`referrals-credit-cap`, run 48658066370, 1.2 s on every other run). The
 * walk is the assertion, so it keeps its size and gets a budget that fits it: 120 s, the runner's
 * own limit for one child (`tests/integration/support/scratch-db.ts`), so a hung run or a lock
 * that never frees still fails here rather than at the job's timeout.
 */
const MIGRATE_WALK_TIMEOUT_MS = 120_000;

const BEFORE = "0064";

async function objects(sql: Sql) {
  const [row] = await sql<
    {
      payment: string | null;
      inbox: string | null;
      fields: string | null;
      stripe_fields: string | null;
      flags: { key: string; on: boolean }[] | null;
      index: string | null;
    }[]
  >`
    SELECT
      (SELECT pg_get_constraintdef(oid) FROM pg_constraint
        WHERE conname = 'payment_provider_check') AS payment,
      (SELECT pg_get_constraintdef(oid) FROM pg_constraint
        WHERE conname = 'webhook_inbox_provider_check') AS inbox,
      (SELECT pg_get_constraintdef(oid) FROM pg_constraint
        WHERE conname = 'webhook_inbox_card_provider_fields_check') AS fields,
      (SELECT pg_get_constraintdef(oid) FROM pg_constraint
        WHERE conname = 'webhook_inbox_stripe_fields_check') AS stripe_fields,
      (SELECT json_agg(json_build_object('key', key, 'on', enabled_default) ORDER BY key)
         FROM feature_flag WHERE key IN ('payments.airwallex', 'payments.fallback')) AS flags,
      (SELECT indexdef FROM pg_indexes WHERE indexname = 'payment_provider_created_at_idx')
        AS index`;
  return row;
}

describe.skipIf(server.url === undefined)(
  `spec 014 migration 0065_payments_fallback${server.url === undefined ? ` (skipped: ${server.reason})` : ""}`,
  () => {
    let scratch: ScratchDatabase;

    beforeAll(async () => {
      scratch = await scratchDatabase(
        server.url as string,
        "fallback_migration",
      );
    }, 600_000);

    afterAll(async () => {
      await scratch.drop();
    });

    async function airwallexPayment(livemode: boolean): Promise<string> {
      return scratch.sql.begin(async (tx) => {
        await base(tx);
        const customerId = await customer(tx);
        const [purchase] = await tx<{ id: string }[]>`
          INSERT INTO purchase (mode, buyer_currency_code, total_minor, locale_code, customer_id)
          VALUES (${livemode ? "live" : "test"}, 'PLN', 18900, 'en', ${customerId}) RETURNING id`;
        await insertPlacedOrder(tx, {
          customerId,
          recipientId: await recipient(tx, customerId),
          countryId: await country(tx, "PL"),
          mode: livemode ? "live" : "test",
          totalMinor: 18_900,
          purchaseId: purchase?.id ?? "",
        });
        const [payment] = await tx<{ id: string }[]>`
          INSERT INTO payment (purchase_id, provider, status, amount_minor, currency_code, livemode)
          VALUES (${purchase?.id ?? ""}, 'airwallex', 'pending', 18900, 'PLN', ${livemode})
          RETURNING id`;
        return payment?.id ?? "";
      });
    }

    const APPLIED = {
      payment:
        "CHECK ((provider = ANY (ARRAY['stripe'::text, 'mollie'::text, 'airwallex'::text])))",
      inbox:
        "CHECK ((provider = ANY (ARRAY['stripe'::text, 'mollie'::text, 'airwallex'::text, 'resend'::text])))",
      fields:
        "CHECK (((provider <> ALL (ARRAY['stripe'::text, 'airwallex'::text])) OR ((livemode IS NOT NULL) AND (event_type IS NOT NULL))))",
      stripe_fields: null,
      flags: [
        { key: "payments.airwallex", on: false },
        { key: "payments.fallback", on: false },
      ],
      index:
        "CREATE INDEX payment_provider_created_at_idx ON public.payment USING btree (provider, created_at)",
    };

    it("AC-27: an airwallex payment inserts; an airwallex inbox row needs its mode and type; a resend row does not", async () => {
      expect(await objects(scratch.sql)).toEqual(APPLIED);
      expect(await airwallexPayment(false)).toMatch(/^[0-9a-f-]{36}$/);
      const refused = await scratch.sql.begin((tx) =>
        pgFailure(
          tx,
          (
            sp,
          ) => sp`INSERT INTO webhook_inbox (provider, event_id, signature_verified, raw)
                     VALUES ('airwallex', 'evt_null_fields', true, '{}'::jsonb)`,
        ),
      );
      expect(refused?.constraint).toBe(
        "webhook_inbox_card_provider_fields_check",
      );
      await scratch.sql`INSERT INTO webhook_inbox (provider, event_id, signature_verified, raw)
                        VALUES ('resend', 'evt_resend_null', true, '{}'::jsonb)`;
    });

    it(
      "AC-27: the rollback refuses with a live Airwallex payment and changes nothing",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        const live = await airwallexPayment(true);
        const failure = await runner(scratch.url, [
          "--down",
          "--to",
          BEFORE,
        ]).then(
          () => null,
          (error: unknown) => String(error),
        );
        expect(failure).toContain("FALLBACK_ROLLBACK_LIVE_ROWS");
        expect(await objects(scratch.sql)).toEqual(APPLIED);
        const [row] = await scratch.sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM payment WHERE id = ${live}`;
        expect(row?.n).toBe(1);
        await scratch.sql`DELETE FROM payment WHERE id = ${live}`;
      },
    );

    it(
      "AC-27: without live rows it rolls back to 0064's checks and applies again, twice",
      { timeout: MIGRATE_WALK_TIMEOUT_MS },
      async () => {
        const gone = {
          payment:
            "CHECK ((provider = ANY (ARRAY['stripe'::text, 'mollie'::text])))",
          inbox:
            "CHECK ((provider = ANY (ARRAY['stripe'::text, 'mollie'::text, 'resend'::text])))",
          fields: null,
          stripe_fields:
            "CHECK (((provider <> 'stripe'::text) OR ((livemode IS NOT NULL) AND (event_type IS NOT NULL))))",
          flags: null,
          index: null,
        };
        for (let round = 0; round < 2; round += 1) {
          await runner(scratch.url, ["--down", "--to", BEFORE]);
          expect(await objects(scratch.sql)).toEqual(gone);
          const [left] = await scratch.sql<{ n: number }[]>`
          SELECT count(*)::int AS n FROM payment WHERE provider = 'airwallex'`;
          expect(left?.n).toBe(0);
          await runner(scratch.url);
          expect(await objects(scratch.sql)).toEqual(APPLIED);
        }
      },
    );
  },
);
